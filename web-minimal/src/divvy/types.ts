export type DemoUser = { id: number; name: string; group_count: number; expense_count: number };
export type GroupSummary = { id: number; name: string; type: GroupType; members: number };
export type GroupType = 'friends' | 'roommates' | 'family' | 'travel' | 'project';
export type Member = {
  id: number;
  name: string;
  role: 'admin' | 'member' | string;
  /** added by email and has not signed up yet */
  invited?: boolean;
  email?: string;
};
export type Expense = {
  id: number;
  description: string;
  amount: string | number;
  category: string;
  date: string;
  payer: string | null;
  payer_id: number;
  participants: number;
  your_share: string | number;
};
export type Balance = { id: number; name: string; balance: string | number };
export type Budget = {
  category: string;
  limit: string | number;
  spent: string | number;
  start: string;
  end: string;
};
export type Payment = {
  id: number;
  payer: string | null;
  payee: string | null;
  amount: string | number;
  status: 'completed' | 'pending' | 'rejected' | string;
  date: string;
};
export type GroupDetail = {
  members: Member[];
  expenses: Expense[];
  summary: { total: string | number; count: number; your_share: string | number };
  balances: Balance[];
  budgets: Budget[];
  payments: Payment[];
};
export type Period = { mode: 'all' | 'month'; month: string };
export type ExpenseInput = {
  description: string;
  amount: string;
  category: string;
  date: string;
  participants: number[];
};

export type Me = { id: number; name: string; email: string; sample: boolean };
export type InviteResult = {
  email: string;
  name: string;
  status: 'added' | 'invited' | 'already_member';
  pending_signup: boolean;
  token?: string;
};
export type InvitePreview = {
  email: string;
  group_name: string;
  group_type: GroupType;
  members: number;
  pending_signup: boolean;
};
