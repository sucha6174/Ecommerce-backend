const request = require('supertest');
const { setupTestDatabase, resetTables, teardownTestDatabase } = require('../helpers/testDb');
const { createApp } = require('../../src/app');
const { getPool } = require('../../src/config/database');

describe('concurrency & race-condition protection (SELECT ... FOR UPDATE)', () => {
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

  test('10 concurrent shoppers fighting for 1 item: exactly 1 succeeds, 9 get 409 Conflict', async () => {
    const cat = await request(app).post('/categories').send({ name: 'Limited Drops' });
    const prod = await request(app).post('/products').send({
      category_id: cat.body.data.id,
      name: 'Collector Sneaker',
      base_price: 299.99,
    });
    const variant = await request(app).post(`/products/${prod.body.data.id}/variants`).send({
      sku: 'SNK-LTD-001',
      name_modifier: 'Size 10 / Gold',
      stock_quantity: 1,
    });
    const variantId = variant.body.data.id;

    const attempts = Array.from({ length: 10 }, (_, idx) =>
      request(app)
        .post('/cart/items')
        .set('X-User-Id', `concurrent-user-${idx}`)
        .send({ variant_id: variantId, quantity: 1 })
    );

    const responses = await Promise.all(attempts);
    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(9);

    const dbInv = await getPool().query(
      'SELECT stock_quantity, reserved_quantity FROM inventory WHERE variant_id = $1',
      [variantId]
    );
    expect(dbInv.rows[0].stock_quantity).toBe(1);
    expect(dbInv.rows[0].reserved_quantity).toBe(1);
  });

  test('20 concurrent requests for 2 units each when stock is 5: exactly 2 succeed, 18 get 409', async () => {
    const cat = await request(app).post('/categories').send({ name: 'GPUs' });
    const prod = await request(app).post('/products').send({
      category_id: cat.body.data.id,
      name: 'RTX Dev Card',
      base_price: 799.0,
    });
    const variant = await request(app).post(`/products/${prod.body.data.id}/variants`).send({
      sku: 'GPU-DEV-05',
      name_modifier: '24GB Edition',
      stock_quantity: 5,
    });
    const variantId = variant.body.data.id;

    const attempts = Array.from({ length: 20 }, (_, idx) =>
      request(app)
        .post('/cart/items')
        .set('X-User-Id', `gpu-buyer-${idx}`)
        .send({ variant_id: variantId, quantity: 2 })
    );

    const responses = await Promise.all(attempts);
    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successes).toHaveLength(2);
    expect(conflicts).toHaveLength(18);

    const dbInv = await getPool().query(
      'SELECT stock_quantity, reserved_quantity FROM inventory WHERE variant_id = $1',
      [variantId]
    );
    expect(dbInv.rows[0].stock_quantity).toBe(5);
    expect(dbInv.rows[0].reserved_quantity).toBe(4);
  });

  test('concurrent multi-item checkouts complete atomically without deadlocks or negative stock', async () => {
    const cat = await request(app).post('/categories').send({ name: 'Bundles' });
    const prod = await request(app).post('/products').send({
      category_id: cat.body.data.id,
      name: 'Desk Gear',
      base_price: 50.0,
    });
    const vA = await request(app).post(`/products/${prod.body.data.id}/variants`).send({
      sku: 'GEAR-A',
      name_modifier: 'Mousepad',
      stock_quantity: 10,
    });
    const vB = await request(app).post(`/products/${prod.body.data.id}/variants`).send({
      sku: 'GEAR-B',
      name_modifier: 'Wrist Rest',
      stock_quantity: 10,
    });

    // Two buyers reserve opposite order (A then B, B then A)
    await request(app)
      .post('/cart/items')
      .set('X-User-Id', 'buyer-one')
      .send({ variant_id: vA.body.data.id, quantity: 3 });
    await request(app)
      .post('/cart/items')
      .set('X-User-Id', 'buyer-one')
      .send({ variant_id: vB.body.data.id, quantity: 2 });

    await request(app)
      .post('/cart/items')
      .set('X-User-Id', 'buyer-two')
      .send({ variant_id: vB.body.data.id, quantity: 4 });
    await request(app)
      .post('/cart/items')
      .set('X-User-Id', 'buyer-two')
      .send({ variant_id: vA.body.data.id, quantity: 2 });

    const [c1, c2] = await Promise.all([
      request(app).post('/cart/checkout').set('X-User-Id', 'buyer-one').send({}),
      request(app).post('/cart/checkout').set('X-User-Id', 'buyer-two').send({}),
    ]);

    expect(c1.status).toBe(201);
    expect(c2.status).toBe(201);

    const invA = await getPool().query('SELECT stock_quantity, reserved_quantity FROM inventory WHERE variant_id = $1', [
      vA.body.data.id,
    ]);
    const invB = await getPool().query('SELECT stock_quantity, reserved_quantity FROM inventory WHERE variant_id = $1', [
      vB.body.data.id,
    ]);

    expect(invA.rows[0]).toEqual({ stock_quantity: 5, reserved_quantity: 0 });
    expect(invB.rows[0]).toEqual({ stock_quantity: 4, reserved_quantity: 0 });
  });
});
