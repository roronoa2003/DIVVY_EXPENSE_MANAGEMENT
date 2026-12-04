import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { AppProvider } from '../AppContext.jsx';
import App from '../App.jsx';

const members = [{ id: 1, name: 'Ann Lee', role: 'admin' }, { id: 2, name: 'Bo Chan', role: 'member' }];
const detail = () => ({
  members,
  expenses: [
    { id: 11, description: 'Pizza night', amount: '30.00', category: 'Dining', date: '2026-10-01', payer: 'Ann Lee', payer_id: 1, participants: 2, your_share: '15.00' },
    { id: 12, description: 'Electric bill', amount: '80.00', category: 'Utilities', date: '2026-10-05', payer: 'Bo Chan', payer_id: 2, participants: 2, your_share: '40.00' },
  ],
  summary: { total: '110.00', count: 2, your_share: '55.00' },
  balances: [{ id: 1, name: 'Ann Lee', balance: '-25.00' }, { id: 2, name: 'Bo Chan', balance: '25.00' }],
  budgets: [{ category: 'Dining', limit: '100.00', spent: '30.00', start: '2026-10-01', end: '2026-10-31' }],
  payments: [],
});
let calls;
beforeEach(() => {
  calls = [];
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url, opts = {}) => {
    calls.push({ url, opts });
    const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
    if (url === '/api/users') return ok({ users: [{ id: 1, name: 'Ann Lee', group_count: 1, expense_count: 1 }, { id: 2, name: 'Bo Chan', group_count: 1, expense_count: 1 }], default_month: '2026-10' });
    if (url.startsWith('/api/groups?')) return ok({ groups: [{ id: 5, name: 'Flat 4B', type: 'roommates', members: 2 }] });
    if (url.startsWith('/api/groups/5/expenses')) return ok({ id: 99 }, 201);
    if (url === '/api/groups/5/expenses' || url === '/api/groups/5/payments') return ok({ id: 99 }, 201);
    if (url.startsWith('/api/groups/5')) return ok(detail());
    return ok({ error: 'nope' }, 404);
  }));
});
const setup = () => render(<AppProvider><App /></AppProvider>);

test('loads user, groups and dashboard data', async () => {
  setup();
  expect(await screen.findByRole('heading', { name: 'Flat 4B' })).toBeTruthy();
  expect(await screen.findByText('Pizza night')).toBeTruthy();
  expect(screen.getByTestId('stat-Group spend').textContent).toBe('$110.00');
  expect(screen.getByTestId('stat-Your share').textContent).toBe('$55.00');
  expect(screen.getByTestId('stat-You owe').textContent).toBe('$25.00');
});

test('search filters the expenses table', async () => {
  setup();
  await screen.findByText('Pizza night');
  await userEvent.type(screen.getByLabelText('Search expenses'), 'electric');
  expect(screen.queryByText('Pizza night')).toBeNull();
  expect(screen.getByText('Electric bill')).toBeTruthy();
  await userEvent.clear(screen.getByLabelText('Search expenses'));
  await userEvent.type(screen.getByLabelText('Search expenses'), 'zzz');
  expect(screen.getByText('No expenses match your filters.')).toBeTruthy();
});

test('tabs show balances and budgets', async () => {
  setup();
  await screen.findByText('Pizza night');
  await userEvent.click(screen.getByRole('tab', { name: 'Balances' }));
  expect(await screen.findByText('Net balances')).toBeTruthy();
  await userEvent.click(screen.getByRole('tab', { name: 'Budgets' }));
  expect(await screen.findByText('On track')).toBeTruthy();
});

test('add expense validates, then posts equal split', async () => {
  setup();
  await screen.findByText('Pizza night');
  await userEvent.click(screen.getByRole('button', { name: /add expense/i }));
  const dlg = await screen.findByRole('dialog');
  await userEvent.click(within(dlg).getByRole('button', { name: 'Save expense' }));
  expect(within(dlg).getByText('Enter a description')).toBeTruthy();
  expect(calls.some((c) => c.opts.method === 'POST')).toBe(false);
  await userEvent.type(within(dlg).getByLabelText(/description/i), 'Taxi');
  await userEvent.type(within(dlg).getByLabelText(/amount/i), '10.01');
  await userEvent.click(within(dlg).getByRole('button', { name: 'Save expense' }));
  await waitFor(() => expect(calls.some((c) => c.opts.method === 'POST')).toBe(true));
  const post = calls.find((c) => c.opts.method === 'POST');
  expect(post.url).toBe('/api/groups/5/expenses');
  const body = JSON.parse(post.opts.body);
  expect(body).toMatchObject({ user_id: 1, description: 'Taxi', amount: '10.01', participants: [1, 2] });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('pay back enforces the maximum and posts', async () => {
  setup();
  await screen.findByText('Pizza night');
  await userEvent.click(screen.getByRole('button', { name: /pay back/i }));
  const dlg = await screen.findByRole('dialog');
  const submit = within(dlg).getByRole('button', { name: 'Record repayment' });
  await userEvent.type(within(dlg).getByLabelText(/amount/i), '30');
  expect(submit.disabled).toBe(true);
  await userEvent.click(within(dlg).getByRole('button', { name: 'Max' }));
  expect(submit.disabled).toBe(false);
  await userEvent.click(submit);
  await waitFor(() => expect(calls.some((c) => c.url === '/api/groups/5/payments')).toBe(true));
  expect(JSON.parse(calls.find((c) => c.url.endsWith('/payments')).opts.body)).toMatchObject({ payee_id: 2, amount: '25.00' });
});

test('API errors are shown to the user', async () => {
  fetch.mockImplementation(async () => ({ ok: false, status: 503, json: async () => ({ error: 'Cannot reach the local database.' }) }));
  setup();
  expect(await screen.findByText('Cannot reach the local database.')).toBeTruthy();
});
