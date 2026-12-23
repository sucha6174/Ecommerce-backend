const { query } = require('../config/database');

async function findAll({ page = 1, limit = 20, status, categoryId, search } = {}, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const conditions = [];
  const params = [];
  let idx = 1;

  if (status) {
    conditions.push(`p.status = $${idx++}`);
    params.push(status);
  }
  if (categoryId) {
    conditions.push(`p.category_id = $${idx++}`);
    params.push(categoryId);
  }
  if (search) {
    conditions.push(`(p.name ILIKE $${idx} OR p.description ILIKE $${idx})`);
    params.push(`%${search}%`);
    idx++;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const countRes = await exec(
    `SELECT COUNT(*)::int AS total FROM products p ${whereClause}`,
    params
  );

  const rowsRes = await exec(
    `SELECT p.id, p.category_id, c.name AS category_name, p.name, p.slug,
            p.description, p.base_price, p.status, p.created_at, p.updated_at,
            COUNT(v.id)::int AS variant_count
     FROM products p
     INNER JOIN categories c ON c.id = p.category_id
     LEFT JOIN variants v ON v.product_id = p.id
     ${whereClause}
     GROUP BY p.id, c.name
     ORDER BY p.id ASC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...params, limit, offset]
  );

  return {
    items: rowsRes.rows,
    total: countRes.rows[0].total,
  };
}

async function findById(id, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT p.id, p.category_id, c.name AS category_name, p.name, p.slug,
            p.description, p.base_price, p.status, p.created_at, p.updated_at
     FROM products p
     INNER JOIN categories c ON c.id = p.category_id
     WHERE p.id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

async function findBySlug(slug, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec('SELECT id FROM products WHERE slug = $1', [slug]);
  return result.rows[0] || null;
}

async function create({ categoryId, name, slug, description, basePrice, status }, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `INSERT INTO products (category_id, name, slug, description, base_price, status)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, category_id, name, slug, description, base_price, status, created_at, updated_at`,
    [categoryId, name, slug, description || '', basePrice, status || 'active']
  );
  return result.rows[0];
}

async function update(id, fields, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const setClauses = [];
  const params = [];
  let idx = 1;

  if (fields.categoryId !== undefined) {
    setClauses.push(`category_id = $${idx++}`);
    params.push(fields.categoryId);
  }
  if (fields.name !== undefined) {
    setClauses.push(`name = $${idx++}`);
    params.push(fields.name);
  }
  if (fields.slug !== undefined) {
    setClauses.push(`slug = $${idx++}`);
    params.push(fields.slug);
  }
  if (fields.description !== undefined) {
    setClauses.push(`description = $${idx++}`);
    params.push(fields.description);
  }
  if (fields.basePrice !== undefined) {
    setClauses.push(`base_price = $${idx++}`);
    params.push(fields.basePrice);
  }
  if (fields.status !== undefined) {
    setClauses.push(`status = $${idx++}`);
    params.push(fields.status);
  }

  if (setClauses.length === 0) return findById(id, client);

  setClauses.push('updated_at = NOW()');
  params.push(id);

  const result = await exec(
    `UPDATE products
     SET ${setClauses.join(', ')}
     WHERE id = $${idx}
     RETURNING id, category_id, name, slug, description, base_price, status, created_at, updated_at`,
    params
  );
  return result.rows[0] || null;
}

async function remove(id, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec('DELETE FROM products WHERE id = $1 RETURNING id', [id]);
  return result.rowCount > 0;
}

module.exports = {
  findAll,
  findById,
  findBySlug,
  create,
  update,
  remove,
};
