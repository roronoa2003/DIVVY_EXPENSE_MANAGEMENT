import type { ReactNode } from 'react';

import userEvent from '@testing-library/user-event';
import { vi, it, expect, describe, beforeEach } from 'vitest';
import { act, within, render, screen, waitFor } from '@testing-library/react';

import { Providers } from 'src/app/providers';
import { SignInView, SignUpView } from 'src/sections/auth';
import { DashboardShell } from 'src/app/(dashboard)/dashboard-shell';
import { BudgetsView } from 'src/sections/divvy/budgets-view';
import { MembersView } from 'src/sections/divvy/members-view';
import { RemindersView } from 'src/sections/divvy/reminders-view';
import { navData } from 'src/layouts/nav-config-dashboard';
import { OverviewView } from 'src/sections/divvy/overview-view';
import { ExpensesView } from 'src/sections/divvy/expenses-view';
import { BalancesView } from 'src/sections/divvy/balances-view';

import { nav, session, authCalls, chartPick, chartOptions } from './setup';
import * as confettiModule from 'src/fx/confetti';

// ----------------------------------------------------------------------

const ANN = { id: '1', name: 'Ann Lee', email: 'ann@x.io', sample: false };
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
const ANALYSIS = {
  merchant: 'Cafe Roma',
  date: '2026-11-02',
  total: '16.62',
  category: 'Coffee & Cafes',
  notes: 'Ann had both lattes.',
  adjusted_items: false,
  items: [
    { name: 'Latte', quantity: 2, unit_price: '5.50', category: 'Coffee & Cafes', assignments: [{ user_id: 1, amount: '11.00' }] },
    { name: 'Croissant', quantity: 1, unit_price: '4.25', category: 'Coffee & Cafes', assignments: [{ user_id: 1, amount: '2.13' }, { user_id: 2, amount: '2.12' }] },
    { name: 'Tax, tip & fees', quantity: 1, unit_price: '1.37', category: 'Coffee & Cafes', assignments: [{ user_id: 1, amount: '1.18' }, { user_id: 2, amount: '0.19' }] },
  ],
  splits: [{ user_id: 1, amount: '14.31' }, { user_id: 2, amount: '2.31' }],
  payer_id: 1,
  model: 'command-a-plus-05-2026',
  duplicate_of: null,
};

const REMINDERS = {
  total_owe: '24.50',
  digest: { enabled: true, weekday: 6, time: '18:00', email: 'ann@x.io', can_email: true, mail_configured: true, budget_alerts: true, last_sent: null, weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] },
  groups: [
    { group_id: 5, name: 'Flat 4B', type: 'roommates', members: 3, owe: '24.50', owed_to_you: '0.00', pay_to: [{ name: 'Bo Chan', amount: '20.00' }, { name: 'Cy Doe', amount: '4.50' }], note: { text: 'pay Bo by Fri', remind_at: '2026-01-05T09:00', color: 'blue', done: false } },
    { group_id: 6, name: 'Road trip', type: 'travel', members: 2, owe: '0.00', owed_to_you: '3.00', pay_to: [], note: { text: '', remind_at: null, color: null, done: false } },
    { group_id: 7, name: 'Book club', type: 'friends', members: 4, owe: '0.00', owed_to_you: '0.00', pay_to: [], note: { text: '', remind_at: null, color: null, done: true } },
  ],
};

const OWE_REPLY = {
  kind: 'owe', mood: 'worried', reply: 'You owe $24.50 in total across 1 group. Here’s who to pay:',
  rows: [{ label: 'Flat 4B', value: '$24.50', sub: 'pay Bo Chan $20.00 and Cy Doe $4.50', tone: 'bad' }],
};
const REFUSAL_REPLY = { kind: 'refusal', mood: 'calm', rows: [], reply: 'I can only help with your spending: what you owe and to whom, who owes you, your expense categories and totals.' };
let divpalDelay = 0;
function divpalReply(message: string) {
  const body = /owe/i.test(message) ? OWE_REPLY : /boom/i.test(message) ? null : REFUSAL_REPLY;
  const make = () => (body ? reply(body) : reply({ error: 'Too many questions, slow down.' }, 429));
  return divpalDelay ? new Promise((r) => setTimeout(() => r(make()), divpalDelay)) : make();
}


