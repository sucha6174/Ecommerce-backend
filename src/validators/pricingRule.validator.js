const { z } = require('zod');

const ruleTypeEnum = z.enum(['SEASONAL', 'CATEGORY', 'BULK', 'USER_TIER', 'PROMO_CODE']);
const discountTypeEnum = z.enum(['PERCENTAGE', 'FIXED_AMOUNT', 'FIXED_PRICE']);
const stackingEnum = z.enum(['STACKABLE', 'EXCLUSIVE']);

const createPricingRuleSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(160),
    description: z.string().max(1000).optional().nullable(),
    rule_type: ruleTypeEnum,
    discount_type: discountTypeEnum,
    discount_value: z.coerce.number().finite().min(0).max(99999999.99),
    priority: z.coerce.number().int().min(0).max(10000).optional().default(100),
    stacking_behavior: stackingEnum.optional().default('STACKABLE'),
    condition_payload: z.record(z.any()).optional().default({}),
    starts_at: z.string().datetime().optional().nullable(),
    ends_at: z.string().datetime().optional().nullable(),
    is_active: z.boolean().optional().default(true),
  }),
});

const updatePricingRuleSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
  body: z
    .object({
      name: z.string().trim().min(1).max(160).optional(),
      description: z.string().max(1000).optional().nullable(),
      rule_type: ruleTypeEnum.optional(),
      discount_type: discountTypeEnum.optional(),
      discount_value: z.coerce.number().finite().min(0).max(99999999.99).optional(),
      priority: z.coerce.number().int().min(0).max(10000).optional(),
      stacking_behavior: stackingEnum.optional(),
      condition_payload: z.record(z.any()).optional(),
      starts_at: z.string().datetime().optional().nullable(),
      ends_at: z.string().datetime().optional().nullable(),
      is_active: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

const ruleIdParamSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

module.exports = {
  createPricingRuleSchema,
  updatePricingRuleSchema,
  ruleIdParamSchema,
};
