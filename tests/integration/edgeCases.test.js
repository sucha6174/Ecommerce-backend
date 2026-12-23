const request = require('supertest');
const { setupTestDatabase, resetTables, teardownTestDatabase } = require('../helpers/testDb');
const { createApp } = require('../../src/app');

describe('CRUD edge cases, validation errors & inventory guards', () => {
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

  test('validates root, 404 routes, malformed params, and duplicate slugs', async () => {
    const rootRes = await request(app).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.body.docs).toBe('/api-docs');

    const missRes = await request(app).get('/does-not-exist');
    expect(missRes.status).toBe(404);
    expect(missRes.body.error.code).toBe('ROUTE_NOT_FOUND');

    const badProd = await request(app).post('/products').send({ name: 'Missing fields' });
    expect(badProd.status).toBe(400);
    expect(badProd.body.error.code).toBe('VALIDATION_ERROR');

    const cat1 = await request(app).post('/categories').send({ name: 'Office' });
    expect(cat1.status).toBe(201);
    const dupCat = await request(app).post('/categories').send({ name: 'Office' });
    expect(dupCat.status).toBe(409);

    const catGet = await request(app).get(`/categories/${cat1.body.data.id}`);
    expect(catGet.status).toBe(200);

    const catUpd = await request(app)
      .put(`/categories/${cat1.body.data.id}`)
      .send({ description: 'Desk gear' });
    expect(catUpd.status).toBe(200);
    expect(catUpd.body.data.description).toBe('Desk gear');

    const selfParent = await request(app)
      .put(`/categories/${cat1.body.data.id}`)
      .send({ parent_id: cat1.body.data.id });
    expect(selfParent.status).toBe(400);

    const catDel = await request(app).delete(`/categories/${cat1.body.data.id}`);
    expect(catDel.status).toBe(204);

    const catMissing = await request(app).get('/categories/9999');
    expect(catMissing.status).toBe(404);
  });

  test('covers full pricing-rule CRUD, variant CRUD, inventory guards, and orders endpoint', async () => {
    const cat = await request(app).post('/categories').send({ name: 'Lighting' });
    const prod = await request(app).post('/products').send({
      category_id: cat.body.data.id,
      name: 'Desk Lamp',
      base_price: 60.0,
    });
    const prodId = prod.body.data.id;

    // Duplicate product slug -> 409
    const dupProd = await request(app).post('/products').send({
      category_id: cat.body.data.id,
      name: 'Desk Lamp',
      base_price: 60.0,
    });
    expect(dupProd.status).toBe(409);

    // Get product with empty variants
    const prodDetail = await request(app).get(`/products/${prodId}`);
    expect(prodDetail.status).toBe(200);
    expect(prodDetail.body.data.variants).toEqual([]);

    const variant = await request(app).post(`/products/${prodId}/variants`).send({
      sku: 'LAMP-WHT-01',
      name_modifier: 'Warm White',
      price_adjustment: 10.0,
      stock_quantity: 8,
    });
    const variantId = variant.body.data.id;

    // List variants under product
    const varList = await request(app).get(`/products/${prodId}/variants`);
    expect(varList.status).toBe(200);
    expect(varList.body.data).toHaveLength(1);

    // Get & update variant
    const varGet = await request(app).get(`/variants/${variantId}`);
    expect(varGet.status).toBe(200);
    const varUpd = await request(app)
      .patch(`/variants/${variantId}`)
      .send({ name_modifier: 'Soft White LED' });
    expect(varUpd.status).toBe(200);

    // Pricing rule CRUD
    const rule = await request(app).post('/pricing-rules').send({
      name: 'Lamp Flash 20%',
      rule_type: 'BULK',
      discount_type: 'PERCENTAGE',
      discount_value: 20,
      priority: 10,
      condition_payload: { min_quantity: 2 },
    });
    expect(rule.status).toBe(201);
    const ruleId = rule.body.data.id;

    const rulesList = await request(app).get('/pricing-rules?active_only=true');
    expect(rulesList.status).toBe(200);
    expect(rulesList.body.data).toHaveLength(1);

    const ruleGet = await request(app).get(`/pricing-rules/${ruleId}`);
    expect(ruleGet.status).toBe(200);

    const ruleUpd = await request(app)
      .put(`/pricing-rules/${ruleId}`)
      .send({ discount_value: 25 });
    expect(ruleUpd.status).toBe(200);
    expect(ruleUpd.body.data.discount_value).toBe(25);

    // Invalid percentage > 100 rejected
    const badRule = await request(app).post('/pricing-rules').send({
      name: 'Too Big',
      rule_type: 'BULK',
      discount_type: 'PERCENTAGE',
      discount_value: 150,
    });
    expect(badRule.status).toBe(400);

    // Variant price endpoint works
    const vp = await request(app).get(`/variants/${variantId}/price?quantity=2`);
    expect(vp.status).toBe(200);
    // (60 + 10) * 0.75 = 52.50
    expect(vp.body.final_price).toBe(52.5);

    // Reserve 3 units -> cannot lower physical stock below reserved (2 < 3 => 409)
    await request(app)
      .post('/cart/items')
      .set('X-User-Id', 'edge-shopper')
      .send({ variant_id: variantId, quantity: 3 });

    const lowStock = await request(app)
      .put(`/inventory/${variantId}`)
      .send({ stock_quantity: 2 });
    expect(lowStock.status).toBe(409);

    const okStock = await request(app)
      .put(`/inventory/${variantId}`)
      .send({ stock_quantity: 12 });
    expect(okStock.status).toBe(200);
    expect(okStock.body.data.stock_quantity).toBe(12);

    // Checkout & check GET /cart/orders
    const co = await request(app)
      .post('/cart/checkout')
      .set('X-User-Id', 'edge-shopper')
      .send({});
    expect(co.status).toBe(201);

    const orders = await request(app).get('/cart/orders').set('X-User-Id', 'edge-shopper');
    expect(orders.status).toBe(200);
    expect(orders.body.data).toHaveLength(1);

    // Checkout on empty cart -> 400
    const emptyCo = await request(app)
      .post('/cart/checkout')
      .set('X-User-Id', 'edge-shopper')
      .send({});
    expect(emptyCo.status).toBe(400);

    // Missing user_id -> 400
    const noUser = await request(app).get('/cart');
    expect(noUser.status).toBe(400);

    // Clean delete rule and variant
    expect((await request(app).delete(`/pricing-rules/${ruleId}`)).status).toBe(204);
    expect((await request(app).delete(`/variants/${variantId}`)).status).toBe(204);
  });
});
