const Decimal = require('decimal.js');

// Configure strict financial precision with standard banker/commercial rounding
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

function toDecimal(value) {
  if (value instanceof Decimal) return value;
  if (value === null || value === undefined || value === '') {
    throw new Error(`Invalid monetary value: ${value}`);
  }
  const d = new Decimal(value);
  if (!d.isFinite()) {
    throw new Error(`Non-finite monetary value: ${value}`);
  }
  return d;
}

function roundMoney(value) {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

function formatMoney(value) {
  return roundMoney(value).toFixed(2);
}

function toMoneyNumber(value) {
  // Always round via Decimal.js to exact 2 decimal places before serialization
  return Number(formatMoney(value));
}

function addMoney(a, b) {
  return roundMoney(toDecimal(a).plus(toDecimal(b)));
}

function subtractMoney(a, b) {
  return roundMoney(toDecimal(a).minus(toDecimal(b)));
}

function multiplyMoney(unitAmount, quantity) {
  return roundMoney(toDecimal(unitAmount).times(toDecimal(quantity)));
}

function applyPercentageDiscount(amount, percent) {
  const base = toDecimal(amount);
  const rate = toDecimal(percent).dividedBy(100);
  const discounted = base.times(new Decimal(1).minus(rate));
  return Decimal.max(discounted, new Decimal(0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

function clampNonNegative(value) {
  return Decimal.max(toDecimal(value), new Decimal(0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

module.exports = {
  Decimal,
  toDecimal,
  roundMoney,
  formatMoney,
  toMoneyNumber,
  addMoney,
  subtractMoney,
  multiplyMoney,
  applyPercentageDiscount,
  clampNonNegative,
};
