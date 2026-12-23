const { z } = require('zod');

const moneyField = z.coerce
  .number()
  .finite()
  .min(0)
  .max(99999999.99)
  .refine((val) => Number(val.toFixed(2)) === val || Math.abs(val * 100 - Math.round(val * 100)) < 1e-6, {
    message: 'Price can have at most 2 decimal places',
  });

const listProductsSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().optional().default(1),
    limit: z.coerce.number().int().positive().max(100).optional().default(20),
    status: z.enum(['active', 'draft', 'archived']).optional(),
    category_id: z.coerce.number().int().positive().optional(),
    search: z.string().trim().max(120).optional(),
  }),
});

const productIdParamSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

const createProductSchema = z.object({
  body: z.object({
    category_id: z.coerce.number().int().positive(),
    name: z.string().trim().min(1).max(200),
    slug: z
      .string()
      .trim()
      .min(1)
      .max(220)
      .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens')
      .optional(),
    description: z.string().max(4000).optional().default(''),
    base_price: moneyField,
    status: z.enum(['active', 'draft', 'archived']).optional().default('active'),
  }),
});

const updateProductSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
  body: z
    .object({
      category_id: z.coerce.number().int().positive().optional(),
      name: z.string().trim().min(1).max(200).optional(),
      slug: z
        .string()
        .trim()
        .min(1)
        .max(220)
        .regex(/^[a-z0-9-]+$/)
        .optional(),
      description: z.string().max(4000).optional(),
      base_price: moneyField.optional(),
      status: z.enum(['active', 'draft', 'archived']).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

const productPriceQuerySchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
  query: z.object({
    variant_id: z.coerce.number().int().positive().optional(),
    quantity: z.coerce.number().int().positive().max(10000).optional().default(1),
    user_tier: z.string().trim().min(1).max(30).optional(),
    promo_code: z.string().trim().min(1).max(50).optional(),
  }),
});

module.exports = {
  listProductsSchema,
  productIdParamSchema,
  createProductSchema,
  updateProductSchema,
  productPriceQuerySchema,
};
