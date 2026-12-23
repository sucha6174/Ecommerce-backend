const { matchesScopeFilters, applyRuleDiscount } = require('./base.strategy');

const categoryStrategy = {
  ruleType: 'CATEGORY',

  isEligible(rule, context) {
    const payload = rule.condition_payload || {};
    if (!Array.isArray(payload.category_ids) || payload.category_ids.length === 0) {
      return false;
    }
    return matchesScopeFilters(payload, context);
  },

  apply(currentPrice, rule) {
    return applyRuleDiscount(currentPrice, rule);
  },
};

module.exports = categoryStrategy;
