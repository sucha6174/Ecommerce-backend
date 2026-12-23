const { query } = require('../config/database');

async function createInitial(variantId, stockQuantity = 0, client) {
  const result = await client.query(
    `INSERT INTO inventory (variant_id, stock_quantity, reserved_quantity, version)
     VALUES ($1, $2, 0, 1)
     RETURNING variant_id, stock_quantity, reserved_quantity,
               (stock_quantity - reserved_quantity) AS available_quantity,
               version, updated_at`,
    [variantId, stockQuantity]
  );
  return result.rows[0];
}

async function findByVariantId(variantId, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT i.variant_id, v.sku, p.name AS product_name, v.name_modifier,
            i.stock_quantity, i.reserved_quantity,
            (i.stock_quantity - i.reserved_quantity) AS available_quantity,
            i.version, i.updated_at
     FROM inventory i
     INNER JOIN variants v ON v.id = i.variant_id
     INNER JOIN products p ON p.id = v.product_id
     WHERE i.variant_id = $1`,
    [variantId]
  );
  return result.rows[0] || null;
}

/**
 * Acquires a pessimistic row-level lock (SELECT ... FOR UPDATE) on a single variant inventory row.
 * MUST be called inside an active database transaction.
 */
async function lockByVariantId(variantId, client) {
  const result = await client.query(
    `SELECT variant_id, stock_quantity, reserved_quantity, version, updated_at
     FROM inventory
     WHERE variant_id = $1
     FOR UPDATE`,
    [variantId]
  );
  return result.rows[0] || null;
}

/**
 * Acquires pessimistic row-level locks on multiple inventory rows in deterministic
 * ascending variant_id order to prevent deadlocks under concurrent multi-item checkouts
 * or batch expirations. Eliminates N+1 queries.
 */
async function lockManyByVariantIds(variantIds, client) {
  if (!variantIds || variantIds.length === 0) return [];
  const uniqueSortedIds = [...new Set(variantIds)].sort((a, b) => a - b);
  const result = await client.query(
    `SELECT i.variant_id, i.stock_quantity, i.reserved_quantity, i.version,
            v.sku, v.name_modifier, p.name AS product_name
     FROM inventory i
     INNER JOIN variants v ON v.id = i.variant_id
     INNER JOIN products p ON p.id = v.product_id
     WHERE i.variant_id = ANY($1::int[])
     ORDER BY i.variant_id ASC
     FOR UPDATE OF i`,
    [uniqueSortedIds]
  );
  return result.rows;
}

async function incrementReserved(variantId, delta, client) {
  const result = await client.query(
    `UPDATE inventory
     SET reserved_quantity = reserved_quantity + $2,
         version = version + 1,
         updated_at = NOW()
     WHERE variant_id = $1
     RETURNING variant_id, stock_quantity, reserved_quantity,
               (stock_quantity - reserved_quantity) AS available_quantity,
               version, updated_at`,
    [variantId, delta]
  );
  return result.rows[0];
}

async function decrementReserved(variantId, delta, client) {
  const result = await client.query(
    `UPDATE inventory
     SET reserved_quantity = reserved_quantity - $2,
         version = version + 1,
         updated_at = NOW()
     WHERE variant_id = $1
       AND reserved_quantity >= $2
     RETURNING variant_id, stock_quantity, reserved_quantity,
               (stock_quantity - reserved_quantity) AS available_quantity,
               version, updated_at`,
    [variantId, delta]
  );
  return result.rows[0] || null;
}

async function commitSale(variantId, quantity, client) {
  const result = await client.query(
    `UPDATE inventory
     SET stock_quantity = stock_quantity - $2,
         reserved_quantity = reserved_quantity - $2,
         version = version + 1,
         updated_at = NOW()
     WHERE variant_id = $1
       AND stock_quantity >= $2
       AND reserved_quantity >= $2
     RETURNING variant_id, stock_quantity, reserved_quantity,
               (stock_quantity - reserved_quantity) AS available_quantity,
               version, updated_at`,
    [variantId, quantity]
  );
  return result.rows[0] || null;
}

async function setStockQuantity(variantId, stockQuantity, client) {
  const result = await client.query(
    `UPDATE inventory
     SET stock_quantity = $2,
         version = version + 1,
         updated_at = NOW()
     WHERE variant_id = $1
     RETURNING variant_id, stock_quantity, reserved_quantity,
               (stock_quantity - reserved_quantity) AS available_quantity,
               version, updated_at`,
    [variantId, stockQuantity]
  );
  return result.rows[0] || null;
}

module.exports = {
  createInitial,
  findByVariantId,
  lockByVariantId,
  lockManyByVariantIds,
  incrementReserved,
  decrementReserved,
  commitSale,
  setStockQuantity,
};
