const express = require('express');
const variantController = require('../controllers/variant.controller');
const validate = require('../middleware/validate');
const {
  variantIdParamSchema,
  updateVariantSchema,
  variantPriceQuerySchema,
} = require('../validators/variant.validator');

const router = express.Router();

router.get('/:id', validate(variantIdParamSchema), variantController.getVariant);
router.put('/:id', validate(updateVariantSchema), variantController.updateVariant);
router.patch('/:id', validate(updateVariantSchema), variantController.updateVariant);
router.delete('/:id', validate(variantIdParamSchema), variantController.deleteVariant);
router.get('/:id/price', validate(variantPriceQuerySchema), variantController.getVariantPrice);

module.exports = router;
