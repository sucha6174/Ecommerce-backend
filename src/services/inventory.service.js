const { withTransaction } = require('../config/database');
const inventoryRepository = require('../repositories/inventory.repository');
const AppError = require('../utils/AppError');

async function getInventory(variantId) {
  const inventory = await inventoryRepository.findByVariantId(variantId);
  if (!inventory) {
    throw AppError.notFound(`Inventory record for variant ${variantId} not found`, 'INVENTORY_NOT_FOUND');
  }
  return inventory;
}

/**
 * Updates physical stock quantity safely inside a transaction with SELECT ... FOR UPDATE.
 * Prevents reducing stock below currently reserved quantity.
 */
async function updateStock(variantId, stockQuantity) {
  return withTransaction(async (client) => {
    const locked = await inventoryRepository.lockByVariantId(variantId, client);
    if (!locked) {
      throw AppError.notFound(`Inventory record for variant ${variantId} not found`, 'INVENTORY_NOT_FOUND');
    }
    if (stockQuantity < locked.reserved_quantity) {
      throw AppError.conflict(
        `Cannot set stock_quantity (${stockQuantity}) below reserved_quantity (${locked.reserved_quantity})`,
        {
          variant_id: variantId,
          reserved_quantity: locked.reserved_quantity,
          requested_stock_quantity: stockQuantity,
        },
        'STOCK_BELOW_RESERVED'
      );
    }
    return inventoryRepository.setStockQuantity(variantId, stockQuantity, client);
  });
}

/**
 * Reserves stock inside an caller-managed transaction using pessimistic row-level locking
 * (SELECT ... FOR UPDATE). Throws 409 Conflict if available stock is insufficient.
 */
async function reserveStock(client, variantId, quantity) {
  if (quantity <= 0) {
    throw AppError.badRequest('Reservation quantity must be greater than zero', null, 'INVALID_QUANTITY');
  }

  const locked = await inventoryRepository.lockByVariantId(variantId, client);
  if (!locked) {
    throw AppError.notFound(`Inventory record for variant ${variantId} not found`, 'INVENTORY_NOT_FOUND');
  }

  const available = locked.stock_quantity - locked.reserved_quantity;
  if (available < quantity) {
    throw AppError.conflict(
      `Insufficient available inventory for variant ${variantId}`,
      {
        variant_id: variantId,
        stock_quantity: locked.stock_quantity,
        reserved_quantity: locked.reserved_quantity,
        available_quantity: available,
        requested_quantity: quantity,
      },
      'INSUFFICIENT_STOCK'
    );
  }

  return inventoryRepository.incrementReserved(variantId, quantity, client);
}

/**
 * Releases reserved stock inside a caller-managed transaction using pessimistic locking.
 * Guards explicitly against negative reserved_quantity.
 */
async function releaseReservedStock(client, variantId, quantity) {
  if (quantity <= 0) return null;

  const locked = await inventoryRepository.lockByVariantId(variantId, client);
  if (!locked) return null;

  if (locked.reserved_quantity < quantity) {
    throw AppError.conflict(
      `Cannot release ${quantity} units for variant ${variantId}; only ${locked.reserved_quantity} reserved`,
      {
        variant_id: variantId,
        reserved_quantity: locked.reserved_quantity,
        requested_release: quantity,
      },
      'INSUFFICIENT_RESERVED_STOCK'
    );
  }

  return inventoryRepository.decrementReserved(variantId, quantity, client);
}

module.exports = {
  getInventory,
  updateStock,
  reserveStock,
  releaseReservedStock,
};
