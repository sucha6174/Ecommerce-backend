const { withTransaction } = require('../config/database');
const productRepository = require('../repositories/product.repository');
const variantRepository = require('../repositories/variant.repository');
const inventoryRepository = require('../repositories/inventory.repository');
const AppError = require('../utils/AppError');
const { formatMoney, toMoneyNumber } = require('../utils/money');

function serializeVariant(variant, inventory = null) {
  const out = {
    ...variant,
    price_adjustment: toMoneyNumber(variant.price_adjustment),
  };
  if (inventory) {
    out.stock_quantity = inventory.stock_quantity;
    out.reserved_quantity = inventory.reserved_quantity;
    out.available_quantity = inventory.available_quantity;
    out.version = inventory.version;
  }
  return out;
}

async function listVariantsByProduct(productId) {
  const product = await productRepository.findById(productId);
  if (!product) {
    throw AppError.notFound(`Product with id ${productId} not found`, 'PRODUCT_NOT_FOUND');
  }
  const variants = await variantRepository.findByProductId(productId);
  return variants.map((v) => serializeVariant(v));
}

async function getVariantById(id) {
  const variant = await variantRepository.findByIdWithProductAndInventory(id);
  if (!variant) {
    throw AppError.notFound(`Variant with id ${id} not found`, 'VARIANT_NOT_FOUND');
  }
  return {
    ...serializeVariant(variant),
    base_price: toMoneyNumber(variant.base_price),
  };
}

/**
 * Atomically creates a variant and initializes its Inventory row with reserved_quantity = 0.
 */
async function createVariant(productId, payload) {
  return withTransaction(async (client) => {
    const product = await productRepository.findById(productId, client);
    if (!product) {
      throw AppError.notFound(`Product with id ${productId} not found`, 'PRODUCT_NOT_FOUND');
    }

    const existingSku = await variantRepository.findBySku(payload.sku, client);
    if (existingSku) {
      throw AppError.conflict(`Variant with SKU "${payload.sku}" already exists`, null, 'DUPLICATE_SKU');
    }

    const variant = await variantRepository.create(
      {
        productId,
        sku: payload.sku,
        nameModifier: payload.name_modifier,
        attributes: payload.attributes || {},
        priceAdjustment: formatMoney(payload.price_adjustment ?? 0),
        isActive: payload.is_active ?? true,
      },
      client
    );

    const inventory = await inventoryRepository.createInitial(
      variant.id,
      payload.stock_quantity ?? 0,
      client
    );

    return serializeVariant(variant, inventory);
  });
}

async function updateVariant(id, payload) {
  const existing = await variantRepository.findByIdWithProductAndInventory(id);
  if (!existing) {
    throw AppError.notFound(`Variant with id ${id} not found`, 'VARIANT_NOT_FOUND');
  }

  const updated = await variantRepository.update(id, {
    sku: payload.sku,
    nameModifier: payload.name_modifier,
    attributes: payload.attributes,
    priceAdjustment:
      payload.price_adjustment !== undefined ? formatMoney(payload.price_adjustment) : undefined,
    isActive: payload.is_active,
  });

  return serializeVariant(updated);
}

async function deleteVariant(id) {
  const deleted = await variantRepository.remove(id);
  if (!deleted) {
    throw AppError.notFound(`Variant with id ${id} not found`, 'VARIANT_NOT_FOUND');
  }
}

module.exports = {
  listVariantsByProduct,
  getVariantById,
  createVariant,
  updateVariant,
  deleteVariant,
};
