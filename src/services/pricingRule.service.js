const pricingRuleRepository = require('../repositories/pricingRule.repository');
const AppError = require('../utils/AppError');
const { formatMoney, toMoneyNumber } = require('../utils/money');

function serializeRule(rule) {
  return {
    ...rule,
    discount_value: toMoneyNumber(rule.discount_value),
  };
}

async function listPricingRules({ includeInactive = true } = {}) {
  const rules = await pricingRuleRepository.findAll({ includeInactive });
  return rules.map(serializeRule);
}

async function getPricingRuleById(id) {
  const rule = await pricingRuleRepository.findById(id);
  if (!rule) {
    throw AppError.notFound(`Pricing rule with id ${id} not found`, 'PRICING_RULE_NOT_FOUND');
  }
  return serializeRule(rule);
}

async function createPricingRule(payload) {
  if (payload.discount_type === 'PERCENTAGE' && payload.discount_value > 100) {
    throw AppError.badRequest('Percentage discount value cannot exceed 100', null, 'INVALID_DISCOUNT_VALUE');
  }
  if (payload.starts_at && payload.ends_at && new Date(payload.ends_at) <= new Date(payload.starts_at)) {
    throw AppError.badRequest('ends_at must be later than starts_at', null, 'INVALID_DATE_WINDOW');
  }

  const created = await pricingRuleRepository.create({
    name: payload.name,
    description: payload.description,
    ruleType: payload.rule_type,
    discountType: payload.discount_type,
    discountValue: formatMoney(payload.discount_value),
    priority: payload.priority,
    stackingBehavior: payload.stacking_behavior,
    conditionPayload: payload.condition_payload,
    startsAt: payload.starts_at,
    endsAt: payload.ends_at,
    isActive: payload.is_active,
  });

  return serializeRule(created);
}

async function updatePricingRule(id, payload) {
  const existing = await pricingRuleRepository.findById(id);
  if (!existing) {
    throw AppError.notFound(`Pricing rule with id ${id} not found`, 'PRICING_RULE_NOT_FOUND');
  }

  const nextDiscountType = payload.discount_type ?? existing.discount_type;
  const nextDiscountValue =
    payload.discount_value !== undefined ? payload.discount_value : Number(existing.discount_value);
  if (nextDiscountType === 'PERCENTAGE' && nextDiscountValue > 100) {
    throw AppError.badRequest('Percentage discount value cannot exceed 100', null, 'INVALID_DISCOUNT_VALUE');
  }

  const updated = await pricingRuleRepository.update(id, {
    name: payload.name,
    description: payload.description,
    ruleType: payload.rule_type,
    discountType: payload.discount_type,
    discountValue:
      payload.discount_value !== undefined ? formatMoney(payload.discount_value) : undefined,
    priority: payload.priority,
    stackingBehavior: payload.stacking_behavior,
    conditionPayload: payload.condition_payload,
    startsAt: payload.starts_at,
    endsAt: payload.ends_at,
    isActive: payload.is_active,
  });

  return serializeRule(updated);
}

async function deletePricingRule(id) {
  const deleted = await pricingRuleRepository.remove(id);
  if (!deleted) {
    throw AppError.notFound(`Pricing rule with id ${id} not found`, 'PRICING_RULE_NOT_FOUND');
  }
}

module.exports = {
  listPricingRules,
  getPricingRuleById,
  createPricingRule,
  updatePricingRule,
  deletePricingRule,
};
