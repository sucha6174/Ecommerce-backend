const { z } = require('zod');

const createCategorySchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(120),
    slug: z
      .string()
      .trim()
      .min(1)
      .max(140)
      .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens')
      .optional(),
    description: z.string().max(1000).optional().nullable(),
    parent_id: z.coerce.number().int().positive().optional().nullable(),
  }),
});

const updateCategorySchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
  body: z
    .object({
      name: z.string().trim().min(1).max(120).optional(),
      slug: z
        .string()
        .trim()
        .min(1)
        .max(140)
        .regex(/^[a-z0-9-]+$/)
        .optional(),
      description: z.string().max(1000).optional().nullable(),
      parent_id: z.coerce.number().int().positive().optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

const categoryIdParamSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

const listCategoriesSchema = z.object({
  query: z.object({
    format: z.enum(['nested', 'flat']).optional().default('nested'),
  }),
});

module.exports = {
  createCategorySchema,
  updateCategorySchema,
  categoryIdParamSchema,
  listCategoriesSchema,
};
