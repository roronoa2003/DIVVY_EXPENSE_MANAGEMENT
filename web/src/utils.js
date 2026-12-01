const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const money = (v) => usd.format(Number(v || 0));
export const initials = (name = '') => name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export const shortDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const CATEGORIES = ['Groceries', 'Dining', 'Utilities', 'Travel', 'Supplies', 'Other'];
export const GROUP_TYPES = ['friends', 'roommates', 'family', 'travel', 'project'];
export const isValidAmount = (v) => /^\d{1,8}(\.\d{1,2})?$/.test(String(v).trim()) && Number(v) > 0;
// Equal split in whole cents; leftover cents go to the first people, mirroring the API.
export function equalSplit(amount, ids) {
  const cents = Math.round(Number(amount) * 100);
  if (!ids.length || !Number.isFinite(cents)) return [];
  const base = Math.floor(cents / ids.length);
  const extra = cents % ids.length;
  return [...ids].sort((a, b) => a - b).map((id, i) => ({ id, share: (base + (i < extra ? 1 : 0)) / 100 }));
}
