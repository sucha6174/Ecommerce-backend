const request = require('supertest');
const { setupTestDatabase, resetTables, teardownTestDatabase } = require('../helpers/testDb');
const { createApp } = require('../../src/app');
const { getPool } = require('../../src/config/database');

describe('API integration tests (real PostgreSQL)', () => {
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

  test('health endpoint returns ok with database up', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.services.database).toBe('up');
  });

  test('supports full CRUD for hierarchical categories, products, variants, and pricing rules', async () => {
    // 1. Create parent & child category
    const parentRes = await request(app)
      .post('/categories')
      .send({ name: 'Electronics', description: 'Tech devices' });
    expect(parentRes.status).toBe(201);
    const parentId = parentRes.body.data.id;

    const childRes = await request(app)
      .post('/categories')
      .send({ name: 'Audio', parent_id: parentId });
    expect(childRes.status).toBe(201);
    const childId = childRes.body.data.id;

    const nestedRes = await request(app).get('/categories?format=nested');
    expect(nestedRes.status).toBe(200);
    expect(nestedRes.body.data).toHaveLength(1);
    expect(nestedRes.body.data[0].children[0].id).toBe(childId);

    // 2. Create product (201 Created)
    const prodRes = await request(app)
      .post('/products')
      .send({
        category_id: childId,
        name: 'Studio Wireless Headset',
        description: 'Premium ANC headset',
        base_price: 200.0,
        status: 'active',
      });
    expect(prodRes.status).toBe(201);
    const productId = prodRes.body.data.id;

    // 3. List products with pagination
    const listRes = await request(app).get('/products?page=1&limit=10');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.pagination.total).toBe(1);

    // 4. Create variant -> initializes inventory with reserved_quantity = 0
    const varRes = await request(app)
      .post(`/products/${productId}/variants`)
      .send({
        sku: 'SWH-BLK-PRO',
        name_modifier: 'Matte Black / Pro',
        attributes: { color: 'Black' },
        price_adjustment: 20.0,
        stock_quantity: 10,
      });
    expect(varRes.status).toBe(201);
    expect(varRes.body.data.reserved_quantity).toBe(0);
    expect(varRes.body.data.available_quantity).toBe(10);
    const variantId = varRes.body.data.id;

    // 5. Update and verify product
    const patchRes = await request(app)
      .patch(`/products/${productId}`)
      .send({ description: 'Updated ANC description' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.description).toBe('Updated ANC description');

    // 6. Create dynamic pricing rules (bulk + tier + promo + seasonal)
    await request(app).post('/pricing-rules').send({
      name: 'Category Tech 10%',
      rule_type: 'CATEGORY',
      discount_type: 'PERCENTAGE',
      discount_value: 10,
      priority: 10,
      condition_payload: { category_ids: [parentId] },
    });
    await request(app).post('/pricing-rules').send({
      name: 'Bulk 5+ 10%',
      rule_type: 'BULK',
      discount_type: 'PERCENTAGE',
      discount_value: 10,
      priority: 20,
      condition_payload: { min_quantity: 5 },
    });
    await request(app).post('/pricing-rules').send({
      name: 'Gold VIP 15%',
      rule_type: 'USER_TIER',
      discount_type: 'PERCENTAGE',
      discount_value: 15,
      priority: 30,
      condition_payload: { tiers: ['gold'] },
    });
    await request(app).post('/pricing-rules').send({
      name: 'Promo SAVE5',
      rule_type: 'PROMO_CODE',
      discount_type: 'FIXED_AMOUNT',
      discount_value: 5,
      priority: 40,
      condition_payload: { code: 'SAVE5' },
    });

    // 7. Dynamic pricing endpoint returns chained discount breakdown
    const priceRes = await request(app).get(
      `/products/${productId}/price?variant_id=${variantId}&quantity=5&user_tier=gold&promo_code=SAVE5`
    );
    expect(priceRes.status).toBe(200);
    // 200 + 20 = 220 -> *0.9 = 198 -> *0.9 = 178.20 -> *0.85 = 151.47 -> -5 = 146.47
    expect(priceRes.body.unit_base_price).toBe(220);
    expect(priceRes.body.final_price).toBe(146.47);
    expect(priceRes.body.applied_discounts).toHaveLength(4);
    expect(priceRes.body.applied_discounts.map((d) => d.rule_type)).toEqual([
      'CATEGORY',
      'BULK',
      'USER_TIER',
      'PROMO_CODE',
    ]);

    // 8. Delete product succeeds
    const delRes = await request(app).delete(`/products/${productId}`);
    expect(delRes.status).toBe(204);
  });

  test('snapshots cart price, supports PUT quantity update, DELETE release, and atomic checkout', async () => {
    const cat = await request(app).post('/categories').send({ name: 'Wearables' });
    const prod = await request(app).post('/products').send({
      category_id: cat.body.data.id,
      name: 'Smart Watch',
      base_price: 100.0,
    });
    const variant = await request(app).post(`/products/${prod.body.data.id}/variants`).send({
      sku: 'SW-01',
      name_modifier: 'Black Band',
      stock_quantity: 5,
    });
    const variantId = variant.body.data.id;

    await request(app).post('/pricing-rules').send({
      name: 'Gold 10%',
      rule_type: 'USER_TIER',
      discount_type: 'PERCENTAGE',
      discount_value: 10,
      priority: 10,
      condition_payload: { tiers: ['gold'] },
    });

    // Add 2 items as gold user -> snapshot price should be $90.00 each
    const addRes = await request(app)
      .post('/cart/items')
      .set('X-User-Id', 'buyer-alpha')
      .send({ variant_id: variantId, quantity: 2, user_tier: 'gold' });
    expect(addRes.status).toBe(201);
    expect(addRes.body.data.item.snapshotted_price).toBe(90);
    expect(addRes.body.data.inventory.reserved_quantity).toBe(2);
    expect(addRes.body.data.inventory.available_quantity).toBe(3);
    const cartItemId = addRes.body.data.item.id;

    // Now hike the product's base_price from $100 to $250!
    await request(app).patch(`/products/${prod.body.data.id}`).send({ base_price: 250.0 });

    // Cart MUST still display the snapshotted $90.00 price
    const cartRes = await request(app).get('/cart').set('X-User-Id', 'buyer-alpha');
    expect(cartRes.status).toBe(200);
    expect(cartRes.body.data.items[0].snapshotted_price).toBe(90);
    expect(cartRes.body.data.total_amount).toBe(180);

    // Update quantity up to 3 (reserves 1 more unit -> reserved=3, available=2)
    // Reset base price back to $100 first to confirm snapshot math on qty update
    await request(app).patch(`/products/${prod.body.data.id}`).send({ base_price: 100.0 });
    const putRes = await request(app)
      .put(`/cart/items/${cartItemId}`)
      .set('X-User-Id', 'buyer-alpha')
      .send({ quantity: 3 });
    expect(putRes.status).toBe(200);
    expect(putRes.body.data.inventory.reserved_quantity).toBe(3);
    expect(putRes.body.data.inventory.available_quantity).toBe(2);

    // Attempting to update beyond available (6 > 5 stock) returns 409 Conflict
    const overRes = await request(app)
      .put(`/cart/items/${cartItemId}`)
      .set('X-User-Id', 'buyer-alpha')
      .send({ quantity: 6 });
    expect(overRes.status).toBe(409);

    // Checkout permanently deducts stock (5->2) and clears reserved (3->0)
    const checkoutRes = await request(app)
      .post('/cart/checkout')
      .set('X-User-Id', 'buyer-alpha')
      .send({});
    expect(checkoutRes.status).toBe(201);
    expect(checkoutRes.body.data.order.total_amount).toBe(270);

    const invAfter = await request(app).get(`/inventory/${variantId}`);
    expect(invAfter.body.data.stock_quantity).toBe(2);
    expect(invAfter.body.data.reserved_quantity).toBe(0);
    expect(invAfter.body.data.available_quantity).toBe(2);

    // Database CHECK constraints guard against negative stock even via raw SQL
    await expect(
      getPool().query('UPDATE inventory SET reserved_quantity = -1 WHERE variant_id = $1', [variantId])
    ).rejects.toThrow();
    await expect(
      getPool().query('UPDATE inventory SET stock_quantity = 1, reserved_quantity = 2 WHERE variant_id = $1', [
        variantId,
      ])
    ).rejects.toThrow();
  });

  test('DELETE /cart/items/:id releases reserved inventory back to pool', async () => {
    const cat = await request(app).post('/categories').send({ name: 'Bags' });
    const prod = await request(app).post('/products').send({
      category_id: cat.body.data.id,
      name: 'Travel Backpack',
      base_price: 80.0,
    });
    const variant = await request(app).post(`/products/${prod.body.data.id}/variants`).send({
      sku: 'BP-01',
      name_modifier: 'Slate Gray',
      stock_quantity: 4,
    });

    const added = await request(app)
      .post('/cart/items')
      .set('X-User-Id', 'buyer-beta')
      .send({ variant_id: variant.body.data.id, quantity: 3 });
    expect(added.status).toBe(201);

    const removed = await request(app)
      .delete(`/cart/items/${added.body.data.item.id}`)
      .set('X-User-Id', 'buyer-beta');
    expect(removed.status).toBe(200);
    expect(removed.body.data.inventory.reserved_quantity).toBe(0);
    expect(removed.body.data.inventory.available_quantity).toBe(4);
  });
});
