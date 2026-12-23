const { buildCategoryTree } = require('../../src/services/category.service');
const { createProductSchema } = require('../../src/validators/product.validator');
const { createPricingRuleSchema } = require('../../src/validators/pricingRule.validator');

describe('category tree builder & request validators', () => {
  test('builds nested hierarchical category tree from flat adjacency list', () => {
    const tree = buildCategoryTree([
      { id: 1, name: 'Electronics', parent_id: null },
      { id: 2, name: 'Audio', parent_id: 1 },
      { id: 3, name: 'Headphones', parent_id: 2 },
      { id: 4, name: 'Apparel', parent_id: null },
    ]);

    expect(tree).toHaveLength(2);
    expect(tree[0].name).toBe('Electronics');
    expect(tree[0].children[0].name).toBe('Audio');
    expect(tree[0].children[0].children[0].name).toBe('Headphones');
    expect(tree[1].children).toHaveLength(0);
  });

  test('rejects invalid product base_price with more than 2 decimal places or negative', () => {
    const neg = createProductSchema.safeParse({
      body: { category_id: 1, name: 'Bad', base_price: -5 },
    });
    expect(neg.success).toBe(false);

    const tooPrecise = createProductSchema.safeParse({
      body: { category_id: 1, name: 'Bad', base_price: 10.999 },
    });
    expect(tooPrecise.success).toBe(false);

    const valid = createProductSchema.safeParse({
      body: { category_id: 1, name: 'Good Item', base_price: 49.99 },
    });
    expect(valid.success).toBe(true);
  });

  test('validates pricing rule enums strictly', () => {
    const invalid = createPricingRuleSchema.safeParse({
      body: {
        name: 'Bad Rule',
        rule_type: 'UNKNOWN_TYPE',
        discount_type: 'PERCENTAGE',
        discount_value: 10,
      },
    });
    expect(invalid.success).toBe(false);
  });
});
