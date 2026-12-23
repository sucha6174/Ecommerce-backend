const inventoryService = require('../services/inventory.service');
const asyncHandler = require('../utils/asyncHandler');

const getInventory = asyncHandler(async (req, res) => {
  const inventory = await inventoryService.getInventory(req.params.variantId);
  res.json({ data: inventory });
});

const updateStock = asyncHandler(async (req, res) => {
  const inventory = await inventoryService.updateStock(
    req.params.variantId,
    req.body.stock_quantity
  );
  res.json({ data: inventory });
});

module.exports = {
  getInventory,
  updateStock,
};
