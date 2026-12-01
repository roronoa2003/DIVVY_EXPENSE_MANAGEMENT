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

/** The 20 expense categories (mirrors receipts.CATEGORIES on the API, served at /api/divvy/meta). */
export const CATEGORIES = [
  'Groceries', 'Dining', 'Utilities', 'Travel', 'Supplies', 'Other',
  'Coffee & Cafes', 'Alcohol & Bars', 'Rent & Housing', 'Internet & Phone',
  'Transportation', 'Entertainment', 'Shopping', 'Healthcare', 'Fitness',
  'Personal Care', 'Education', 'Subscriptions', 'Gifts & Donations', 'Pets',
] as const;

type LabelColor = 'success' | 'warning' | 'info' | 'secondary' | 'primary' | 'error' | 'default';
const CATEGORY_COLORS: Record<string, LabelColor> = {
  Groceries: 'success', Dining: 'warning', Utilities: 'info', Travel: 'secondary', Supplies: 'primary', Other: 'default',
  'Coffee & Cafes': 'warning', 'Alcohol & Bars': 'error', 'Rent & Housing': 'info', 'Internet & Phone': 'info',
  Transportation: 'secondary', Entertainment: 'error', Shopping: 'primary', Healthcare: 'success', Fitness: 'success',
  'Personal Care': 'secondary', Education: 'primary', Subscriptions: 'info', 'Gifts & Donations': 'error', Pets: 'warning',
};
export const categoryColor = (c?: string | null): LabelColor => CATEGORY_COLORS[c ?? ''] ?? 'default';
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
    keys,
    categories: keys.map((k) =>
      new Date(`${k}-01T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
    ),
    total: keys.map((k) => Math.round(map.get(k)!.total * 100) / 100),
    share: keys.map((k) => Math.round(map.get(k)!.share * 100) / 100),
    count: keys.map((k) => map.get(k)!.count),
  };
}

export const isEmail = (v: string) => /^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/.test(v.trim()) && v.trim().length <= 255;

export const monthTitle = (key: string) =>
  new Date(`${key}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

type Row = { category: string; date: string };
/** Transactions behind a pie slice (same category label the chart uses, so totals always match). */
export const forCategory = <T extends Row>(rows: T[], category: string) => rows.filter((e) => (e.category || 'Other') === category);
/** Transactions behind a monthly bar (YYYY-MM). */
export const forMonth = <T extends Row>(rows: T[], key: string) => rows.filter((e) => e.date.slice(0, 7) === key);

/**
 * Category colours for charts. Deliberately NOT tied to the theme preset: categories must stay distinguishable
 * under every preset, so hue and lightness alternate between neighbours (blue, orange, green, red, violet, cyan, yellow, pink).
 * Verified in tests: every pair differs by a CIELAB distance of 30+ (2.3 is barely noticeable).
 */
export const CATEGORY_PALETTE = ['#1D4ED8', '#F97316', '#16A34A', '#DC2626', '#A855F7', '#06B6D4', '#EAB308', '#EC4899'] as const;
export const categoryColorAt = (index: number) => CATEGORY_PALETTE[index % CATEGORY_PALETTE.length];