let calls: { url: string; opts: RequestInit }[];
let analyzeReply: { status: number; body: unknown };
const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  divpalDelay = 0;
  calls = [];
  session.data = { user: ANN };
  nav.pathname = '/';
  nav.search = '';
  nav.params = {};
  nav.push.mockClear();
  nav.replace.mockClear();
  authCalls.signIn.mockReset().mockResolvedValue({ ok: true, error: undefined });
  authCalls.signOut.mockReset().mockResolvedValue(undefined);
  analyzeReply = { status: 200, body: ANALYSIS };
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, opts: RequestInit = {}) => {
      calls.push({ url, opts });
      const body = opts.body ? JSON.parse(opts.body as string) : {};
      if (url === '/api/register') return reply({ ok: true }, 201);
      if (url === '/api/divvy/demo-users') return reply({ error: 'off' }, 404);
      if (!session.data) return reply({ error: 'Please sign in.' }, 401);
      if (url === '/api/divvy/groups' && opts.method === 'POST')
        return reply({ id: 5, invites: [{ email: 'new@x.io', name: 'New', status: 'invited', pending_signup: true, token: 'tok' }] }, 201);
      if (url === '/api/divvy/groups') return reply({ groups: [{ id: 5, name: 'Flat 4B', type: 'roommates', members: 3 }] });
      if (url === '/api/divvy/groups/5/receipts/analyze') return reply(analyzeReply.body, analyzeReply.status);
      if (url === '/api/divvy/groups/5/invites')
        return reply({ results: body.emails.map((e: string) => ({ email: e, name: e, status: 'added', pending_signup: false })) }, 201);
      if (url === '/api/divvy/reminders' && !opts.method) return reply(structuredClone(REMINDERS));
      if (url === '/api/divvy/reminders/digest-preview')
        return reply({ to: 'ann@x.io', subject: 'Divvy weekly: you owe $24.50 across 1 group', text: 't', html: '<p>Pay Bo Chan $20.00</p>', total: '24.50', groups_owing: 1 });
      if (url.startsWith('/api/divvy/reminders/')) return reply({ ok: true, sent_to: 'ann@x.io' });
      if (url === '/api/divvy/divpal/chat') return divpalReply(body.message);
      if (opts.method === 'POST') return reply({ id: 99 }, 201);
      if (url.startsWith('/api/divvy/groups/5')) return reply(detail());
      return reply({ error: 'nope' }, 404);
    })
  );
});

const dashboard = (page: ReactNode, path = '/') => {
  nav.pathname = path;
  return render(
    <Providers>
      <DashboardShell>{page}</DashboardShell>
    </Providers>
  );
};
const posts = (url?: string) => calls.filter((c) => c.opts.method === 'POST' && (!url || c.url === url));
const lastBody = (url: string) => JSON.parse(posts(url).at(-1)!.opts.body as string);

// ----------------------------------------------------------------------

