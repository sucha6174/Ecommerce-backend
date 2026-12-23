const {
  toDecimal,
  roundMoney,
  subtractMoney,
  applyPercentageDiscount,
  clampNonNegative,
} = require('../../../utils/money');

function matchesScopeFilters(conditionPayload, context) {
  const payload = conditionPayload || {};

  if (Array.isArray(payload.product_ids) && payload.product_ids.length > 0) {
    if (!payload.product_ids.includes(context.productId)) return false;
  }

  if (Array.isArray(payload.variant_ids) && payload.variant_ids.length > 0) {
    if (!payload.variant_ids.includes(context.variantId)) return false;
  }

  if (Array.isArray(payload.category_ids) && payload.category_ids.length > 0) {
    const ancestorSet = new Set(context.categoryAncestorIds || [context.categoryId]);
    const matched = payload.category_ids.some((catId) => ancestorSet.has(catId));
    if (!matched) return false;
  }

  if (payload.min_quantity !== undefined && payload.min_quantity !== null) {
    if (context.quantity < Number(payload.min_quantity)) return false;
  }

  if (payload.max_quantity !== undefined && payload.max_quantity !== null) {
    if (context.quantity > Number(payload.max_quantity)) return false;
  }

  return true;
}

function applyRuleDiscount(currentPrice, rule) {
  const priceBefore = roundMoney(currentPrice);
  const value = toDecimal(rule.discount_value);
  let priceAfter = priceBefore;

  switch (rule.discount_type) {
    case 'PERCENTAGE':
      priceAfter = applyPercentageDiscount(priceBefore, value);
      break;
    case 'FIXED_AMOUNT':
      priceAfter = clampNonNegative(subtractMoney(priceBefore, value));
      break;
    case 'FIXED_PRICE':
      // Only override if fixed price is lower than or equal to current price (never increase unexpectedly)
      priceAfter = value.lessThan(priceBefore) ? clampNonNegative(value) : priceBefore;
      break;
    default:
      throw new Error(`Unsupported discount_type: ${rule.discount_type}`);
  }

  return {
    priceBefore,
    priceAfter,
    discountAmount: clampNonNegative(subtractMoney(priceBefore, priceAfter)),
  };
}

module.exports = {
  matchesScopeFilters,
  applyRuleDiscount,
};
