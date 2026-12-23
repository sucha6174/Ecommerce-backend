const express = require('express');
const cartController = require('../controllers/cart.controller');
const validate = require('../middleware/validate');
const {
  addCartItemSchema,
  updateCartItemSchema,
  cartItemIdParamSchema,
  checkoutSchema,
} = require('../validators/cart.validator');

const router = express.Router();

router.get('/', cartController.getCart);
router.post('/items', validate(addCartItemSchema), cartController.addItem);
router.put('/items/:id', validate(updateCartItemSchema), cartController.updateItem);
router.patch('/items/:id', validate(updateCartItemSchema), cartController.updateItem);
router.delete('/items/:id', validate(cartItemIdParamSchema), cartController.removeItem);
router.post('/checkout', validate(checkoutSchema), cartController.checkout);
router.get('/orders', cartController.listOrders);

module.exports = router;
