const variantService = require('../services/variant.service');
const pricingEngine = require('../services/pricing/pricingEngine.service');
const asyncHandler = require('../utils/asyncHandler');

const listVariantsByProduct = asyncHandler(async (req, res) => {
  const variants = await variantService.listVariantsByProduct(req.params.productId);
  res.json({ data: variants });
});

const createVariant = asyncHandler(async (req, res) => {
  const variant = await variantService.createVariant(req.params.productId, req.body);
  res.status(201).json({ data: variant });
});

const getVariant = asyncHandler(async (req, res) => {
  const variant = await variantService.getVariantById(req.params.id);
  res.json({ data: variant });
});

const updateVariant = asyncHandler(async (req, res) => {
  const variant = await variantService.updateVariant(req.params.id, req.body);
  res.json({ data: variant });
});

const deleteVariant = asyncHandler(async (req, res) => {
  await variantService.deleteVariant(req.params.id);
  res.status(204).send();
});

const getVariantPrice = asyncHandler(async (req, res) => {
  const result = await pricingEngine.calculatePriceForVariant({
    variantId: req.params.id,
    quantity: req.query.quantity,
    userTier: req.query.user_tier || null,
    promoCode: req.query.promo_code || null,
  });
  res.json(result.response);
});

module.exports = {
  listVariantsByProduct,
  createVariant,
  getVariant,
  updateVariant,
  deleteVariant,
  getVariantPrice,
};
