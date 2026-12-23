const { matchesScopeFilters, applyRuleDiscount } = require('./base.strategy');

const seasonalStrategy = {
  ruleType: 'SEASONAL',

  isEligible(rule, context) {
    const now = context.asOf || new Date();
    if (rule.starts_at && new Date(rule.starts_at) > now) return false;
    if (rule.ends_at && new Date(rule.ends_at) < now) return false;
    return matchesScopeFilters(rule.condition_payload, context);
  },

  apply(currentPrice, rule) {
    return applyRuleDiscount(currentPrice, rule);
  },
};

module.exports = seasonalStrategy;
