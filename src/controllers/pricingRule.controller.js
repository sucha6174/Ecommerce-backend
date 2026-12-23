const pricingRuleService = require('../services/pricingRule.service');
const asyncHandler = require('../utils/asyncHandler');

const listPricingRules = asyncHandler(async (req, res) => {
  const includeInactive = req.query.active_only !== 'true';
  const rules = await pricingRuleService.listPricingRules({ includeInactive });
  res.json({ data: rules });
});

const getPricingRule = asyncHandler(async (req, res) => {
  const rule = await pricingRuleService.getPricingRuleById(req.params.id);
  res.json({ data: rule });
});

const createPricingRule = asyncHandler(async (req, res) => {
  const rule = await pricingRuleService.createPricingRule(req.body);
  res.status(201).json({ data: rule });
});

const updatePricingRule = asyncHandler(async (req, res) => {
  const rule = await pricingRuleService.updatePricingRule(req.params.id, req.body);
  res.json({ data: rule });
});

const deletePricingRule = asyncHandler(async (req, res) => {
  await pricingRuleService.deletePricingRule(req.params.id);
  res.status(204).send();
});

module.exports = {
  listPricingRules,
  getPricingRule,
  createPricingRule,
  updatePricingRule,
  deletePricingRule,
};
