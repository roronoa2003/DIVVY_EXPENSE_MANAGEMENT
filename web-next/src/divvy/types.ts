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

export type StickyColor = 'yellow' | 'pink' | 'mint' | 'blue' | 'orange' | 'lavender';
export type ReminderNote = { text: string; remind_at: string | null; color: StickyColor | null; done: boolean };
export type ReminderCard = {
  group_id: number;
  name: string;
  type: GroupType;
  members: number;
  owe: string;
  owed_to_you: string;
  pay_to: { name: string; amount: string }[];
  note: ReminderNote;
};
export type DigestSettings = {
  enabled: boolean;
  weekday: number;
  time: string;
  email: string;
  can_email: boolean;
  mail_configured: boolean;
  budget_alerts: boolean;
  weekdays: string[];
  last_sent: string | null;
};
export type RemindersOverview = { groups: ReminderCard[]; digest: DigestSettings; total_owe: string };
export type DigestPreview = { to: string; subject: string; text: string; html: string; total: string; groups_owing: number };

export type ReceiptItem = {
  name: string;
  quantity: number;
  unit_price: string;
  category: string;
  assignments: { user_id: number; amount: string }[];
};
export type ReceiptAnalysis = {
  merchant: string;
  date: string;
  total: string;
  category: string;
  notes: string;
  adjusted_items: boolean;
  items: ReceiptItem[];
  splits: { user_id: number; amount: string }[];
  payer_id: number;
  model: string;
  duplicate_of: { expense_id: number; description: string; date: string; amount: number | string } | null;
};
export type ScannedExpenseInput = {
  description: string;
  amount: string;
  category: string;
  date: string;
  payer_id: number;
  receipt: { merchant: string; ocr_text: string; items: ReceiptItem[] };
};

export type DivpalMood = 'happy' | 'worried' | 'calm' | null;
export type DivpalRow = { label: string; value: string; sub: string | null; tone: 'good' | 'bad' | 'warn' | null };
export type DivpalReply = {
  kind: 'owe' | 'owed' | 'categories' | 'category' | 'spending' | 'expenses' | 'budget' | 'intro' | 'refusal' | 'text' | 'unknown';
  reply: string;
  rows: DivpalRow[];
  mood: DivpalMood;
};
