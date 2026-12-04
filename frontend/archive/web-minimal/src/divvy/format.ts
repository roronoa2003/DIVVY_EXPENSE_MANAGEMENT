import { fCurrency } from 'src/utils/format-number';

export const money = (v: unknown) => fCurrency(Number(v || 0), { minimumFractionDigits: 2 });

export const initials = (name = '') =>
  name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

export const shortDate = (d?: string | null) =>
  d
    ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '—';

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const CATEGORIES = ['Groceries', 'Dining', 'Utilities', 'Travel', 'Supplies', 'Other'];
export const GROUP_TYPES = ['friends', 'roommates', 'family', 'travel', 'project'];

export const isValidAmount = (v: string) =>
  /^\d{1,8}(\.\d{1,2})?$/.test(String(v).trim()) && Number(v) > 0;

/** Equal split in whole cents; leftover cents go to the first people, mirroring the API. */
export function equalSplit(amount: string | number, ids: number[]) {
  const cents = Math.round(Number(amount) * 100);
  if (!ids.length || !Number.isFinite(cents)) return [];
  const base = Math.floor(cents / ids.length);
  const extra = cents % ids.length;
  return [...ids]
    .sort((a, b) => a - b)
    .map((id, i) => ({ id, share: (base + (i < extra ? 1 : 0)) / 100 }));
}

/** Spend per category, largest first. */
export function spendByCategory(expenses: { category: string; amount: string | number }[]) {
  const totals = new Map<string, number>();
  expenses.forEach((e) => {
    const k = e.category || 'Other';
    totals.set(k, (totals.get(k) ?? 0) + Number(e.amount));
  });
  return [...totals.entries()].map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 })).sort((a, b) => b.value - a.value);
}

/** Total and your share per calendar month, oldest first (last `n` months that have data). */
export function monthlySeries(
  expenses: { date: string; amount: string | number; your_share: string | number }[],
  n = 8
) {
  const map = new Map<string, { total: number; share: number; count: number }>();
  expenses.forEach((e) => {
    const key = e.date.slice(0, 7);
    const cur = map.get(key) ?? { total: 0, share: 0, count: 0 };
    cur.total += Number(e.amount);
    cur.share += Number(e.your_share);
    cur.count += 1;
    map.set(key, cur);
  });
  const keys = [...map.keys()].sort().slice(-n);
  return {
    categories: keys.map((k) =>
      new Date(`${k}-01T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
    ),
    total: keys.map((k) => Math.round(map.get(k)!.total * 100) / 100),
    share: keys.map((k) => Math.round(map.get(k)!.share * 100) / 100),
    count: keys.map((k) => map.get(k)!.count),
  };
}

export const isEmail = (v: string) => /^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/.test(v.trim()) && v.trim().length <= 255;
