const request = require('supertest');
const { setupTestDatabase, resetTables, teardownTestDatabase } = require('../helpers/testDb');
const { createApp } = require('../../src/app');
const { getPool } = require('../../src/config/database');
const { releaseExpiredReservations } = require('../../src/services/reservationExpiration.service');

describe('background expiration worker service (idempotency & safety)', () => {
  let app;

  beforeAll(async () => {
    await setupTestDatabase();
    app = createApp();
  });

  beforeEach(async () => {
    await resetTables();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  test('releases expired reservations, leaves active ones untouched, and is idempotent on repeat runs', async () => {
    const cat = await request(app).post('/categories').send({ name: 'Peripherals' });
    const prod = await request(app).post('/products').send({
      category_id: cat.body.data.id,
      name: 'Webcam 4K',
      base_price: 120.0,
    });
    const variant = await request(app).post(`/products/${prod.body.data.id}/variants`).send({
      sku: 'CAM-4K-01',
      name_modifier: 'Standard Mount',
      stock_quantity: 10,
    });
    const variantId = variant.body.data.id;

    // Buyer A reserves 3 (will expire)
    const expiredAdd = await request(app)
      .post('/cart/items')
      .set('X-User-Id', 'abandoned-buyer')
      .send({ variant_id: variantId, quantity: 3 });
    expect(expiredAdd.status).toBe(201);

    // Buyer B reserves 2 (remains active)
    const activeAdd = await request(app)
      .post('/cart/items')
      .set('X-User-Id', 'active-buyer')
      .send({ variant_id: variantId, quantity: 2 });
    expect(activeAdd.status).toBe(201);

    // Force Buyer A's reservation into the past
    await getPool().query(
      `UPDATE cart_items SET reservation_expires_at = NOW() - INTERVAL '5 minutes' WHERE id = $1`,
      [expiredAdd.body.data.item.id]
    );

    // Checkout must reject expired reservation with 409
    const expiredCheckout = await request(app)
      .post('/cart/checkout')
      .set('X-User-Id', 'abandoned-buyer')
      .send({});
    expect(expiredCheckout.status).toBe(409);

    // Two concurrent worker sweeps run simultaneously (tests SKIP LOCKED + idempotency)
    const [run1, run2] = await Promise.all([
      releaseExpiredReservations({ batchSize: 100 }),
      releaseExpiredReservations({ batchSize: 100 }),
    ]);

    expect(run1.expired_items_processed + run2.expired_items_processed).toBe(1);
    expect(run1.units_released + run2.units_released).toBe(3);

    // Third run must be a no-op (never double-decrements)
    const run3 = await releaseExpiredReservations({ batchSize: 100 });
    expect(run3.expired_items_processed).toBe(0);
    expect(run3.units_released).toBe(0);

    // Final inventory state: only Buyer B's 2 units remain reserved
    const inv = await getPool().query(
      'SELECT stock_quantity, reserved_quantity FROM inventory WHERE variant_id = $1',
      [variantId]
    );
    expect(inv.rows[0]).toEqual({ stock_quantity: 10, reserved_quantity: 2 });
  });

  test('guards safely against underflow if reserved_quantity is smaller than expired cart quantity', async () => {
    const cat = await request(app).post('/categories').send({ name: 'Test Cat' });
    const prod = await request(app).post('/products').send({
      category_id: cat.body.data.id,
      name: 'Edge Case Item',
      base_price: 25.0,
    });
    const variant = await request(app).post(`/products/${prod.body.data.id}/variants`).send({
      sku: 'EDGE-01',
      name_modifier: 'Default',
      stock_quantity: 5,
    });
    const variantId = variant.body.data.id;

    // Simulate an expired cart row referencing 4 units while reserved_quantity is only 2
    const cartRes = await getPool().query(
      `INSERT INTO carts (user_id) VALUES ('edge-user') RETURNING id`
    );
    await getPool().query('UPDATE inventory SET reserved_quantity = 2 WHERE variant_id = $1', [variantId]);
    await getPool().query(
      `INSERT INTO cart_items (cart_id, variant_id, quantity, unit_base_price, snapshotted_price, reservation_status, reservation_expires_at)
       VALUES ($1, $2, 4, 25.00, 25.00, 'ACTIVE', NOW() - INTERVAL '10 minutes')`,
      [cartRes.rows[0].id, variantId]
    );

    const summary = await releaseExpiredReservations({ batchSize: 50 });
    expect(summary.expired_items_processed).toBe(1);
    expect(summary.units_released).toBe(2); // clamped safely, never -2!
    expect(summary.discrepancies).toBe(1);

    const inv = await getPool().query(
      'SELECT stock_quantity, reserved_quantity FROM inventory WHERE variant_id = $1',
      [variantId]
    );
    expect(inv.rows[0]).toEqual({ stock_quantity: 5, reserved_quantity: 0 });
  });
});
