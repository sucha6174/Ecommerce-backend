const express = require('express');
const pricingRuleController = require('../controllers/pricingRule.controller');
const validate = require('../middleware/validate');
const {
  createPricingRuleSchema,
  updatePricingRuleSchema,
  ruleIdParamSchema,
} = require('../validators/pricingRule.validator');

const router = express.Router();

router.get('/', pricingRuleController.listPricingRules);
router.post('/', validate(createPricingRuleSchema), pricingRuleController.createPricingRule);
router.get('/:id', validate(ruleIdParamSchema), pricingRuleController.getPricingRule);
router.put('/:id', validate(updatePricingRuleSchema), pricingRuleController.updatePricingRule);
router.patch('/:id', validate(updatePricingRuleSchema), pricingRuleController.updatePricingRule);
router.delete('/:id', validate(ruleIdParamSchema), pricingRuleController.deletePricingRule);

module.exports = router;
