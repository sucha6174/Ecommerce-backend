const seasonalStrategy = require('./seasonal.strategy');
const categoryStrategy = require('./category.strategy');
const bulkStrategy = require('./bulk.strategy');
const userTierStrategy = require('./userTier.strategy');
const promoCodeStrategy = require('./promoCode.strategy');

const strategyRegistry = new Map([
  [seasonalStrategy.ruleType, seasonalStrategy],
  [categoryStrategy.ruleType, categoryStrategy],
  [bulkStrategy.ruleType, bulkStrategy],
  [userTierStrategy.ruleType, userTierStrategy],
  [promoCodeStrategy.ruleType, promoCodeStrategy],
]);

function getStrategy(ruleType) {
  return strategyRegistry.get(ruleType) || null;
}

module.exports = {
  strategyRegistry,
  getStrategy,
};
