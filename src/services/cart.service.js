const crypto = require('crypto');
const { withTransaction } = require('../config/database');
const { loadEnv } = require('../config/env');
const cartRepository = require('../repositories/cart.repository');
const variantRepository = require('../repositories/variant.repository');
const inventoryRepository = require('../repositories/inventory.repository');
const orderRepository = require('../repositories/order.repository');
const inventoryService = require('./inventory.service');
const pricingEngine = require('./pricing/pricingEngine.service');
const AppError = require('../utils/AppError');
const {
  addMoney,
  multiplyMoney,
  formatMoney,
  toMoneyNumber,
  toDecimal,
} = require('../utils/money');

function serializeCartItem(row) {
  const lineTotal = multiplyMoney(row.snapshotted_price, row.quantity);
  return {
    id: row.id,
    cart_id: row.cart_id,
    variant_id: row.variant_id,
    product_id: row.product_id,
    sku: row.sku,
    product_name: row.product_name,
    variant_name: row.name_modifier,
    quantity: row.quantity,
    unit_base_price: toMoneyNumber(row.unit_base_price),
    snapshotted_price: toMoneyNumber(row.snapshotted_price),
    line_total: toMoneyNumber(lineTotal),
    applied_discounts: row.applied_discounts || [],
    reservation_status: row.reservation_status,
    reservation_expires_at: row.reservation_expires_at,
  };
}

function computeReservationExpiry() {
  const env = loadEnv();
  return new Date(Date.now() + env.RESERVATION_TTL_MINUTES * 60 * 1000);
}

async function getCart(userId) {
  const cart = await cartRepository.findCartByUserId(userId);
  if (!cart) {
    return {
      user_id: userId,
      user_tier: null,
      currency: 'USD',
      items: [],
      item_count: 0,
      total_amount: 0,
    };
  }

  const items = await cartRepository.findActiveItemsByCartId(cart.id);
  const serialized = items.map(serializeCartItem);
  const total = serialized.reduce(
    (acc, item) => addMoney(acc, item.line_total),
    toDecimal('0.00')
  );

  return {
    id: cart.id,
    user_id: cart.user_id,
    user_tier: cart.user_tier,
    currency: 'USD',
    items: serialized,
    item_count: serialized.reduce((acc, item) => acc + item.quantity, 0),
    total_amount: toMoneyNumber(total),
  };
}

/**
 * Adds a variant to the user's cart with atomic pessimistic row-level locking
 * (SELECT ... FOR UPDATE) and captures an immutable price snapshot.
 */
async function addItemToCart({ userId, variantId, quantity, userTier = null, promoCode = null }) {
  return withTransaction(async (client) => {
    const variant = await variantRepository.findByIdWithProductAndInventory(variantId, client);
    if (!variant) {
      throw AppError.notFound(`Variant with id ${variantId} not found`, 'VARIANT_NOT_FOUND');
    }
    if (!variant.is_active || variant.product_status !== 'active') {
      throw AppError.badRequest(
        'Cannot add an inactive variant or product to cart',
        null,
        'VARIANT_UNAVAILABLE'
      );
    }

    const cart = await cartRepository.findOrCreateCart(userId, userTier, client);
    const existingItem = await cartRepository.findActiveItemByCartAndVariant(
      cart.id,
      variantId,
      client
    );

    const newQuantity = existingItem ? existingItem.quantity + quantity : quantity;
    const effectiveTier = userTier || cart.user_tier || null;

    // 1. Pessimistic lock & reserve the requested delta inside this transaction
    const updatedInventory = await inventoryService.reserveStock(client, variantId, quantity);

    // 2. Calculate live price strictly for this snapshot moment (using Decimal.js)
    const pricing = await pricingEngine.calculatePriceForVariant(
      {
        variantId,
        quantity: newQuantity,
        userTier: effectiveTier,
        promoCode,
      },
      client
    );

    const reservationExpiresAt = computeReservationExpiry();
    let savedItem;

    if (existingItem) {
      savedItem = await cartRepository.updateCartItemQuantityAndSnapshot(
        {
          id: existingItem.id,
          quantity: newQuantity,
          unitBasePrice: formatMoney(pricing.unitBasePrice),
          snapshottedPrice: formatMoney(pricing.finalUnitPrice),
          appliedDiscounts: pricing.appliedDiscounts,
          reservationExpiresAt,
        },
        client
      );
    } else {
      savedItem = await cartRepository.insertCartItem(
        {
          cartId: cart.id,
          variantId,
          quantity: newQuantity,
          unitBasePrice: formatMoney(pricing.unitBasePrice),
          snapshottedPrice: formatMoney(pricing.finalUnitPrice),
          appliedDiscounts: pricing.appliedDiscounts,
          reservationExpiresAt,
        },
        client
      );
    }

    return {
      item: {
        ...savedItem,
        sku: variant.sku,
        product_name: variant.product_name,
        variant_name: variant.name_modifier,
        unit_base_price: toMoneyNumber(savedItem.unit_base_price),
        snapshotted_price: toMoneyNumber(savedItem.snapshotted_price),
        line_total: toMoneyNumber(multiplyMoney(savedItem.snapshotted_price, savedItem.quantity)),
      },
      inventory: {
        variant_id: updatedInventory.variant_id,
        stock_quantity: updatedInventory.stock_quantity,
        reserved_quantity: updatedInventory.reserved_quantity,
        available_quantity: updatedInventory.available_quantity,
      },
    };
  });
}