describe('Auth.js screens', () => {
  it('validates, then signs in with the credentials provider and continues to ?next', async () => {
    session.data = null;
    nav.search = 'next=%2Fexpenses';
    render(<Providers><SignInView /></Providers>);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter a valid email address')).toBeTruthy();
    expect(authCalls.signIn).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Email address'), 'ann@x.io');
    await userEvent.type(screen.getByLabelText('Password'), 'right-password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(authCalls.signIn).toHaveBeenCalledWith('credentials', { email: 'ann@x.io', password: 'right-password', redirect: false }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/expenses'));
  });

  it('shows the rate-limit message from Auth.js error codes', async () => {
    session.data = null;
    authCalls.signIn.mockResolvedValue({ error: 'CredentialsSignin', code: 'rate_limited' });
    render(<Providers><SignInView /></Providers>);
    await userEvent.type(screen.getByLabelText('Email address'), 'ann@x.io');
    await userEvent.type(screen.getByLabelText('Password'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/Too many attempts/)).toBeTruthy();
  });

  it('sign-up registers through /api/register and then signs in', async () => {
    session.data = null;
    render(<Providers><SignUpView /></Providers>);
    await userEvent.type(screen.getByLabelText('Full name'), 'Neo Person');
    await userEvent.type(screen.getByLabelText('Email address'), 'neo@x.io');
    await userEvent.type(screen.getByLabelText('Password'), 'longpassword');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'longpassword');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(posts('/api/register')).toHaveLength(1));
    expect(lastBody('/api/register')).toEqual({ name: 'Neo Person', email: 'neo@x.io', password: 'longpassword' });
    await waitFor(() => expect(authCalls.signIn).toHaveBeenCalledWith('credentials', expect.objectContaining({ email: 'neo@x.io' })));
  });

  it('sign-out ends the Auth.js session and returns to sign-in', async () => {
    dashboard(<OverviewView />);
    await screen.findByText('$110.00');
    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(authCalls.signOut).toHaveBeenCalled());
    expect(nav.replace).toHaveBeenCalledWith('/sign-in');
  });

  it('a 401 from the API signs the browser out', async () => {
    dashboard(<ExpensesView />, '/expenses');
    await screen.findByText('Pizza night');
    session.data = null;
    await userEvent.click(screen.getByRole('button', { name: 'Month' }));
    await waitFor(() => expect(authCalls.signOut).toHaveBeenCalled());
  });
});

