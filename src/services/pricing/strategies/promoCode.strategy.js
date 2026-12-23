const { matchesScopeFilters, applyRuleDiscount } = require('./base.strategy');
const { multiplyMoney, toDecimal } = require('../../../utils/money');

const promoCodeStrategy = {
  ruleType: 'PROMO_CODE',

  isEligible(rule, context) {
    if (!context.promoCode) return false;
    const payload = rule.condition_payload || {};
    if (!payload.code) return false;

    const normalizedInput = context.promoCode.trim().toUpperCase();
    const normalizedRuleCode = String(payload.code).trim().toUpperCase();
    if (normalizedInput !== normalizedRuleCode) return false;

    if (payload.min_subtotal !== undefined && payload.min_subtotal !== null) {
      const subtotal = multiplyMoney(context.currentUnitPrice, context.quantity);
      if (subtotal.lessThan(toDecimal(payload.min_subtotal))) return false;
    }

    return matchesScopeFilters(payload, context);
  },

  apply(currentPrice, rule) {
    return applyRuleDiscount(currentPrice, rule);
  },
};

module.exports = promoCodeStrategy;
