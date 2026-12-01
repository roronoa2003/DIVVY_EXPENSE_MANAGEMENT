'use client';

import type { ReactNode } from 'react';

import { useRef, useMemo, useState, useEffect, useContext, useCallback, createContext } from 'react';

import { confetti } from 'src/fx/confetti';

import { api, post } from './api';

import type { Me, Period, GroupDetail, ExpenseInput, GroupSummary, InviteResult, ReceiptAnalysis, ScannedExpenseInput } from './types';

// ----------------------------------------------------------------------

export type DialogName = 'expense' | 'payment' | 'group' | 'invite' | 'scan' | null;
export type Toast = { message: string; severity: 'success' | 'error' | 'info'; key: number };

type Store = {
  me: Me;
  userId: number;
  groups: GroupSummary[];
  groupsLoading: boolean;
  group: GroupSummary | null;
  groupId: number | null;
  setGroupId: (id: number) => void;
  period: Period;
  setPeriod: (updater: (p: Period) => Period) => void;
  detail: GroupDetail | null;
  detailLoading: boolean;
  /** epoch ms of the last successful group fetch */
  lastSync: number | null;
  error: string;
  setError: (message: string) => void;
  toast: Toast | null;
  setToast: (t: Toast | null) => void;
  notify: (message: string, severity?: Toast['severity']) => void;
  dialog: DialogName;
  openDialog: (d: DialogName) => void;
  /** results of the latest "add people" action, shown with copyable join links */
  inviteResults: InviteResult[] | null;
  setInviteResults: (r: InviteResult[] | null) => void;
  refresh: () => Promise<void>;
  createGroup: (body: { name: string; type: string; emails: string[] }) => Promise<void>;
  addExpense: (body: ExpenseInput) => Promise<void>;
  recordPayment: (body: { payee_id: number; amount: string }) => Promise<void>;
  analyzeReceipt: (body: { text: string; payer_id: number; participants: number[]; hints?: string }) => Promise<ReceiptAnalysis>;
  addScannedExpense: (body: ScannedExpenseInput) => Promise<void>;
  invite: (emails: string[]) => Promise<void>;
  inviteLink: (memberId: number) => Promise<string>;
  withdraw: (memberId: number) => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

export function useDivvy(): Store {
  const value = useContext(Ctx);
  if (!value) throw new Error('useDivvy must be used inside <DivvyProvider>');
  return value;
}

/** Absolute join link for an invite token. */
export const joinUrl = (token: string) => `${window.location.origin}/join/${encodeURIComponent(token)}`;

// Per-person persisted preferences, namespaced by user id so people sharing a browser don't collide.
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | number) => {
  try {
    localStorage.setItem(k, String(v));
  } catch {
    /* persistence is optional */
  }
};

// ----------------------------------------------------------------------

/**
 * Mounted once per signed-in person: the router keys this provider by user id, so switching accounts
 * discards the previous person's state entirely instead of resetting it field by field.
 */