/**
 * Updates quantity of an existing active cart item and atomically adjusts
 * reserved inventory (either reserving the increase or releasing the decrease).
 */
async function updateCartItemQuantity({ userId, itemId, quantity, userTier = null, promoCode = null }) {
  return withTransaction(async (client) => {
    const item = await cartRepository.findItemByIdForUpdate(itemId, client);
    if (!item || item.user_id !== userId) {
      throw AppError.notFound(`Cart item with id ${itemId} not found`, 'CART_ITEM_NOT_FOUND');
    }
    if (item.reservation_status !== 'ACTIVE') {
      throw AppError.conflict(
        `Cart item ${itemId} is no longer active (status: ${item.reservation_status})`,
        null,
        'CART_ITEM_INACTIVE'
      );
    }

    const delta = quantity - item.quantity;
    let updatedInventory;

    if (delta > 0) {
      updatedInventory = await inventoryService.reserveStock(client, item.variant_id, delta);
    } else if (delta < 0) {
      updatedInventory = await inventoryService.releaseReservedStock(
        client,
        item.variant_id,
        Math.abs(delta)
      );
    } else {
      updatedInventory = await inventoryRepository.findByVariantId(item.variant_id, client);
    }

    // Only recalculate snapshot when quantity changes or a new promo/tier is explicitly supplied
    let unitBasePrice = item.unit_base_price;
    let snapshottedPrice = item.snapshotted_price;
    let appliedDiscounts = item.applied_discounts;

    if (delta !== 0 || promoCode !== null || userTier !== null) {
      const pricing = await pricingEngine.calculatePriceForVariant(
        {
          variantId: item.variant_id,
          quantity,
          userTier: userTier || item.user_tier || null,
          promoCode,
        },
        client
      );
      unitBasePrice = formatMoney(pricing.unitBasePrice);
      snapshottedPrice = formatMoney(pricing.finalUnitPrice);
      appliedDiscounts = pricing.appliedDiscounts;
    }

    const updatedItem = await cartRepository.updateCartItemQuantityAndSnapshot(
      {
        id: item.id,
        quantity,
        unitBasePrice,
        snapshottedPrice,
        appliedDiscounts,
        reservationExpiresAt: computeReservationExpiry(),
      },
      client
    );

    return {
      item: {
        ...updatedItem,
        unit_base_price: toMoneyNumber(updatedItem.unit_base_price),
        snapshotted_price: toMoneyNumber(updatedItem.snapshotted_price),
        line_total: toMoneyNumber(multiplyMoney(updatedItem.snapshotted_price, updatedItem.quantity)),
      },
      inventory: updatedInventory
        ? {
            variant_id: updatedInventory.variant_id,
            stock_quantity: updatedInventory.stock_quantity,
            reserved_quantity: updatedInventory.reserved_quantity,
            available_quantity: updatedInventory.available_quantity,
          }
        : null,
    };
  });
}

/**
 * Removes an active cart item and atomically releases its reserved stock.
 */
async function removeCartItem({ userId, itemId }) {
  return withTransaction(async (client) => {
    const item = await cartRepository.findItemByIdForUpdate(itemId, client);
    if (!item || item.user_id !== userId) {
      throw AppError.notFound(`Cart item with id ${itemId} not found`, 'CART_ITEM_NOT_FOUND');
    }
    if (item.reservation_status !== 'ACTIVE') {
      throw AppError.conflict(
        `Cart item ${itemId} is already ${item.reservation_status}`,
        null,
        'CART_ITEM_INACTIVE'
      );
    }

    const updatedInventory = await inventoryService.releaseReservedStock(
      client,
      item.variant_id,
      item.quantity
    );

    await cartRepository.updateItemsStatus([item.id], 'RELEASED', client);

    return {
      removed_item_id: item.id,
      released_quantity: item.quantity,
      inventory: updatedInventory
        ? {
            variant_id: updatedInventory.variant_id,
            stock_quantity: updatedInventory.stock_quantity,
            reserved_quantity: updatedInventory.reserved_quantity,
            available_quantity: updatedInventory.available_quantity,
          }
        : null,
    };
  });
}

