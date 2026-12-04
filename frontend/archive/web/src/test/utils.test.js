import { equalSplit, isValidAmount, money, initials } from '../utils.js';

test('equalSplit distributes leftover cents and sums exactly', () => {
  const s = equalSplit('10.00', [3, 1, 2]);
  expect(s.map((x) => x.id)).toEqual([1, 2, 3]);
  expect(s.map((x) => x.share)).toEqual([3.34, 3.33, 3.33]);
  expect(Math.round(s.reduce((a, b) => a + b.share, 0) * 100)).toBe(1000);
});
test('isValidAmount', () => {
  expect(['1', '12.5', '0.01'].every(isValidAmount)).toBe(true);
  expect(['0', '-1', '1.234', 'abc', ''].some(isValidAmount)).toBe(false);
});
test('formatters', () => { expect(money(1234.5)).toBe('$1,234.50'); expect(initials('Alex Carter')).toBe('AC'); });
