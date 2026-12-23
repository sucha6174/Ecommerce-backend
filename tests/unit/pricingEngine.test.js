const { evaluatePricingPipeline } = require('../../src/services/pricing/pricingEngine.service');

describe('dynamic pricing engine pipeline', () => {
  const baseContext = {
    productId: 1,
    variantId: 10,
    sku: 'ASP-SLV-ANC',
    categoryId: 2,
    categoryAncestorIds: [2, 1],
    quantity: 1,
    userTier: null,
    promoCode: null,
    asOf: new Date('2026-06-15T12:00:00Z'),
  };

  const sampleRules = [
    {
      id: 1,
      name: 'Summer Electronics 10%',
      rule_type: 'SEASONAL',
      discount_type: 'PERCENTAGE',
      discount_value: '10.00',
      priority: 10,
      stacking_behavior: 'STACKABLE',
      condition_payload: { category_ids: [1] }, // ancestor category
      starts_at: '2026-06-01T00:00:00Z',
      ends_at: '2026-06-30T23:59:59Z',
      is_active: true,
    },
    {
      id: 2,
      name: 'Expired Holiday Sale',
      rule_type: 'SEASONAL',
      discount_type: 'PERCENTAGE',
      discount_value: '50.00',
      priority: 5,
      stacking_behavior: 'STACKABLE',
      condition_payload: {},
      starts_at: '2025-12-01T00:00:00Z',
      ends_at: '2025-12-31T23:59:59Z',
      is_active: true,
    },
    {
      id: 3,
      name: 'Audio Flat $10 Off',
      rule_type: 'CATEGORY',
      discount_type: 'FIXED_AMOUNT',
      discount_value: '10.00',
      priority: 20,
      stacking_behavior: 'STACKABLE',
      condition_payload: { category_ids: [2] },
      is_active: true,
    },
    {
      id: 4,
      name: 'Bulk 5+ 10% Off',
      rule_type: 'BULK',
      discount_type: 'PERCENTAGE',
      discount_value: '10.00',
      priority: 30,
      stacking_behavior: 'STACKABLE',
      condition_payload: { min_quantity: 5 },
      is_active: true,
    },
    {
      id: 5,
      name: 'Gold VIP 15%',
      rule_type: 'USER_TIER',
      discount_type: 'PERCENTAGE',
      discount_value: '15.00',
      priority: 40,
      stacking_behavior: 'STACKABLE',
      condition_payload: { tiers: ['gold'] },
      is_active: true,
    },
    {
      id: 6,
      name: 'Promo SAVE10',
      rule_type: 'PROMO_CODE',
      discount_type: 'PERCENTAGE',
      discount_value: '10.00',
      priority: 50,
      stacking_behavior: 'STACKABLE',
      condition_payload: { code: 'SAVE10' },
      is_active: true,
    },
    {
      id: 7,
      name: 'Exclusive Fixed Price $100',
      rule_type: 'PROMO_CODE',
      discount_type: 'FIXED_PRICE',
      discount_value: '100.00',
      priority: 1,
      stacking_behavior: 'EXCLUSIVE',
      condition_payload: { code: 'FLASH100' },
      is_active: true,
    },
  ];

  test('chains rules strictly by priority ASC and matches ancestor categories', () => {
    const result = evaluatePricingPipeline({
      basePrice: '199.99',
      priceAdjustment: '30.00',
      rules: sampleRules,
      context: {
        ...baseContext,
        quantity: 6,
        userTier: 'gold',
        promoCode: 'save10',
      },
    });

    // Step 0: 199.99 + 30.00 = 229.99
    // Step 1 (Seasonal 10%): 229.99 * 0.90 = 206.99
    // Step 2 (Category -$10): 206.99 - 10.00 = 196.99
    // Step 3 (Bulk 10%): 196.99 * 0.90 = 177.29
    // Step 4 (Gold 15%): 177.29 * 0.85 = 150.70
    // Step 5 (Promo SAVE10 10%): 150.70 * 0.90 = 135.63
    expect(result.response.unit_base_price).toBe(229.99);
    expect(result.response.final_price).toBe(135.63);
    expect(result.appliedDiscounts.map((d) => d.rule_type)).toEqual([
      'SEASONAL',
      'CATEGORY',
      'BULK',
      'USER_TIER',
      'PROMO_CODE',
    ]);
    expect(result.response.line_total).toBe(813.78);
  });

  test('respects EXCLUSIVE stacking behavior and stops downstream rules', () => {
    const result = evaluatePricingPipeline({
      basePrice: '200.00',
      priceAdjustment: '0.00',
      rules: sampleRules,
      context: {
        ...baseContext,
        quantity: 10,
        userTier: 'gold',
        promoCode: 'FLASH100',
      },
    });

    expect(result.response.final_price).toBe(100);
    expect(result.appliedDiscounts).toHaveLength(1);
    expect(result.appliedDiscounts[0].rule_name).toBe('Exclusive Fixed Price $100');
  });

  test('never returns negative prices even with excessive fixed discounts', () => {
    const result = evaluatePricingPipeline({
      basePrice: '15.00',
      priceAdjustment: '0.00',
      rules: [
        {
          id: 99,
          name: 'Huge Flat Discount',
          rule_type: 'PROMO_CODE',
          discount_type: 'FIXED_AMOUNT',
          discount_value: '50.00',
          priority: 1,
          stacking_behavior: 'STACKABLE',
          condition_payload: { code: 'FREEBIE' },
          is_active: true,
        },
      ],
      context: {
        ...baseContext,
        promoCode: 'FREEBIE',
      },
    });

    expect(result.response.final_price).toBe(0);
    expect(result.appliedDiscounts[0].discount_amount).toBe(15);
  });

  test('skips inactive, out-of-window, and ineligible rules', () => {
    const result = evaluatePricingPipeline({
      basePrice: '100.00',
      priceAdjustment: '0.00',
      rules: [
        {
          id: 1,
          name: 'Inactive Rule',
          rule_type: 'BULK',
          discount_type: 'PERCENTAGE',
          discount_value: '20.00',
          priority: 1,
          condition_payload: { min_quantity: 1 },
          is_active: false,
        },
        sampleRules[1], // expired seasonal rule
        sampleRules[3], // bulk 5+ (ineligible for qty 2)
      ],
      context: {
        ...baseContext,
        quantity: 2,
      },
    });

    expect(result.response.final_price).toBe(100);
    expect(result.appliedDiscounts).toHaveLength(0);
  });

  test('ignores category rules when category is not in ancestor chain', () => {
    const result = evaluatePricingPipeline({
      basePrice: '50.00',
      priceAdjustment: '5.00',
      rules: sampleRules,
      context: {
        ...baseContext,
        categoryId: 99,
        categoryAncestorIds: [99],
        quantity: 1,
      },
    });

    expect(result.response.final_price).toBe(55);
    expect(result.appliedDiscounts).toHaveLength(0);
  });
});