/**
 * Atomically converts all active cart reservations into a finalized order.
 * - Locks active cart items FOR UPDATE
 * - Locks all inventory rows in ONE bulk query sorted by variant_id ASC (deadlock-free, no N+1)
 * - Validates reservation expiry timestamps
 * - Uses snapshotted_price (never recalculates live prices at checkout)
 * - Permanently decrements both stock_quantity and reserved_quantity
 */
async function checkoutCart({ userId }) {
  return withTransaction(async (client) => {
    const cart = await cartRepository.findCartByUserId(userId, client);
    if (!cart) {
      throw AppError.badRequest('Cart is empty', null, 'CART_EMPTY');
    }

    const activeItems = await cartRepository.findActiveItemsByCartId(cart.id, client, {
      forUpdate: true,
    });
    if (activeItems.length === 0) {
      throw AppError.badRequest('Cart has no active items to check out', null, 'CART_EMPTY');
    }

    const now = new Date();
    const expiredItems = activeItems.filter((item) => new Date(item.reservation_expires_at) <= now);
    if (expiredItems.length > 0) {
      throw AppError.conflict(
        'One or more cart item reservations have expired',
        {
          expired_item_ids: expiredItems.map((i) => i.id),
          expired_variant_ids: expiredItems.map((i) => i.variant_id),
        },
        'RESERVATION_EXPIRED'
      );
    }

    // Bulk-lock all referenced inventory rows in deterministic ascending variant_id order (no N+1)
    const variantIds = activeItems.map((item) => item.variant_id);
    const lockedInventories = await inventoryRepository.lockManyByVariantIds(variantIds, client);
    const inventoryMap = new Map(lockedInventories.map((inv) => [inv.variant_id, inv]));

    let orderTotal = toDecimal('0.00');
    const orderItemsPayload = [];

    for (const item of activeItems) {
      const inv = inventoryMap.get(item.variant_id);
      if (!inv) {
        throw AppError.notFound(
          `Inventory record for variant ${item.variant_id} not found`,
          'INVENTORY_NOT_FOUND'
        );
      }
      if (inv.stock_quantity < item.quantity || inv.reserved_quantity < item.quantity) {
        throw AppError.conflict(
          `Inventory state inconsistent for variant ${item.variant_id}`,
          {
            variant_id: item.variant_id,
            stock_quantity: inv.stock_quantity,
            reserved_quantity: inv.reserved_quantity,
            requested_quantity: item.quantity,
          },
          'INSUFFICIENT_STOCK'
        );
      }

      const committed = await inventoryRepository.commitSale(item.variant_id, item.quantity, client);
      if (!committed) {
        throw AppError.conflict(
          `Failed to finalize inventory deduction for variant ${item.variant_id}`,
          null,
          'CHECKOUT_CONFLICT'
        );
      }

      const lineTotal = multiplyMoney(item.snapshotted_price, item.quantity);
      orderTotal = addMoney(orderTotal, lineTotal);

      orderItemsPayload.push({
        variantId: item.variant_id,
        sku: inv.sku,
        productName: inv.product_name,
        variantName: inv.name_modifier,
        quantity: item.quantity,
        unitPrice: formatMoney(item.snapshotted_price),
        lineTotal: formatMoney(lineTotal),
        appliedDiscounts: item.applied_discounts || [],
      });
    }

    const orderNumber = `ORD-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const order = await orderRepository.createOrder(
      {
        orderNumber,
        userId,
        cartId: cart.id,
        totalAmount: formatMoney(orderTotal),
        currency: 'USD',
      },
      client
    );

    const createdItems = await orderRepository.createOrderItems(order.id, orderItemsPayload, client);

    await cartRepository.updateItemsStatus(
      activeItems.map((i) => i.id),
      'CHECKED_OUT',
      client
    );

    return {
      order: {
        ...order,
        total_amount: toMoneyNumber(order.total_amount),
        items: createdItems.map((item) => ({
          ...item,
          unit_price: toMoneyNumber(item.unit_price),
          line_total: toMoneyNumber(item.line_total),
        })),
      },
    };
  });
}

async function listOrders(userId) {
  const orders = await orderRepository.findByUserId(userId);
  return orders.map((order) => ({
    ...order,
    total_amount: toMoneyNumber(order.total_amount),
  }));
}

module.exports = {
  getCart,
  addItemToCart,
  updateCartItemQuantity,
  removeCartItem,
  checkoutCart,
  listOrders,
};
