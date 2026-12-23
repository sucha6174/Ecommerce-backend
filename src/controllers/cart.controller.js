const cartService = require('../services/cart.service');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');

function resolveUserId(req) {
  const headerUser = req.headers['x-user-id'];
  const bodyUser = req.body && req.body.user_id;
  const queryUser = req.query && req.query.user_id;
  const userId = String(headerUser || bodyUser || queryUser || '').trim();
  if (!userId) {
    throw AppError.badRequest(
      'User identifier is required via X-User-Id header, user_id body field, or user_id query parameter',
      null,
      'USER_ID_REQUIRED'
    );
  }
  return userId;
}

const getCart = asyncHandler(async (req, res) => {
  const userId = resolveUserId(req);
  const cart = await cartService.getCart(userId);
  res.json({ data: cart });
});

const addItem = asyncHandler(async (req, res) => {
  const userId = resolveUserId(req);
  const result = await cartService.addItemToCart({
    userId,
    variantId: req.body.variant_id,
    quantity: req.body.quantity,
    userTier: req.body.user_tier || null,
    promoCode: req.body.promo_code || null,
  });
  res.status(201).json({ data: result });
});

const updateItem = asyncHandler(async (req, res) => {
  const userId = resolveUserId(req);
  const result = await cartService.updateCartItemQuantity({
    userId,
    itemId: req.params.id,
    quantity: req.body.quantity,
    userTier: req.body.user_tier || null,
    promoCode: req.body.promo_code || null,
  });
  res.json({ data: result });
});

const removeItem = asyncHandler(async (req, res) => {
  const userId = resolveUserId(req);
  const result = await cartService.removeCartItem({
    userId,
    itemId: req.params.id,
  });
  res.json({ data: result });
});

const checkout = asyncHandler(async (req, res) => {
  const userId = resolveUserId(req);
  const result = await cartService.checkoutCart({ userId });
  res.status(201).json({ data: result });
});

const listOrders = asyncHandler(async (req, res) => {
  const userId = resolveUserId(req);
  const orders = await cartService.listOrders(userId);
  res.json({ data: orders });
});

module.exports = {
  getCart,
  addItem,
  updateItem,
  removeItem,
  checkout,
  listOrders,
};
