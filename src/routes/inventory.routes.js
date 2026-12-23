const express = require('express');
const inventoryController = require('../controllers/inventory.controller');
const validate = require('../middleware/validate');
const {
  variantIdParamSchema,
  updateInventorySchema,
} = require('../validators/inventory.validator');

const router = express.Router();

router.get('/:variantId', validate(variantIdParamSchema), inventoryController.getInventory);
router.put('/:variantId', validate(updateInventorySchema), inventoryController.updateStock);
router.patch('/:variantId', validate(updateInventorySchema), inventoryController.updateStock);

module.exports = router;