describe('workspace (Next.js)', () => {
  it('overview widgets load for the signed-in person through the /api/divvy proxy', async () => {
    dashboard(<OverviewView />);
    expect(await screen.findByText('$110.00')).toBeTruthy();
    expect(screen.getByText('$55.00')).toBeTruthy();
    expect(calls.every((c) => c.url.startsWith('/api/divvy/'))).toBe(true);
  });

  it('HeroUI buttons render in the header with Tailwind spacing scoped', async () => {
    dashboard(<OverviewView />);
    await screen.findByText('$110.00');
    for (const name of ['Pay back', 'Scan bill', 'Add expense']) {
      const btn = screen.getByRole('button', { name });
      expect(btn.className).toContain('[--spacing:0.25rem]');
    }
  });

  it('filters the expense table and lists the 20 categories', async () => {
    dashboard(<ExpensesView />, '/expenses');
    await screen.findByText('Pizza night');
    await userEvent.type(screen.getByLabelText('Search expenses'), 'electric');
    expect(screen.queryByText('Pizza night')).toBeNull();
    await userEvent.click(screen.getByRole('combobox', { name: 'Category' }));
    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(21); // "All categories" + 20
  });

  it('Month filter starts at the newest expense month and always shows a way back to All time', async () => {
    dashboard(<ExpensesView />, '/expenses');
    await screen.findByText('Pizza night');
    await userEvent.click(screen.getByRole('button', { name: 'Month' }));
    // newest mock expense is 2026-10-05, so we land on October 2026 (not today's calendar month)
    expect((screen.getByLabelText('Month') as HTMLInputElement).value).toBe('2026-10');
    expect(await screen.findByText(/Older expenses are under All time/)).toBeTruthy();
    expect(calls.some((c) => c.url.endsWith('month=2026-10'))).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Show all time' }));
    await waitFor(() => expect(screen.queryByText(/Older expenses are under All time/)).toBeNull());
    expect(calls.some((c) => c.url.endsWith('month=all'))).toBe(true);
  });

  it('adds an expense without sending any user id', async () => {
    dashboard(<ExpensesView />, '/expenses');
    await screen.findByText('Pizza night');
    await userEvent.click(screen.getByRole('button', { name: /add expense/i }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText(/description/i), 'Taxi');
    await userEvent.type(within(dlg).getByLabelText(/amount/i), '10.01');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save expense' }));
    await waitFor(() => expect(posts('/api/divvy/groups/5/expenses')).toHaveLength(1));
    const sent = lastBody('/api/divvy/groups/5/expenses');
    expect(sent).toMatchObject({ description: 'Taxi', amount: '10.01', participants: [1, 2, 3] });
    expect(sent).not.toHaveProperty('user_id');
  });

  it('pay back enforces the maximum', async () => {
    dashboard(<BalancesView />, '/balances');
    await screen.findByRole('table', { name: 'Net balances' });
    await userEvent.click(screen.getByRole('button', { name: /pay back/i }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Max' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Record repayment' }));
    await waitFor(() => expect(posts('/api/divvy/groups/5/payments')).toHaveLength(1));
    expect(lastBody('/api/divvy/groups/5/payments')).toEqual({ payee_id: 2, amount: '25.00' });
  });

  it('members page adds people by email', async () => {
    dashboard(<MembersView />, '/members');
    expect((await screen.findAllByText('Pending sign-up')).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Add people' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText('Email addresses'), 'a@x.io, b@x.io,');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add people' }));
    await waitFor(() => expect(posts('/api/divvy/groups/5/invites')).toHaveLength(1));
    expect(lastBody('/api/divvy/groups/5/invites')).toEqual({ emails: ['a@x.io', 'b@x.io'] });
  });

  it('theme picker switches the live preset, persists it, and recolours HeroUI', async () => {
    dashboard(<OverviewView />);
    await screen.findByText('$110.00');
    await userEvent.click(screen.getByRole('button', { name: 'Colour theme' }));
    const group = await screen.findByRole('radiogroup', { name: 'Colour theme' });
    expect(within(group).getAllByRole('radio')).toHaveLength(5);
    expect(within(group).getByRole('radio', { name: 'Aurora' }).getAttribute('aria-checked')).toBe('true');
    await userEvent.click(within(group).getByRole('radio', { name: 'Sunset' }));
    await waitFor(() => expect(document.documentElement.dataset.preset).toBe('sunset'));
    expect(localStorage.getItem('divvy-preset')).toBe('sunset');
    // Sunset primary #FF6B3D -> HeroUI HSL triplet
    expect(document.documentElement.style.getPropertyValue('--heroui-primary')).toMatch(/^1[0-9]\.\d+ 100\.0% 6\d\.\d%$/);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Colour theme' }));
    expect((await screen.findByRole('radio', { name: 'Sunset' })).getAttribute('aria-checked')).toBe('true');
  });

  it('command palette can switch themes', async () => {
    dashboard(<OverviewView />);
    await screen.findByText('$110.00');
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.type(await screen.findByLabelText('Command search'), 'cyberpunk');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(document.documentElement.dataset.preset).toBe('cyberpunk'));
  });

  it('confetti is only for settling up: a repayment fires it, themes/expenses/groups do not', async () => {
    const boom = vi.spyOn(confettiModule, 'confetti').mockImplementation(() => {});
    dashboard(<BalancesView />, '/balances');
    await screen.findByRole('table', { name: 'Net balances' });
    // switching the colour theme: no confetti
    await userEvent.click(screen.getByRole('button', { name: 'Colour theme' }));
    await userEvent.click(await screen.findByRole('radio', { name: 'Ocean' }));
    await userEvent.keyboard('{Escape}');
    // adding an expense: no confetti
    await userEvent.click(screen.getByRole('button', { name: /add expense/i }));
    let dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText(/description/i), 'Taxi');
    await userEvent.type(within(dlg).getByLabelText(/amount/i), '10');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save expense' }));
    await waitFor(() => expect(posts('/api/divvy/groups/5/expenses')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(boom).not.toHaveBeenCalled();
    // settling up: confetti
    await userEvent.click(screen.getByRole('button', { name: /pay back/i }));
    dlg = await screen.findByRole('dialog');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Max' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Record repayment' }));
    await waitFor(() => expect(boom).toHaveBeenCalledTimes(1));
    boom.mockRestore();
  });

  describe('click a chart to see its transactions', () => {
    it('pie slice -> popup with only that category, totals that match the slice', async () => {
      dashboard(<OverviewView />);
      await screen.findByText('$110.00');
      chartPick.index = 0; // categories are sorted by spend: Utilities (80) first, then Dining (30)
      await userEvent.click(screen.getByTestId('chart-pie'));
      const dlg = await screen.findByRole('dialog', { name: 'Utilities' });
      expect(within(dlg).getByText('Electric bill')).toBeTruthy();
      expect(within(dlg).queryByText('Pizza night')).toBeNull();
      expect(within(dlg).getAllByText('$80.00')).toHaveLength(2); // the Total stat + the expense row
      expect(within(dlg).getByText('72.7%')).toBeTruthy(); // 80 of 110
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      chartPick.index = 1;
      await userEvent.click(screen.getByTestId('chart-pie'));
      const dining = await screen.findByRole('dialog', { name: 'Dining' });
      expect(within(dining).getByText('Pizza night')).toBeTruthy();
      expect(within(dining).queryByText('Electric bill')).toBeNull();
    });

    it('month bar -> popup with that month\'s transactions and their categories', async () => {
      dashboard(<OverviewView />);
      await screen.findByText('$110.00');
      chartPick.index = 0;
      await userEvent.click(screen.getAllByTestId('chart-bar')[0]); // monthly spend (the balances bar has no click handler)
      const dlg = await screen.findByRole('dialog', { name: 'October 2026' });
      expect(within(dlg).getByText('Pizza night')).toBeTruthy();
      expect(within(dlg).getByText('Electric bill')).toBeTruthy();
      expect(within(dlg).getByText('Utilities')).toBeTruthy(); // category label per row on month popups
      expect(within(dlg).getByText('2', { selector: 'h6' })).toBeTruthy(); // 2 transactions
      await userEvent.click(screen.getAllByTestId('chart-bar')[1]); // balances chart: nothing new opens
    });

    it('charts only highlight on hover: no click-zoom, no lighten/darken, no selected state, no hover band', async () => {
      chartOptions.pie.length = 0; chartOptions.bar.length = 0;
      dashboard(<OverviewView />);
      await screen.findByText('$110.00');
      const pie = chartOptions.pie.at(-1);
      expect(pie.plotOptions.pie.expandOnClick).toBe(false);          // clicking a slice must not zoom it
      for (const opts of [pie, chartOptions.bar[0]]) {
        expect(opts.states.hover.filter.type).toBe('none');           // no lighten/darken "background"
        expect(opts.states.active.filter.type).toBe('none');          // nothing stays highlighted after a click
        expect(opts.states.active.allowMultipleDataPointsSelection).toBe(false);
      }
      expect(chartOptions.bar[0].xaxis.crosshairs.show).toBe(false);  // no pale band behind the hovered month
      // and the popup opens from a CLICK event only
      expect(typeof pie.chart.events.dataPointSelection).toBe('function');
      expect(pie.chart.events.dataPointMouseEnter).toBeUndefined();
    });

    it('"Open in Expenses" jumps to the matching, pre-filtered list', async () => {
      dashboard(<OverviewView />);
      await screen.findByText('$110.00');
      chartPick.index = 0;
      await userEvent.click(screen.getByTestId('chart-pie'));
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Open in Expenses' }));
      expect(nav.push).toHaveBeenCalledWith('/expenses?category=Utilities');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      // month bar: switches the Expenses period to that month first
      await userEvent.click(screen.getAllByTestId('chart-bar')[0]);
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Open in Expenses' }));
      expect(nav.push).toHaveBeenLastCalledWith('/expenses');
      expect(JSON.parse(localStorage.getItem('divvy.u1.period')!)).toEqual(expect.objectContaining({ mode: 'month', month: '2026-10' }));
    });

    it('the Expenses page opens already filtered when linked with ?category=', async () => {
      nav.search = 'category=Utilities';
      dashboard(<ExpensesView />, '/expenses');
      await screen.findByText('Electric bill');
      expect(screen.queryByText('Pizza night')).toBeNull();
    });
  });

  describe('DIVPAL, the read-only spending assistant', () => {
    const openPanel = async () => {
      dashboard(<OverviewView />);
      await screen.findByText('$110.00');
      await userEvent.click(screen.getByRole('button', { name: 'Open DIVPAL chat' }));
      return screen.findByRole('dialog', { name: 'DIVPAL chat' });
    };
    const face = () => document.querySelector('svg[data-face]')!.getAttribute('data-face');

    it('is a mascot you can click: greets you and offers starter questions', async () => {
      const panel = await openPanel();
      expect(within(panel).getByText(/I’m DIVPAL/)).toBeTruthy();
      for (const chip of ['How much do I owe?', 'Who owes me?', 'Spending by category']) expect(within(panel).getByRole('button', { name: chip })).toBeTruthy();
      expect(within(panel).getByText(/Read-only/)).toBeTruthy();
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'DIVPAL chat' })).toBeNull());
    });

    it('is text only: no microphone, no voice input, no read-aloud', async () => {
      const panel = await openPanel();
      expect(within(panel).queryByRole('button', { name: /talk to divpal|stop listening|microphone/i })).toBeNull();
      expect(within(panel).queryByRole('button', { name: /read answers aloud/i })).toBeNull();
      expect(within(panel).getByLabelText('Ask DIVPAL')).toBeTruthy();                    // typing still works
      expect(within(panel).getByRole('button', { name: 'Send' })).toBeTruthy();
      // nothing in the page touches the browser's speech APIs
      expect((window as any).SpeechRecognition).toBeUndefined();
      expect((window as any).speechSynthesis).toBeUndefined();
    });

    it('answers "how much do I owe" with rows, and the mascot looks worried', async () => {
      const panel = await openPanel();
      await userEvent.click(within(panel).getByRole('button', { name: 'How much do I owe?' }));
      expect(await within(panel).findByText(/You owe \$24\.50 in total/)).toBeTruthy();
      const rows = within(panel).getByRole('list', { name: 'Details' });
      expect(within(rows).getByText('Flat 4B')).toBeTruthy();
      expect(within(rows).getByText('$24.50')).toBeTruthy();
      expect(within(rows).getByText(/pay Bo Chan \$20\.00 and Cy Doe \$4\.50/)).toBeTruthy();
      expect(posts('/api/divvy/divpal/chat')).toHaveLength(1);
      expect(lastBody('/api/divvy/divpal/chat')).toMatchObject({ message: 'How much do I owe?' });
      await waitFor(() => expect(face()).toBe('worried'));
    });

    it('typed questions are sent with the recent conversation as context; refusals are shown plainly', async () => {
      const panel = await openPanel();
      await userEvent.type(within(panel).getByLabelText('Ask DIVPAL'), 'tell me a joke{Enter}');
      expect(await within(panel).findByText(/I can only help with your spending/)).toBeTruthy();
      await userEvent.type(within(panel).getByLabelText('Ask DIVPAL'), 'how much do i owe{Enter}');
      await within(panel).findByText(/You owe \$24\.50/);
      const body = lastBody('/api/divvy/divpal/chat');
      expect(body.history.map((h: { role: string }) => h.role)).toEqual(['assistant', 'user', 'assistant']);   // greeting, joke, refusal
      expect(body.history.every((h: { text: string }) => typeof h.text === 'string')).toBe(true);
    });

    it('shows the thinking state while it waits, and a friendly message when the server pushes back', async () => {
      divpalDelay = 250;
      const panel = await openPanel();
      await userEvent.type(within(panel).getByLabelText('Ask DIVPAL'), 'how much do i owe{Enter}');
      await waitFor(() => expect(face()).toBe('thinking'));
      expect(within(panel).getByLabelText('Waiting for an answer')).toBeTruthy();
      await within(panel).findByText(/You owe \$24\.50/);
      divpalDelay = 0;
      await userEvent.type(within(panel).getByLabelText('Ask DIVPAL'), 'boom{Enter}');
      expect(await within(panel).findByText('Too many questions, slow down.')).toBeTruthy();
    });

  });

  it('Reminders is in the left nav', () => {
    expect(navData.map((n) => n.title)).toContain('Reminders');
    expect(navData.find((n) => n.title === 'Reminders')!.path).toBe('/reminders');
  });

  it('pinboard: one tilted, handwritten sticky note per group with what you owe and who to pay', async () => {
    dashboard(<RemindersView />, '/reminders');
    const notes = await screen.findAllByRole('article');
    expect(notes).toHaveLength(3);
    const flat = screen.getByRole('article', { name: 'Sticky note for Flat 4B' });
    expect(within(flat).getByText('$24.50')).toBeTruthy();
    expect(within(flat).getByText(/pay Bo Chan/)).toBeTruthy();
    expect(within(flat).getByText('due now!')).toBeTruthy(); // reminder time is in the past
    expect(within(screen.getByRole('article', { name: 'Sticky note for Book club' })).getByText('all settled ✓')).toBeTruthy();
    expect(within(screen.getByRole('article', { name: 'Sticky note for Road trip' })).getByText('owed to you')).toBeTruthy();
    // handwritten font + a distinct, non-zero tilt on every note
    const { tiltFor } = await import('src/sections/divvy/reminders/sticky-note');
    const tilts = [5, 6, 7].map(tiltFor);
    expect(new Set(tilts).size).toBe(3);
    expect(tilts.every((t) => Math.abs(t) >= 2)).toBe(true);
    expect(getComputedStyle(flat).fontFamily).toContain('Caveat');
  });

  it('pinboard: typing, picking a time/colour and ticking done autosave to the API', async () => {
    dashboard(<RemindersView />, '/reminders');
    const flat = await screen.findByRole('article', { name: 'Sticky note for Flat 4B' });
    const box = within(flat).getByLabelText('Reminder for Flat 4B');
    await userEvent.clear(box);
    await userEvent.type(box, 'call Bo');
    await userEvent.click(within(flat).getByRole('radio', { name: 'mint note' }));
    await userEvent.click(within(flat).getByRole('checkbox', { name: /done/ }));
    await waitFor(() => expect(posts('/api/divvy/reminders/groups/5').length).toBeGreaterThan(0), { timeout: 4000 });
    // edits made close together are merged into one request, and typing waits for a pause
    const merged = Object.assign({}, ...posts('/api/divvy/reminders/groups/5').map((c) => JSON.parse(c.opts.body as string)));
    expect(merged).toEqual({ text: 'call Bo', color: 'mint', done: true });
    expect(await within(flat).findByText('DONE')).toBeTruthy();
  });

  it('weekly email card: change the day/time, switch it off, preview and send', async () => {
    dashboard(<RemindersView />, '/reminders');
    const card = await screen.findByRole('region', { name: 'Weekly email settings' });
    await userEvent.selectOptions(within(card).getByLabelText('Day of the week'), '4');
    await waitFor(() => expect(lastBody('/api/divvy/reminders/digest')).toEqual({ weekday: 4 }));
    await userEvent.click(within(card).getByRole('checkbox', { name: 'Send the weekly email' }));
    await waitFor(() => expect(lastBody('/api/divvy/reminders/digest')).toEqual({ enabled: false }));
    await userEvent.click(within(card).getByRole('checkbox', { name: 'Budget warning emails' }));
    await waitFor(() => expect(lastBody('/api/divvy/reminders/digest')).toEqual({ budget_alerts: false }));
    await userEvent.click(within(card).getByRole('button', { name: 'Send me one now' }));
    await waitFor(() => expect(posts('/api/divvy/reminders/digest-send')).toHaveLength(1));
    await userEvent.click(within(card).getByRole('button', { name: 'Preview email' }));
    const dlg = await screen.findByRole('dialog');
    expect(await within(dlg).findByText(/you owe \$24\.50 across 1 group/)).toBeTruthy();
    expect(dlg.querySelector('iframe')!.getAttribute('sandbox')).toBe(''); // email HTML is fully sandboxed
  });

  it('budgets render', async () => {
    dashboard(<BudgetsView />, '/budgets');
    expect(await screen.findByText('On track')).toBeTruthy();
  });

  it('command palette navigates with the Next router', async () => {
    dashboard(<OverviewView />);
    await screen.findByText('$110.00');
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.type(await screen.findByLabelText('Command search'), 'budg');
    await userEvent.keyboard('{Enter}');
    expect(nav.push).toHaveBeenCalledWith('/budgets');
  });
});

