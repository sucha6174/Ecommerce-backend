const { withTransaction } = require('../config/database');
const logger = require('../config/logger');
const cartRepository = require('../repositories/cart.repository');
const inventoryRepository = require('../repositories/inventory.repository');

/**
 * Releases expired ACTIVE cart reservations idempotently in a single atomic transaction.
 *
 * Safety guarantees:
 * 1. SELECT ... FOR UPDATE SKIP LOCKED ensures multiple workers never claim the same row.
 * 2. Aggregates release counts per variant_id and locks inventory rows in ascending order (no deadlocks).
 * 3. Explicitly verifies reserved_quantity >= releaseQty before decrementing (never goes negative).
 * 4. Marks claimed cart items RELEASED inside the same transaction so re-runs cannot double-release.
 */
async function releaseExpiredReservations({ batchSize = 200 } = {}) {
  return withTransaction(async (client) => {
    const expiredItems = await cartRepository.lockExpiredActiveItems(batchSize, client);
    if (expiredItems.length === 0) {
      return {
        expired_items_processed: 0,
        units_released: 0,
        variants_updated: 0,
        discrepancies: 0,
      };
    }

    // Aggregate quantities to release per variant_id
    const releaseByVariant = new Map();
    for (const item of expiredItems) {
      const current = releaseByVariant.get(item.variant_id) || 0;
      releaseByVariant.set(item.variant_id, current + item.quantity);
    }

    const variantIds = [...releaseByVariant.keys()].sort((a, b) => a - b);
    const lockedInventories = await inventoryRepository.lockManyByVariantIds(variantIds, client);
    const inventoryMap = new Map(lockedInventories.map((inv) => [inv.variant_id, inv]));

    let unitsReleased = 0;
    let variantsUpdated = 0;
    let discrepancies = 0;

    for (const variantId of variantIds) {
      const requestedRelease = releaseByVariant.get(variantId);
      const inv = inventoryMap.get(variantId);

      if (!inv) {
        discrepancies += 1;
        logger.warn('Expired reservation references missing inventory row', {
          variant_id: variantId,
          requested_release: requestedRelease,
        });
        continue;
      }

      if (inv.reserved_quantity < requestedRelease) {
        discrepancies += 1;
        logger.warn('Reserved quantity lower than expired cart total; clamping release to avoid negative inventory', {
          variant_id: variantId,
          reserved_quantity: inv.reserved_quantity,
          requested_release: requestedRelease,
        });
      }

      const safeRelease = Math.min(inv.reserved_quantity, requestedRelease);
      if (safeRelease > 0) {
        const updated = await inventoryRepository.decrementReserved(variantId, safeRelease, client);
        if (updated) {
          unitsReleased += safeRelease;
          variantsUpdated += 1;
        }
      }
    }

    const itemIds = expiredItems.map((i) => i.id);
    await cartRepository.updateItemsStatus(itemIds, 'RELEASED', client);

    logger.info('Released expired inventory reservations', {
      expired_items_processed: expiredItems.length,
      units_released: unitsReleased,
      variants_updated: variantsUpdated,
      discrepancies,
    });

    return {
      expired_items_processed: expiredItems.length,
      units_released: unitsReleased,
      variants_updated: variantsUpdated,
      discrepancies,
    };
  });
}

module.exports = {
  releaseExpiredReservations,
};
