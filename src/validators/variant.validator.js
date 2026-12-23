const { z } = require('zod');

const signedMoneyField = z.coerce
  .number()
  .finite()
  .min(-99999999.99)
  .max(99999999.99)
  .refine((val) => Math.abs(val * 100 - Math.round(val * 100)) < 1e-6, {
    message: 'Price adjustment can have at most 2 decimal places',
  });

const createVariantSchema = z.object({
  params: z.object({
    productId: z.coerce.number().int().positive(),
  }),
  body: z.object({
    sku: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/, 'SKU may only contain letters, numbers, hyphens, and underscores'),
    name_modifier: z.string().trim().min(1).max(120),
    attributes: z.record(z.any()).optional().default({}),
    price_adjustment: signedMoneyField.optional().default(0),
    stock_quantity: z.coerce.number().int().min(0).max(1000000).optional().default(0),
    is_active: z.boolean().optional().default(true),
  }),
});

const updateVariantSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
  body: z
    .object({
      sku: z
        .string()
        .trim()
        .min(2)
        .max(64)
        .regex(/^[A-Za-z0-9_-]+$/)
        .optional(),
      name_modifier: z.string().trim().min(1).max(120).optional(),
      attributes: z.record(z.any()).optional(),
      price_adjustment: signedMoneyField.optional(),
      is_active: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

const variantIdParamSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

const productIdParamForVariantsSchema = z.object({
  params: z.object({
    productId: z.coerce.number().int().positive(),
  }),
});

const variantPriceQuerySchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
  query: z.object({
    quantity: z.coerce.number().int().positive().max(10000).optional().default(1),
    user_tier: z.string().trim().min(1).max(30).optional(),
    promo_code: z.string().trim().min(1).max(50).optional(),
  }),
});

module.exports = {
  createVariantSchema,
  updateVariantSchema,
  variantIdParamSchema,
  productIdParamForVariantsSchema,
  variantPriceQuerySchema,
};
