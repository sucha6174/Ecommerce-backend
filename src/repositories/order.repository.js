const { query } = require('../config/database');

async function createOrder({ orderNumber, userId, cartId, totalAmount, currency = 'USD' }, client) {
  const result = await client.query(
    `INSERT INTO orders (order_number, user_id, cart_id, total_amount, currency, status)
     VALUES ($1, $2, $3, $4, $5, 'COMPLETED')
     RETURNING id, order_number, user_id, cart_id, total_amount, currency, status, created_at`,
    [orderNumber, userId, cartId, totalAmount, currency]
  );
  return result.rows[0];
}

/**
 * Bulk-inserts all order line items in a single SQL statement.
 */
async function createOrderItems(orderId, items, client) {
  if (!items || items.length === 0) return [];
  const values = [];
  const params = [];
  let idx = 1;

  for (const item of items) {
    values.push(
      `($${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}, $${idx++}::jsonb)`
    );
    params.push(
      orderId,
      item.variantId,
      item.sku,
      item.productName,
      item.variantName,
      item.quantity,
      item.unitPrice,
      item.lineTotal,
      JSON.stringify(item.appliedDiscounts || [])
    );
  }

  const result = await client.query(
    `INSERT INTO order_items
       (order_id, variant_id, sku, product_name, variant_name,
        quantity, unit_price, line_total, applied_discounts)
     VALUES ${values.join(', ')}
     RETURNING id, order_id, variant_id, sku, product_name, variant_name,
               quantity, unit_price, line_total, applied_discounts`,
    params
  );
  return result.rows;
}

async function findByOrderNumber(orderNumber, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const orderRes = await exec(
    `SELECT id, order_number, user_id, cart_id, total_amount, currency, status, created_at
     FROM orders
     WHERE order_number = $1`,
    [orderNumber]
  );
  if (orderRes.rows.length === 0) return null;

  const itemsRes = await exec(
    `SELECT id, order_id, variant_id, sku, product_name, variant_name,
            quantity, unit_price, line_total, applied_discounts
     FROM order_items
     WHERE order_id = $1
     ORDER BY id ASC`,
    [orderRes.rows[0].id]
  );

  return {
    ...orderRes.rows[0],
    items: itemsRes.rows,
  };
}

async function findByUserId(userId, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT id, order_number, user_id, cart_id, total_amount, currency, status, created_at
     FROM orders
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC`,
    [userId]
  );
  return result.rows;
}

module.exports = {
  createOrder,
  createOrderItems,
  findByOrderNumber,
  findByUserId,
};
