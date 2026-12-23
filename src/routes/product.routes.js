const express = require('express');
const productController = require('../controllers/product.controller');
const variantController = require('../controllers/variant.controller');
const validate = require('../middleware/validate');
const {
  listProductsSchema,
  productIdParamSchema,
  createProductSchema,
  updateProductSchema,
  productPriceQuerySchema,
} = require('../validators/product.validator');
const {
  createVariantSchema,
  productIdParamForVariantsSchema,
} = require('../validators/variant.validator');

const router = express.Router();

router.get('/', validate(listProductsSchema), productController.listProducts);
router.post('/', validate(createProductSchema), productController.createProduct);
router.get('/:id', validate(productIdParamSchema), productController.getProduct);
router.put('/:id', validate(updateProductSchema), productController.updateProduct);
router.patch('/:id', validate(updateProductSchema), productController.updateProduct);
router.delete('/:id', validate(productIdParamSchema), productController.deleteProduct);

// Dynamic pricing endpoint
router.get('/:id/price', validate(productPriceQuerySchema), productController.getProductPrice);

// Variant management under products
router.get(
  '/:productId/variants',
  validate(productIdParamForVariantsSchema),
  variantController.listVariantsByProduct
);
router.post('/:productId/variants', validate(createVariantSchema), variantController.createVariant);

module.exports = router;
