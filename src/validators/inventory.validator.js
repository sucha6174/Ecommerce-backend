const { z } = require('zod');

const variantIdParamSchema = z.object({
  params: z.object({
    variantId: z.coerce.number().int().positive(),
  }),
});

const updateInventorySchema = z.object({
  params: z.object({
    variantId: z.coerce.number().int().positive(),
  }),
  body: z.object({
    stock_quantity: z.coerce.number().int().min(0).max(10000000),
  }),
});

module.exports = {
  variantIdParamSchema,
  updateInventorySchema,
};
