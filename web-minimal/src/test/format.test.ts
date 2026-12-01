import { it, expect } from 'vitest';

import { money, initials, equalSplit, monthlySeries, isValidAmount, spendByCategory } from 'src/divvy/format';

it('equalSplit distributes leftover cents and sums exactly', () => {
  const s = equalSplit('10.00', [3, 1, 2]);
  expect(s.map((x) => x.id)).toEqual([1, 2, 3]);
  expect(s.map((x) => x.share)).toEqual([3.34, 3.33, 3.33]);
  expect(Math.round(s.reduce((a, b) => a + b.share, 0) * 100)).toBe(1000);
});

it('isValidAmount accepts only positive amounts with <= 2 decimals', () => {
  expect(['1', '12.5', '0.01'].every(isValidAmount)).toBe(true);
  expect(['0', '-1', '1.234', 'abc', ''].some(isValidAmount)).toBe(false);
});

it('formats money and initials', () => {
  expect(money('1234.5')).toBe('$1,234.50');
  expect(initials('Alex Carter')).toBe('AC');
});

it('aggregates spend by category and by month', () => {
  const rows = [
    { date: '2026-09-02', amount: '10.00', your_share: '5.00', category: 'Dining' },
    { date: '2026-10-03', amount: '30.00', your_share: '15.00', category: 'Dining' },
    { date: '2026-10-04', amount: '20.00', your_share: '10.00', category: 'Travel' },
  ];
  expect(spendByCategory(rows)).toEqual([
    { label: 'Dining', value: 40 },
    { label: 'Travel', value: 20 },
  ]);
  const m = monthlySeries(rows);
  expect(m.total).toEqual([10, 50]);
  expect(m.share).toEqual([5, 25]);
  expect(m.count).toEqual([1, 2]);
});
