import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { api, post } from './api.js';
import { buildTheme } from './theme.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* persistence is optional */ } };

export function AppProvider({ children }) {
  const [mode, setMode] = useState(() => read('divvy.mode') || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const theme = useMemo(() => buildTheme(mode), [mode]);
  const [users, setUsers] = useState([]);
  const [defaultMonth, setDefaultMonth] = useState('');
  const [userId, setUserId] = useState(() => Number(read('divvy.user')) || null);
  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupId, setGroupId] = useState(null);
  const [period, setPeriod] = useState({ mode: 'all', month: '' });
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const seq = useRef(0);

  const toggleMode = () => setMode((m) => { const n = m === 'light' ? 'dark' : 'light'; write('divvy.mode', n); return n; });
  const notify = useCallback((message, severity = 'success') => setToast({ message, severity, key: Date.now() }), []);

  // Bootstrap: sample users
  useEffect(() => {
    api('/users').then((r) => {
      setUsers(r.users);
      setDefaultMonth(r.default_month);
      setPeriod((p) => ({ ...p, month: r.default_month }));
      setUserId((cur) => (r.users.some((u) => u.id === cur) ? cur : r.users[0]?.id ?? null));
    }).catch((e) => setError(e.message));
  }, []);

  const loadGroups = useCallback(async (uid, preferred) => {
    setGroupsLoading(true);
    try {
      const r = await api(`/groups?user_id=${uid}`);
      setGroups(r.groups);
      const saved = Number(read(`divvy.group.${uid}`));
      const pick = r.groups.find((g) => g.id === preferred) || r.groups.find((g) => g.id === saved) || r.groups[0];
      setGroupId(pick ? pick.id : null);
      return r.groups;
    } catch (e) { setError(e.message); setGroups([]); setGroupId(null); return []; }
    finally { setGroupsLoading(false); }
  }, []);

  useEffect(() => {
    if (!userId) return;
    write('divvy.user', userId);
    setDetail(null); setError('');
    loadGroups(userId);
  }, [userId, loadGroups]);

  const loadDetail = useCallback(async () => {
    if (!userId || !groupId) { setDetail(null); return; }
    const mine = ++seq.current;
    setDetailLoading(true);
    try {
      const month = period.mode === 'all' ? 'all' : period.month;
      const d = await api(`/groups/${groupId}?user_id=${userId}&month=${month}`);
      if (mine === seq.current) { setDetail(d); setError(''); }
    } catch (e) { if (mine === seq.current) { setDetail(null); setError(e.message); } }
    finally { if (mine === seq.current) setDetailLoading(false); }
  }, [userId, groupId, period]);

  useEffect(() => { if (groupId && userId) write(`divvy.group.${userId}`, groupId); loadDetail(); }, [loadDetail, groupId, userId]);

  const value = {
    mode, toggleMode, theme, users, defaultMonth, userId, setUserId,
    user: users.find((u) => u.id === userId) || null,
    groups, groupsLoading, groupId, setGroupId, group: groups.find((g) => g.id === groupId) || null,
    period, setPeriod, detail, detailLoading, error, setError, toast, setToast, notify,
    refresh: loadDetail,
    async createGroup(body) {
      const r = await post('/groups', { user_id: userId, ...body });
      await loadGroups(userId, r.id);
      notify('Group created');
      return r;
    },
    async addExpense(body) {
      await post(`/groups/${groupId}/expenses`, { user_id: userId, ...body });
      setPeriod((p) => ({ ...p, mode: 'all' }));
      await loadDetail();
      notify('Expense added');
    },
    async recordPayment(body) {
      await post(`/groups/${groupId}/payments`, { user_id: userId, ...body });
      await loadDetail();
      notify('Repayment recorded');
    },
  };

  return (
    <Ctx.Provider value={value}>
      <ThemeProvider theme={theme}><CssBaseline />{children}</ThemeProvider>
    </Ctx.Provider>
  );
}
