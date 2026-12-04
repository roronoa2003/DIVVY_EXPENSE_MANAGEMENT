import userEvent from '@testing-library/user-event';
import { vi, it, expect, describe, beforeEach } from 'vitest';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router-dom';
import { within, render, screen, waitFor, fireEvent } from '@testing-library/react';

import { routesSection } from 'src/routes/sections';

import App from 'src/app';

// ----------------------------------------------------------------------

const ANN = { id: 1, name: 'Ann Lee', email: 'ann@x.io', sample: false };
const members = [
  { id: 1, name: 'Ann Lee', role: 'admin', invited: false },
  { id: 2, name: 'Bo Chan', role: 'member', invited: false },
  { id: 3, name: 'Cy', role: 'member', invited: true, email: 'cy@x.io' },
];
const detail = () => ({
  members,
  expenses: [
    { id: 11, description: 'Pizza night', amount: '30.00', category: 'Dining', date: '2026-10-01', payer: 'Ann Lee', payer_id: 1, participants: 2, your_share: '15.00' },
    { id: 12, description: 'Electric bill', amount: '80.00', category: 'Utilities', date: '2026-10-05', payer: 'Bo Chan', payer_id: 2, participants: 2, your_share: '40.00' },
  ],
  summary: { total: '110.00', count: 2, your_share: '55.00' },
  balances: [
    { id: 1, name: 'Ann Lee', balance: '-25.00' },
    { id: 2, name: 'Bo Chan', balance: '25.00' },
    { id: 3, name: 'Cy', balance: '0.00' },
  ],
  budgets: [{ category: 'Dining', limit: '100.00', spent: '30.00', start: '2026-10-01', end: '2026-10-31' }],
  payments: [{ id: 1, payer: 'Ann Lee', payee: 'Bo Chan', amount: '5.00', status: 'completed', date: '2026-10-09' }],
});

let calls: { url: string; opts: RequestInit }[];
let session: typeof ANN | null;

const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  calls = [];
  session = ANN;
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, opts: RequestInit = {}) => {
      calls.push({ url, opts });
      const body = opts.body ? JSON.parse(opts.body as string) : {};
      if (url === '/api/auth/me') return session ? reply({ user: session }) : reply({ error: 'Please sign in.' }, 401);
      if (url === '/api/auth/login') {
        if (body.password !== 'right-password') return reply({ error: 'Email or password is incorrect.' }, 401);
        session = ANN;
        return reply({ user: ANN });
      }
      if (url === '/api/auth/signup') {
        session = { id: 7, name: body.name, email: body.email, sample: false };
        return reply({ user: session }, 201);
      }
      if (url === '/api/auth/logout') {
        session = null;
        return reply({ ok: true });
      }
      if (url === '/api/demo-users') return reply({ error: 'Sample accounts are disabled on this server.' }, 404);
      if (url.startsWith('/api/invites/token/'))
        return reply({ email: 'new@x.io', group_name: 'Lake trip', group_type: 'travel', members: 3, pending_signup: true });
      if (!session) return reply({ error: 'Please sign in.' }, 401);
      if (url === '/api/groups' && opts.method === 'POST')
        return reply({ id: 5, invites: [{ email: 'new@x.io', name: 'New', status: 'invited', pending_signup: true, token: 'tok123' }] }, 201);
      if (url === '/api/groups') return reply({ groups: session.id === 7 ? [] : [{ id: 5, name: 'Flat 4B', type: 'roommates', members: 3 }] });
      if (url === '/api/groups/5/invites')
        return reply({ results: body.emails.map((e: string) => ({ email: e, name: e, status: 'added', pending_signup: false })) }, 201);
      if (opts.method === 'POST') return reply({ id: 99 }, 201);
      if (url.startsWith('/api/groups/5')) return reply(detail());
      return reply({ error: 'nope' }, 404);
    })
  );
});