export function DivvyProvider({ me, children }: { me: Me; children: ReactNode }) {
  // The signed-in person is passed in by <DashboardShell>, which only mounts this for a real session.
  const user = me;
  const prefix = `divvy.u${user.id}.`;

  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupId, setGroupIdState] = useState<number | null>(null);
  const [period, setPeriodState] = useState<Period>(() => {
    try {
      const saved = JSON.parse(read(`${prefix}period`) || '') as Period;
      if (saved && (saved.mode === 'all' || saved.mode === 'month') && /^\d{4}-\d{2}$/.test(saved.month)) return saved;
    } catch {
      /* fall through */
    }
    return { mode: 'all', month: new Date().toISOString().slice(0, 7) };
  });
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  const [dialog, openDialog] = useState<DialogName>(null);
  const [inviteResults, setInviteResults] = useState<InviteResult[] | null>(null);
  const seq = useRef(0);

  const notify = useCallback(
    (message: string, severity: Toast['severity'] = 'success') => setToast({ message, severity, key: Date.now() }),
    []
  );

  const setGroupId = useCallback(
    (id: number) => {
      setGroupIdState(id);
      write(`${prefix}group`, id);
    },
    [prefix]
  );

  const setPeriod = useCallback(
    (updater: (p: Period) => Period) =>
      setPeriodState((p) => {
        const next = updater(p);
        write(`${prefix}period`, JSON.stringify(next));
        return next;
      }),
    [prefix]
  );

  const loadGroups = useCallback(
    async (preferred?: number) => {
      setGroupsLoading(true);
      try {
        const r = await api<{ groups: GroupSummary[] }>('/groups');
        setGroups(r.groups);
        const saved = Number(read(`${prefix}group`));
        const pick = r.groups.find((g) => g.id === preferred) || r.groups.find((g) => g.id === saved) || r.groups[0];
        setGroupIdState(pick ? pick.id : null);
        if (!pick) setDetail(null);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setGroupsLoading(false);
      }
    },
    [prefix]
  );

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const loadDetail = useCallback(async () => {
    if (!groupId) return;
    const mine = ++seq.current;
    setDetailLoading(true);
    try {
      const month = period.mode === 'all' ? 'all' : period.month;
      const d = await api<GroupDetail>(`/groups/${groupId}?month=${month}`);
      if (mine === seq.current) {
        setDetail(d);
        setError('');
        setLastSync(Date.now());
      }
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message);
    } finally {
      if (mine === seq.current) setDetailLoading(false);
    }
  }, [groupId, period]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const value = useMemo<Store>(
    () => ({
      me: user,
      userId: user.id,
      groups,
      groupsLoading,
      group: groups.find((g) => g.id === groupId) ?? null,
      groupId,
      setGroupId,
      period,
      setPeriod,
      detail,
      detailLoading,
      lastSync,
      error,
      setError,
      toast,
      setToast,
      notify,
      dialog,
      openDialog,
      inviteResults,
      setInviteResults,
      refresh: loadDetail,
      async createGroup(body) {
        const r = await post<{ id: number; invites: InviteResult[] }>('/groups', body);
        await loadGroups(r.id);
        notify('Group created');
        if (r.invites.length) setInviteResults(r.invites);
      },
      async addExpense(body) {
        await post(`/groups/${groupId}/expenses`, body);
        setPeriod((p) => ({ ...p, mode: 'all' }));
        await loadDetail();
        notify('Expense added');
      },
      async recordPayment(body) {
        await post(`/groups/${groupId}/payments`, body);
        await loadDetail();
        notify('Repayment recorded — settled up! 🎉');
        confetti();
      },
      analyzeReceipt: (body) => post<ReceiptAnalysis>(`/groups/${groupId}/receipts/analyze`, body),
      async addScannedExpense(body) {
        await post(`/groups/${groupId}/expenses`, body);
        setPeriod((p) => ({ ...p, mode: 'all' }));
        await loadDetail();
        notify('Bill saved and split');
      },
      async invite(emails) {
        const r = await post<{ results: InviteResult[] }>(`/groups/${groupId}/invites`, { emails });
        await Promise.all([loadDetail(), loadGroups(groupId ?? undefined)]);
        setInviteResults(r.results);
      },
      async inviteLink(memberId) {
        const r = await post<{ token: string }>(`/groups/${groupId}/members/${memberId}/invite-link`, {});
        return joinUrl(r.token);
      },
      async withdraw(memberId) {
        await post(`/groups/${groupId}/members/${memberId}/withdraw`, {});
        await Promise.all([loadDetail(), loadGroups(groupId ?? undefined)]);
        notify('Invitation withdrawn', 'info');
      },
    }),
    [
      user,
      groups,
      groupsLoading,
      groupId,
      setGroupId,
      period,
      setPeriod,
      detail,
      detailLoading,
      lastSync,
      error,
      toast,
      dialog,
      inviteResults,
      loadDetail,
      loadGroups,
      notify,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
