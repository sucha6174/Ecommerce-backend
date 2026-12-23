const { query } = require('../config/database');

async function findAll(client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT id, name, slug, description, parent_id, created_at, updated_at
     FROM categories
     ORDER BY parent_id NULLS FIRST, id ASC`
  );
  return result.rows;
}

async function findById(id, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT id, name, slug, description, parent_id, created_at, updated_at
     FROM categories
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

async function findBySlug(slug, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT id, name, slug, description, parent_id, created_at, updated_at
     FROM categories
     WHERE slug = $1`,
    [slug]
  );
  return result.rows[0] || null;
}

/**
 * Returns [categoryId, parentId, grandparentId, ...] using a recursive CTE.
 * Used by the dynamic pricing engine so parent-category rules apply to descendants.
 */
async function findAncestorIds(categoryId, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `WITH RECURSIVE category_chain AS (
       SELECT id, parent_id
       FROM categories
       WHERE id = $1
       UNION ALL
       SELECT c.id, c.parent_id
       FROM categories c
       INNER JOIN category_chain cc ON c.id = cc.parent_id
     )
     SELECT id FROM category_chain`,
    [categoryId]
  );
  return result.rows.map((row) => row.id);
}

async function create({ name, slug, description, parentId }, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `INSERT INTO categories (name, slug, description, parent_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, slug, description, parent_id, created_at, updated_at`,
    [name, slug, description || null, parentId || null]
  );
  return result.rows[0];
}

async function update(id, fields, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const setClauses = [];
  const params = [];
  let idx = 1;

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
  if (fields.parentId !== undefined) {
    setClauses.push(`parent_id = $${idx++}`);
    params.push(fields.parentId);
  }

  if (setClauses.length === 0) return findById(id, client);

  setClauses.push('updated_at = NOW()');
  params.push(id);

  const result = await exec(
    `UPDATE categories
     SET ${setClauses.join(', ')}
     WHERE id = $${idx}
     RETURNING id, name, slug, description, parent_id, created_at, updated_at`,
    params
  );
  return result.rows[0] || null;
}

async function remove(id, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
  return result.rowCount > 0;
}

module.exports = {
  findAll,
  findById,
  findBySlug,
  findAncestorIds,
  create,
  update,
  remove,
};
