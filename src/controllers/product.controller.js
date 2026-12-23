const productService = require('../services/product.service');
const pricingEngine = require('../services/pricing/pricingEngine.service');
const asyncHandler = require('../utils/asyncHandler');

const listProducts = asyncHandler(async (req, res) => {
  const result = await productService.listProducts(req.query);
  res.json(result);
});

const getProduct = asyncHandler(async (req, res) => {
  const product = await productService.getProductById(req.params.id);
  res.json({ data: product });
});

const createProduct = asyncHandler(async (req, res) => {
  const product = await productService.createProduct(req.body);
  res.status(201).json({ data: product });
});

const updateProduct = asyncHandler(async (req, res) => {
  const product = await productService.updateProduct(req.params.id, req.body);
  res.json({ data: product });
});

const deleteProduct = asyncHandler(async (req, res) => {
  await productService.deleteProduct(req.params.id);
  res.status(204).send();
});

const getProductPrice = asyncHandler(async (req, res) => {
  const priceResult = await pricingEngine.calculatePriceForProduct({
    productId: req.params.id,
    variantId: req.query.variant_id || null,
    quantity: req.query.quantity,
    userTier: req.query.user_tier || null,
    promoCode: req.query.promo_code || null,
  });
  res.json(priceResult);
});

module.exports = {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  getProductPrice,
};
