const { query } = require('../config/database');

async function findByProductId(productId, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT v.id, v.product_id, v.sku, v.name_modifier, v.attributes,
            v.price_adjustment, v.is_active, v.created_at, v.updated_at,
            i.stock_quantity, i.reserved_quantity,
            (i.stock_quantity - i.reserved_quantity) AS available_quantity,
            i.version
     FROM variants v
     INNER JOIN inventory i ON i.variant_id = v.id
     WHERE v.product_id = $1
     ORDER BY v.id ASC`,
    [productId]
  );
  return result.rows;
}

async function findByIdWithProductAndInventory(id, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT v.id, v.product_id, v.sku, v.name_modifier, v.attributes,
            v.price_adjustment, v.is_active, v.created_at, v.updated_at,
            p.name AS product_name, p.base_price, p.category_id, p.status AS product_status,
            i.stock_quantity, i.reserved_quantity,
            (i.stock_quantity - i.reserved_quantity) AS available_quantity,
            i.version
     FROM variants v
     INNER JOIN products p ON p.id = v.product_id
     INNER JOIN inventory i ON i.variant_id = v.id
     WHERE v.id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

async function findBySku(sku, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec('SELECT id FROM variants WHERE sku = $1', [sku]);
  return result.rows[0] || null;
}

async function create({ productId, sku, nameModifier, attributes, priceAdjustment, isActive }, client) {
  const result = await client.query(
    `INSERT INTO variants (product_id, sku, name_modifier, attributes, price_adjustment, is_active)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6)
     RETURNING id, product_id, sku, name_modifier, attributes, price_adjustment, is_active, created_at, updated_at`,
    [
      productId,
      sku,
      nameModifier,
      JSON.stringify(attributes || {}),
      priceAdjustment ?? '0.00',
      isActive !== undefined ? isActive : true,
    ]
  );
  return result.rows[0];
}

async function update(id, fields, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const setClauses = [];
  const params = [];
  let idx = 1;

  if (fields.sku !== undefined) {
    setClauses.push(`sku = $${idx++}`);
    params.push(fields.sku);
  }
  if (fields.nameModifier !== undefined) {
    setClauses.push(`name_modifier = $${idx++}`);
    params.push(fields.nameModifier);
  }
  if (fields.attributes !== undefined) {
    setClauses.push(`attributes = $${idx++}::jsonb`);
    params.push(JSON.stringify(fields.attributes));
  }
  if (fields.priceAdjustment !== undefined) {
    setClauses.push(`price_adjustment = $${idx++}`);
    params.push(fields.priceAdjustment);
  }
  if (fields.isActive !== undefined) {
    setClauses.push(`is_active = $${idx++}`);
    params.push(fields.isActive);
  }

  if (setClauses.length === 0) return findByIdWithProductAndInventory(id, client);

  setClauses.push('updated_at = NOW()');
  params.push(id);

  const result = await exec(
    `UPDATE variants
     SET ${setClauses.join(', ')}
     WHERE id = $${idx}
     RETURNING id, product_id, sku, name_modifier, attributes, price_adjustment, is_active, created_at, updated_at`,
    params
  );
  return result.rows[0] || null;
}

async function remove(id, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec('DELETE FROM variants WHERE id = $1 RETURNING id', [id]);
  return result.rowCount > 0;
}

module.exports = {
  findByProductId,
  findByIdWithProductAndInventory,
  findBySku,
  create,
  update,
  remove,
};
