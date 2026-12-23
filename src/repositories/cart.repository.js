const { query } = require('../config/database');

async function findOrCreateCart(userId, userTier = null, client) {
  const result = await client.query(
    `INSERT INTO carts (user_id, user_tier)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE
       SET user_tier = COALESCE($2, carts.user_tier),
           updated_at = NOW()
     RETURNING id, user_id, user_tier, created_at, updated_at`,
    [userId, userTier]
  );
  return result.rows[0];
}

async function findCartByUserId(userId, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT id, user_id, user_tier, created_at, updated_at
     FROM carts
     WHERE user_id = $1`,
    [userId]
  );
  return result.rows[0] || null;
}

async function findActiveItemsByCartId(cartId, client = null, { forUpdate = false } = {}) {
  const exec = client ? client.query.bind(client) : query;
  const lockClause = forUpdate ? 'FOR UPDATE OF ci' : '';
  const result = await exec(
    `SELECT ci.id, ci.cart_id, ci.variant_id, ci.quantity,
            ci.unit_base_price, ci.snapshotted_price, ci.applied_discounts,
            ci.reservation_status, ci.reservation_expires_at,
            ci.created_at, ci.updated_at,
            v.sku, v.name_modifier, v.product_id, p.name AS product_name
     FROM cart_items ci
     INNER JOIN variants v ON v.id = ci.variant_id
     INNER JOIN products p ON p.id = v.product_id
     WHERE ci.cart_id = $1
       AND ci.reservation_status = 'ACTIVE'
     ORDER BY ci.variant_id ASC, ci.id ASC
     ${lockClause}`,
    [cartId]
  );
  return result.rows;
}

async function findActiveItemByCartAndVariant(cartId, variantId, client) {
  const result = await client.query(
    `SELECT id, cart_id, variant_id, quantity, unit_base_price, snapshotted_price,
            applied_discounts, reservation_status, reservation_expires_at, created_at, updated_at
     FROM cart_items
     WHERE cart_id = $1
       AND variant_id = $2
       AND reservation_status = 'ACTIVE'
     FOR UPDATE`,
    [cartId, variantId]
  );
  return result.rows[0] || null;
}

async function findItemByIdForUpdate(itemId, client) {
  const result = await client.query(
    `SELECT ci.id, ci.cart_id, ci.variant_id, ci.quantity,
            ci.unit_base_price, ci.snapshotted_price, ci.applied_discounts,
            ci.reservation_status, ci.reservation_expires_at,
            c.user_id, c.user_tier
     FROM cart_items ci
     INNER JOIN carts c ON c.id = ci.cart_id
     WHERE ci.id = $1
     FOR UPDATE OF ci`,
    [itemId]
  );
  return result.rows[0] || null;
}

async function insertCartItem(item, client) {
  const result = await client.query(
    `INSERT INTO cart_items
       (cart_id, variant_id, quantity, unit_base_price, snapshotted_price,
        applied_discounts, reservation_status, reservation_expires_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'ACTIVE', $7)
     RETURNING id, cart_id, variant_id, quantity, unit_base_price, snapshotted_price,
               applied_discounts, reservation_status, reservation_expires_at, created_at, updated_at`,
    [
      item.cartId,
      item.variantId,
      item.quantity,
      item.unitBasePrice,
      item.snapshottedPrice,
      JSON.stringify(item.appliedDiscounts || []),
      item.reservationExpiresAt,
    ]
  );
  return result.rows[0];
}

async function updateCartItemQuantityAndSnapshot(
  { id, quantity, unitBasePrice, snapshottedPrice, appliedDiscounts, reservationExpiresAt },
  client
) {
  const result = await client.query(
    `UPDATE cart_items
     SET quantity = $2,
         unit_base_price = $3,
         snapshotted_price = $4,
         applied_discounts = $5::jsonb,
         reservation_expires_at = $6,
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, cart_id, variant_id, quantity, unit_base_price, snapshotted_price,
               applied_discounts, reservation_status, reservation_expires_at, created_at, updated_at`,
    [
      id,
      quantity,
      unitBasePrice,
      snapshottedPrice,
      JSON.stringify(appliedDiscounts || []),
      reservationExpiresAt,
    ]
  );
  return result.rows[0];
}

async function updateItemsStatus(itemIds, status, client) {
  if (!itemIds || itemIds.length === 0) return 0;
  const result = await client.query(
    `UPDATE cart_items
     SET reservation_status = $2,
         updated_at = NOW()
     WHERE id = ANY($1::int[])
       AND reservation_status = 'ACTIVE'`,
    [itemIds, status]
  );
  return result.rowCount;
}

/**
 * Selects expired ACTIVE reservations using SKIP LOCKED so concurrent workers
 * never process the same cart item twice.
 */
async function lockExpiredActiveItems(batchSize, client) {
  const result = await client.query(
    `SELECT id, cart_id, variant_id, quantity, reservation_expires_at
     FROM cart_items
     WHERE reservation_status = 'ACTIVE'
       AND reservation_expires_at <= NOW()
     ORDER BY variant_id ASC, id ASC
     LIMIT $1
     FOR UPDATE SKIP LOCKED`,
    [batchSize]
  );
  return result.rows;
}

module.exports = {
  findOrCreateCart,
  findCartByUserId,
  findActiveItemsByCartId,
  findActiveItemByCartAndVariant,
  findItemByIdForUpdate,
  insertCartItem,
  updateCartItemQuantityAndSnapshot,
  updateItemsStatus,
  lockExpiredActiveItems,
};
