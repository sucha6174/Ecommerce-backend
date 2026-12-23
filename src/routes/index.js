const express = require('express');
const healthRoutes = require('./health.routes');
const categoryRoutes = require('./category.routes');
const productRoutes = require('./product.routes');
const variantRoutes = require('./variant.routes');
const inventoryRoutes = require('./inventory.routes');
const pricingRuleRoutes = require('./pricingRule.routes');
const cartRoutes = require('./cart.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/categories', categoryRoutes);
router.use('/products', productRoutes);
router.use('/variants', variantRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/pricing-rules', pricingRuleRoutes);
router.use('/cart', cartRoutes);

module.exports = router;
