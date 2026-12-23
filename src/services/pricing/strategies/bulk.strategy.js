const { matchesScopeFilters, applyRuleDiscount } = require('./base.strategy');

const bulkStrategy = {
  ruleType: 'BULK',

  isEligible(rule, context) {
    const payload = rule.condition_payload || {};
    if (payload.min_quantity === undefined && payload.max_quantity === undefined) {
      return false;
    }
    return matchesScopeFilters(payload, context);
  },

  apply(currentPrice, rule) {
    return applyRuleDiscount(currentPrice, rule);
  },
};

module.exports = bulkStrategy;