describe('scan a bill (OCR text → Cohere → split → save)', () => {
  const openScanWithText = async () => {
    dashboard(<ExpensesView />, '/expenses');
    await screen.findByText('Pizza night');
    await userEvent.click(screen.getByRole('button', { name: 'Scan bill' }));
    const dlg = await screen.findByRole('dialog', { name: 'Scan a bill' });
    await userEvent.type(within(dlg).getByLabelText('Paste the bill text'), 'CAFE ROMA 2 Latte 11.00 TOTAL 16.62');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Use this text' }));
    return dlg;
  };

  it('analyses with AI, lets you re-assign an item, and saves an itemised receipt', async () => {
    const dlg = await openScanWithText();
    // steps cross-fade (AnimatePresence), so wait for the review step to mount
    await userEvent.type(await within(dlg).findByLabelText('Hints for the AI (optional)'), 'Ann had both lattes');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Categorise & split with AI' }));
    expect(await within(dlg).findByText('Ann had both lattes.')).toBeTruthy();

    const analyze = lastBody('/api/divvy/groups/5/receipts/analyze');
    expect(analyze).toMatchObject({ payer_id: 1, participants: [1, 2, 3], hints: 'Ann had both lattes' });
    expect(within(dlg).getByText('Latte')).toBeTruthy();
    expect((within(dlg).getByRole('combobox', { name: /Category/ }) as HTMLElement).textContent).toBe('Coffee & Cafes');

    // give Bo a share of the lattes too
    const latteRow = within(dlg).getByText('Latte').closest('div')!.parentElement!.parentElement!;
    await userEvent.click(within(latteRow).getByRole('button', { name: 'Bo Chan does not share' }));

    await userEvent.click(within(dlg).getByRole('button', { name: /Save \$16\.62/ }));
    await waitFor(() => expect(posts('/api/divvy/groups/5/expenses')).toHaveLength(1));
    const saved = lastBody('/api/divvy/groups/5/expenses');
    expect(saved).toMatchObject({ amount: '16.62', category: 'Coffee & Cafes', payer_id: 1, description: 'Cafe Roma' });
    const latte = saved.receipt.items[0];
    expect(latte.assignments).toEqual([{ user_id: 1, amount: '5.50' }, { user_id: 2, amount: '5.50' }]);
    // every item's shares add up, and items add up to the total (what the API enforces)
    let sum = 0;
    for (const item of saved.receipt.items) {
      const line = item.quantity * Number(item.unit_price);
      expect(item.assignments.reduce((s: number, a: { amount: string }) => s + Number(a.amount), 0)).toBeCloseTo(line, 2);
      sum += line;
    }
    expect(sum).toBeCloseTo(16.62, 2);
  });

  it('shows API errors (e.g. Cohere unavailable) without losing the text', async () => {
    analyzeReply = { status: 502, body: { error: 'Could not analyse the receipt with Cohere.' } };
    const dlg = await openScanWithText();
    await userEvent.click(await within(dlg).findByRole('button', { name: 'Categorise & split with AI' }));
    expect(await within(dlg).findByText(/Could not analyse the receipt/)).toBeTruthy();
    expect(within(dlg).getByDisplayValue(/CAFE ROMA/)).toBeTruthy();
  });
});
