const {
  roundMoney,
  formatMoney,
  addMoney,
  subtractMoney,
  multiplyMoney,
  applyPercentageDiscount,
  clampNonNegative,
} = require('../../src/utils/money');

describe('money utility (strict Decimal.js precision)', () => {
  test('eliminates classic IEEE 754 floating-point drift (0.1 + 0.2 === 0.30)', () => {
    expect(formatMoney(addMoney('0.1', '0.2'))).toBe('0.30');
    expect(formatMoney(addMoney('19.99', '0.01'))).toBe('20.00');
  });

  test('performs exact subtraction and multiplication', () => {
    expect(formatMoney(subtractMoney('100.00', '33.33'))).toBe('66.67');
    expect(formatMoney(multiplyMoney('19.99', 3))).toBe('59.97');
  });

  test('applies percentage discount with HALF_UP rounding', () => {
    expect(formatMoney(applyPercentageDiscount('99.99', '15'))).toBe('84.99');
    expect(formatMoney(applyPercentageDiscount('10.00', '100'))).toBe('0.00');
    expect(formatMoney(applyPercentageDiscount('10.00', '150'))).toBe('0.00');
  });

  test('clamps negative totals to 0.00 and rejects invalid input', () => {
    expect(formatMoney(clampNonNegative('-12.50'))).toBe('0.00');
    expect(formatMoney(roundMoney('1.005'))).toBe('1.01');
    expect(() => formatMoney('')).toThrow();
  });
});
