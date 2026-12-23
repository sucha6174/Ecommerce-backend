const { matchesScopeFilters, applyRuleDiscount } = require('./base.strategy');

const userTierStrategy = {
  ruleType: 'USER_TIER',

  isEligible(rule, context) {
    if (!context.userTier) return false;
    const payload = rule.condition_payload || {};
    const normalizedUserTier = context.userTier.trim().toLowerCase();

    const allowedTiers = [];
    if (Array.isArray(payload.tiers)) {
      allowedTiers.push(...payload.tiers.map((t) => String(t).trim().toLowerCase()));
    } else if (payload.tier) {
      allowedTiers.push(String(payload.tier).trim().toLowerCase());
    }

    if (allowedTiers.length === 0 || !allowedTiers.includes(normalizedUserTier)) {
      return false;
    }

    return matchesScopeFilters(payload, context);
  },

  apply(currentPrice, rule) {
    return applyRuleDiscount(currentPrice, rule);
  },
};

module.exports = userTierStrategy;
