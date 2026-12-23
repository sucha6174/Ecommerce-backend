const { z } = require('zod');

const addCartItemSchema = z.object({
  body: z.object({
    user_id: z.string().trim().min(1).max(100).optional(),
    variant_id: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().positive().max(10000),
    user_tier: z.string().trim().min(1).max(30).optional(),
    promo_code: z.string().trim().min(1).max(50).optional(),
  }),
});

const updateCartItemSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
  body: z.object({
    user_id: z.string().trim().min(1).max(100).optional(),
    quantity: z.coerce.number().int().positive().max(10000),
    user_tier: z.string().trim().min(1).max(30).optional(),
    promo_code: z.string().trim().min(1).max(50).optional(),
  }),
});

const cartItemIdParamSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

const checkoutSchema = z.object({
  body: z
    .object({
      user_id: z.string().trim().min(1).max(100).optional(),
    })
    .optional()
    .default({}),
});

module.exports = {
  addCartItemSchema,
  updateCartItemSchema,
  cartItemIdParamSchema,
  checkoutSchema,
};
