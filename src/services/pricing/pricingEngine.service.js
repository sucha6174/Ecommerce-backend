const variantRepository = require('../../repositories/variant.repository');
const categoryRepository = require('../../repositories/category.repository');
const pricingRuleRepository = require('../../repositories/pricingRule.repository');
const { getStrategy } = require('./strategies');
const AppError = require('../../utils/AppError');
const {
  addMoney,
  subtractMoney,
  multiplyMoney,
  roundMoney,
  clampNonNegative,
  toMoneyNumber,
  formatMoney,
} = require('../../utils/money');

/**
 * Pure deterministic pricing pipeline.
 * Separated from DB fetching so unit tests can thoroughly verify rule chaining,
 * priority ordering, stacking/exclusive behavior, and Decimal.js precision.
 */
function evaluatePricingPipeline({
  basePrice,
  priceAdjustment = '0.00',
  rules = [],
  context,
}) {
  const unitBasePrice = clampNonNegative(addMoney(basePrice, priceAdjustment));
  let currentPrice = unitBasePrice;
  const appliedDiscounts = [];
  let exclusiveApplied = false;

  // Enforce deterministic ordering: priority ASC, then rule id ASC
  const sortedRules = [...rules].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return (a.id || 0) - (b.id || 0);
  });

  for (const rule of sortedRules) {
    if (exclusiveApplied) break;
    if (rule.is_active === false) continue;

    const strategy = getStrategy(rule.rule_type);
    if (!strategy) continue;

    const evalContext = {
      ...context,
      currentUnitPrice: currentPrice,
    };

    if (!strategy.isEligible(rule, evalContext)) continue;

    const { priceBefore, priceAfter, discountAmount } = strategy.apply(currentPrice, rule);
    if (discountAmount.lessThanOrEqualTo(0)) continue;

    currentPrice = priceAfter;

    appliedDiscounts.push({
      rule_id: rule.id,
      rule_name: rule.name,
      rule_type: rule.rule_type,
      discount_type: rule.discount_type,
      discount_value: toMoneyNumber(rule.discount_value),
      priority: rule.priority,
      stacking_behavior: rule.stacking_behavior || 'STACKABLE',
      price_before: toMoneyNumber(priceBefore),
      discount_amount: toMoneyNumber(discountAmount),
      price_after: toMoneyNumber(priceAfter),
    });

    if (rule.stacking_behavior === 'EXCLUSIVE') {
      exclusiveApplied = true;
    }
  }

  const finalUnitPrice = roundMoney(currentPrice);
  const unitTotalDiscount = clampNonNegative(subtractMoney(unitBasePrice, finalUnitPrice));
  const quantity = context.quantity;
  const lineBaseTotal = multiplyMoney(unitBasePrice, quantity);
  const lineFinalTotal = multiplyMoney(finalUnitPrice, quantity);
  const lineDiscountTotal = clampNonNegative(subtractMoney(lineBaseTotal, lineFinalTotal));

  return {
    unitBasePrice,
    finalUnitPrice,
    unitTotalDiscount,
    lineBaseTotal,
    lineFinalTotal,
    lineDiscountTotal,
    appliedDiscounts,
    currency: 'USD',
    // Convenience API response shape
    response: {
      product_id: context.productId,
      variant_id: context.variantId,
      sku: context.sku || null,
      quantity,
      user_tier: context.userTier || null,
      promo_code: context.promoCode ? context.promoCode.trim().toUpperCase() : null,
      currency: 'USD',
      base_price: toMoneyNumber(basePrice),
      price_adjustment: toMoneyNumber(priceAdjustment),
      unit_base_price: toMoneyNumber(unitBasePrice),
      final_price: toMoneyNumber(finalUnitPrice),
      final_price_formatted: formatMoney(finalUnitPrice),
      total_discount_per_unit: toMoneyNumber(unitTotalDiscount),
      line_subtotal_before_discount: toMoneyNumber(lineBaseTotal),
      line_discount_total: toMoneyNumber(lineDiscountTotal),
      line_total: toMoneyNumber(lineFinalTotal),
      applied_discounts: appliedDiscounts,
    },
  };
}

/**
 * Loads variant, product, category hierarchy, and active DB pricing rules,
 * then executes the dynamic pricing pipeline.
 */
async function calculatePriceForVariant(
  { variantId, productId = null, quantity = 1, userTier = null, promoCode = null, asOf = new Date() },
  client = null
) {
  const variant = await variantRepository.findByIdWithProductAndInventory(variantId, client);
  if (!variant) {
    throw AppError.notFound(`Variant with id ${variantId} not found`, 'VARIANT_NOT_FOUND');
  }
  if (productId !== null && variant.product_id !== productId) {
    throw AppError.badRequest(
      `Variant ${variantId} does not belong to product ${productId}`,
      null,
      'VARIANT_PRODUCT_MISMATCH'
    );
  }

  const [categoryAncestorIds, activeRules] = await Promise.all([
    categoryRepository.findAncestorIds(variant.category_id, client),
    pricingRuleRepository.findActiveForEvaluation(asOf, client),
  ]);

  const context = {
    productId: variant.product_id,
    variantId: variant.id,
    sku: variant.sku,
    categoryId: variant.category_id,
    categoryAncestorIds,
    quantity,
    userTier: userTier ? String(userTier).trim().toLowerCase() : null,
    promoCode: promoCode ? String(promoCode).trim().toUpperCase() : null,
    asOf,
  };

  return evaluatePricingPipeline({
    basePrice: variant.base_price,
    priceAdjustment: variant.price_adjustment,
    rules: activeRules,
    context,
  });
}

/**
 * Calculates dynamic pricing for a product (selecting explicit variantId or the product's first active variant).
 */
async function calculatePriceForProduct({
  productId,
  variantId = null,
  quantity = 1,
  userTier = null,
  promoCode = null,
}) {
  let targetVariantId = variantId;

  if (!targetVariantId) {
    const variants = await variantRepository.findByProductId(productId);
    const active = variants.find((v) => v.is_active) || variants[0];
    if (!active) {
      throw AppError.notFound(
        `No variants found for product ${productId}`,
        'PRODUCT_VARIANT_NOT_FOUND'
      );
    }
    targetVariantId = active.id;
  }

  const result = await calculatePriceForVariant({
    variantId: targetVariantId,
    productId,
    quantity,
    userTier,
    promoCode,
  });

  return result.response;
}

module.exports = {
  evaluatePricingPipeline,
  calculatePriceForVariant,
  calculatePriceForProduct,
};