function setup(path = '/') {
  const router = createMemoryRouter([{ element: <App><Outlet /></App>, children: routesSection }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

const posts = (url?: string) => calls.filter((c) => c.opts.method === 'POST' && (!url || c.url === url));
const ready = () => screen.findByText('$110.00');

describe('authentication', () => {
  it('sends guests to sign-in, validates, and signs in', async () => {
    session = null;
    setup('/expenses');
    expect(await screen.findByRole('heading', { name: 'Sign in to Divvy' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter a valid email address')).toBeTruthy();
    expect(posts('/api/auth/login')).toHaveLength(0);

    await userEvent.type(screen.getByLabelText('Email address'), 'ann@x.io');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Email or password is incorrect.')).toBeTruthy();

    await userEvent.clear(screen.getByLabelText('Password'));
    await userEvent.type(screen.getByLabelText('Password'), 'right-password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    // returns to the page they originally asked for
    expect(await screen.findByText('Pizza night')).toBeTruthy();
  });

  it('signs up a new person who starts with no groups', async () => {
    session = null;
    setup('/sign-up');
    await screen.findByRole('heading', { name: 'Create your account' });
    await userEvent.type(screen.getByLabelText('Full name'), 'Neo Person');
    await userEvent.type(screen.getByLabelText('Email address'), 'neo@x.io');
    await userEvent.type(screen.getByLabelText('Password'), 'longpassword');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'different!!');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText('Passwords do not match')).toBeTruthy();
    expect(posts('/api/auth/signup')).toHaveLength(0);
    await userEvent.clear(screen.getByLabelText('Confirm password'));
    await userEvent.type(screen.getByLabelText('Confirm password'), 'longpassword');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(JSON.parse(posts('/api/auth/signup')[0].opts.body as string)).toEqual({
      name: 'Neo Person', email: 'neo@x.io', password: 'longpassword',
    });
    expect(await screen.findByText('No groups yet')).toBeTruthy();
  });

  it('invite link shows the group and prefills sign-up', async () => {
    session = null;
    const router = setup('/join/tok123');
    expect(await screen.findByText('Lake trip')).toBeTruthy();
    await userEvent.click(screen.getByRole('link', { name: /create account & join/i }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-up'));
    expect((screen.getByLabelText('Email address') as HTMLInputElement).value).toBe('new@x.io');
  });

  it('signs out and keeps no state from the previous person', async () => {
    localStorage.setItem('divvy.u1.group', '5');
    setup();
    await ready();
    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.getByText('ann@x.io')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Divvy' })).toBeTruthy();
    expect(screen.queryByText('Pizza night')).toBeNull();
    expect(posts('/api/auth/logout')).toHaveLength(1);
  });

  it('returns to sign-in when the session expires mid-use', async () => {
    setup('/expenses');
    await screen.findByText('Pizza night');
    session = null; // e.g. cookie expired or signed out in another tab
    await userEvent.click(screen.getByRole('button', { name: 'Month' })); // triggers a fetch -> 401
    expect(await screen.findByRole('heading', { name: 'Sign in to Divvy' })).toBeTruthy();
  });
});

describe('workspace', () => {
  it('loads overview widgets for the signed-in person', async () => {
    setup();
    await ready();
    expect(screen.getByText('$55.00')).toBeTruthy();
    expect(screen.getByText('You owe')).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Connection Live' })).toBeTruthy();
  });

  it('navigates between pages from the sidebar', async () => {
    setup();
    await ready();
    await userEvent.click(screen.getByRole('link', { name: 'Expenses', hidden: true }));
    expect(await screen.findByText('Pizza night')).toBeTruthy();
    await userEvent.click(screen.getByRole('link', { name: 'Budgets', hidden: true }));
    expect(await screen.findByText('On track')).toBeTruthy();
    await userEvent.click(screen.getByRole('link', { name: 'Balances', hidden: true }));
    expect(await screen.findByRole('table', { name: 'Repayment history' })).toBeTruthy();
  });

  it('filters the expense table', async () => {
    setup('/expenses');
    await screen.findByText('Pizza night');
    await userEvent.type(screen.getByLabelText('Search expenses'), 'electric');
    expect(screen.queryByText('Pizza night')).toBeNull();
    await userEvent.clear(screen.getByLabelText('Search expenses'));
    await userEvent.type(screen.getByLabelText('Search expenses'), 'zzz');
    expect(screen.getByText('No expenses found')).toBeTruthy();
  });

  it('adds an expense without sending any user id (the server uses the session)', async () => {
    setup('/expenses');
    await screen.findByText('Pizza night');
    await userEvent.click(screen.getByRole('button', { name: /add expense/i }));
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByText(/\(you\)/).textContent).toContain('Ann Lee (you)');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save expense' }));
    expect(within(dlg).getByText('Enter a description')).toBeTruthy();
    await userEvent.type(within(dlg).getByLabelText(/description/i), 'Taxi');
    await userEvent.type(within(dlg).getByLabelText(/amount/i), '10.01');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save expense' }));
    await waitFor(() => expect(posts('/api/groups/5/expenses')).toHaveLength(1));
    const sent = JSON.parse(posts('/api/groups/5/expenses')[0].opts.body as string);
    expect(sent).toMatchObject({ description: 'Taxi', amount: '10.01', participants: [1, 2, 3] });
    expect(sent).not.toHaveProperty('user_id');
  });

  it('pay back enforces the maximum', async () => {
    setup('/balances');
    await screen.findByRole('table', { name: 'Net balances' });
    await userEvent.click(screen.getByRole('button', { name: /pay back/i }));
    const dlg = await screen.findByRole('dialog');
    const submit = within(dlg).getByRole('button', { name: 'Record repayment' }) as HTMLButtonElement;
    await userEvent.type(within(dlg).getByLabelText(/amount/i), '30');
    expect(submit.disabled).toBe(true);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Max' }));
    await userEvent.click(submit);
    await waitFor(() => expect(posts('/api/groups/5/payments')).toHaveLength(1));
    expect(JSON.parse(posts('/api/groups/5/payments')[0].opts.body as string)).toEqual({ payee_id: 2, amount: '25.00' });
  });

  it('creates a group with people added by email and shows their join link', async () => {
    setup();
    await ready();
    await userEvent.click(screen.getByRole('button', { name: 'Switch group', hidden: true }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /create group/i }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText(/group name/i), 'Trip');
    const emails = within(dlg).getByLabelText('Add people by email (optional)');
    await userEvent.type(emails, 'not-an-email ');
    expect(within(dlg).getByText(/Not a valid email/)).toBeTruthy();
    await userEvent.clear(emails);
    await userEvent.type(emails, 'new@x.io ');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create group' }));
    await waitFor(() => expect(posts('/api/groups')).toHaveLength(1));
    expect(JSON.parse(posts('/api/groups')[0].opts.body as string)).toEqual({ name: 'Trip', type: 'friends', emails: ['new@x.io'] });
    const results = await screen.findByRole('dialog', { name: 'People added' });
    expect(within(results).getByText('new@x.io')).toBeTruthy();
    expect(within(results).getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });

  it('members page shows pending sign-ups and adds people by email', async () => {
    setup('/members');
    // rendered once for phones and once for wider screens (CSS shows one)
    expect((await screen.findAllByText('Pending sign-up')).length).toBeGreaterThan(0);
    expect(screen.getByText('cy@x.io')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Add people' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText('Email addresses'), 'a@x.io, b@x.io,');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add people' }));
    await waitFor(() => expect(posts('/api/groups/5/invites')).toHaveLength(1));
    expect(JSON.parse(posts('/api/groups/5/invites')[0].opts.body as string)).toEqual({ emails: ['a@x.io', 'b@x.io'] });
    expect(await screen.findByRole('dialog', { name: 'People added' })).toBeTruthy();
  });

  it('command palette navigates by keyboard', async () => {
    setup();
    await ready();
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.type(await screen.findByLabelText('Command search'), 'budg');
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText('On track')).toBeTruthy();
  });

  it('toggles the colour scheme', async () => {
    setup();
    await ready();
    const before = document.documentElement.getAttribute('data-color-scheme');
    await userEvent.click(screen.getByRole('button', { name: 'Toggle colour mode' }));
    await waitFor(() => expect(document.documentElement.getAttribute('data-color-scheme')).not.toBe(before));
  });

  it('sparklines show the hovered value', async () => {
    setup();
    await ready();
    const spark = screen.getByRole('img', { name: 'Group spend trend' });
    spark.getBoundingClientRect = () => ({ left: 0, top: 0, width: 84, height: 56, right: 84, bottom: 56, x: 0, y: 0, toJSON() {} }) as DOMRect;
    fireEvent.pointerMove(spark, { clientX: 80 });
    expect(screen.getByRole('tooltip').textContent).toBe('Oct 26: $110.00') // both mock expenses are in October: 30 + 80;
    fireEvent.pointerLeave(spark);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull()); // exits via AnimatePresence
  });

  it('remembers preferences per person', async () => {
    setup();
    await ready();
    expect(localStorage.getItem('divvy.u1.group')).toBe(null);
    await userEvent.click(screen.getByRole('button', { name: 'Switch group', hidden: true }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Flat 4B/ }));
    expect(localStorage.getItem('divvy.u1.group')).toBe('5');
  });
});
