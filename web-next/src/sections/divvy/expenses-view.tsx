'use client';

import type { Expense } from 'src/divvy/types';

import { useMemo, useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Alert from '@mui/material/Alert';
import Table from '@mui/material/Table';
import MenuItem from '@mui/material/MenuItem';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import TableHead from '@mui/material/TableHead';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import Typography from '@mui/material/Typography';
import ToggleButton from '@mui/material/ToggleButton';
import OutlinedInput from '@mui/material/OutlinedInput';
import TableContainer from '@mui/material/TableContainer';
import InputAdornment from '@mui/material/InputAdornment';
import TableSortLabel from '@mui/material/TableSortLabel';
import TablePagination from '@mui/material/TablePagination';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import IconButton from '@mui/material/IconButton';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';

import { useSearchParams } from 'src/routes/hooks';

import { api, post } from 'src/divvy/api';
import { useDivvy } from 'src/divvy/store';
import { MotionRow, MotionTableBody } from 'src/fx/motion-kit';
import { GroupGate } from 'src/divvy/group-gate';
import { money, shortDate, CATEGORIES, categoryColor } from 'src/divvy/format';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';
import { Scrollbar } from 'src/components/scrollbar';

// ----------------------------------------------------------------------

type SortKey = 'description' | 'date' | 'amount' | 'share';
const monthLabel = (m: string) =>
  /^\d{4}-\d{2}$/.test(m) ? new Date(`${m}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : m;

/** Columns shown only from the md breakpoint up. */
const WIDE = { display: { xs: 'none', md: 'table-cell' } } as const;

const sorters: Record<SortKey, (e: Expense) => string | number> = {
  description: (e) => e.description.toLowerCase(),
  date: (e) => e.date + String(e.id).padStart(10, '0'),
  amount: (e) => Number(e.amount),
  share: (e) => Number(e.your_share),
};

export function ExpensesView() {
  return <GroupGate title="Expenses">{(d) => <ExpenseTable expenses={d.expenses} count={d.summary.count} />}</GroupGate>;
}

function ExpenseTable({ expenses, count }: { expenses: Expense[]; count: number }) {
  const { userId, groupId, period, setPeriod, refresh, notify } = useDivvy();
  const [q, setQ] = useState('');
  // Keyword search runs in SQL (LIKE on description, category, payer and receipt items), so it also
  // finds older expenses that are not in the 100 rows loaded for the table.
  const [found, setFound] = useState<Expense[] | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [removing, setRemoving] = useState<Expense | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2 || !groupId) {
      setFound(null);
      return undefined;
    }
    let live = true;
    const timer = setTimeout(() => {
      api<Expense[]>(`/groups/${groupId}/search?q=${encodeURIComponent(term)}`)
        .then((list) => live && setFound(list))
        .catch(() => live && setFound(null)); // fall back to filtering the loaded rows
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, groupId, version]);
  const params = useSearchParams();
  const fromLink = params?.get('category');
  const [cat, setCat] = useState(fromLink && (CATEGORIES as readonly string[]).includes(fromLink) ? fromLink : 'all');
  const [sort, setSort] = useState<{ by: SortKey; dir: 'asc' | 'desc' }>({ by: 'date', dir: 'desc' });
  const [page, setPage] = useState(0);
  const [rpp, setRpp] = useState(10);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (found ?? expenses).filter(
      (e) => (cat === 'all' || e.category === cat) && (found || `${e.description} ${e.category} ${e.payer}`.toLowerCase().includes(term))
    );
    const f = sort.dir === 'asc' ? 1 : -1;
    const key = sorters[sort.by];
    return [...list].sort((a, b) => (key(a) > key(b) ? f : key(a) < key(b) ? -f : 0));
  }, [expenses, found, q, cat, sort]);

  const onSort = (by: SortKey) => {
    setSort((s) => ({ by, dir: s.by === by && s.dir === 'desc' ? 'asc' : 'desc' }));
    setPage(0);
  };
  // On phones only Expense + Amount columns show; the rest moves under the description.
  const head = (by: SortKey, label: string, align: 'left' | 'right' = 'left', wideOnly = false) => (
    <TableCell align={align} sortDirection={sort.by === by ? sort.dir : false} sx={wideOnly ? WIDE : undefined}>
      <TableSortLabel hideSortIcon active={sort.by === by} direction={sort.by === by ? sort.dir : 'asc'} onClick={() => onSort(by)}>
        {label}
      </TableSortLabel>
    </TableCell>
  );
  const visible = rows.slice(page * rpp, page * rpp + rpp);

  return (
    <Card>
      <Box sx={{ p: 2.5, display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
        <OutlinedInput
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          placeholder="Search description, category or payer…"
          inputProps={{ 'aria-label': 'Search expenses' }}
          startAdornment={
            <InputAdornment position="start">
              <Iconify width={20} icon="eva:search-fill" sx={{ color: 'text.disabled' }} />
            </InputAdornment>
          }
          sx={{ flex: '1 1 280px', maxWidth: 380 }}
        />
        <TextField
          select
          size="small"
          label="Category"
          value={cat}
          onChange={(e) => {
            setCat(e.target.value);
            setPage(0);
          }}
          sx={{ minWidth: 170 }}
        >
          <MenuItem value="all">All categories</MenuItem>
          {CATEGORIES.map((c) => (
            <MenuItem key={c} value={c}>
              {c}
            </MenuItem>
          ))}
        </TextField>
        <Box sx={{ flexGrow: 1 }} />
        <ToggleButtonGroup
          size="small"
          exclusive
          value={period.mode}
          onChange={(_, v) => {
            if (!v) return;
            // Switching from All time → Month: start at the month of the newest expense (where the data is),
            // not today's calendar month, which may have little or nothing in it.
            const latest = period.mode === 'all' ? expenses[0]?.date?.slice(0, 7) : undefined;
            setPeriod((p) => ({ ...p, mode: v, month: v === 'month' && latest ? latest : p.month }));
          }}
          aria-label="Period"
        >
          <ToggleButton value="all">All time</ToggleButton>
          <ToggleButton value="month">Month</ToggleButton>
        </ToggleButtonGroup>
        {period.mode === 'month' && (
          <TextField
            size="small"
            type="month"
            value={period.month}
            onChange={(e) => e.target.value && setPeriod((p) => ({ ...p, month: e.target.value }))}
            slotProps={{ htmlInput: { 'aria-label': 'Month' } }}
          />
        )}
      </Box>

      {period.mode === 'month' && (
        <Alert
          severity="info"
          sx={{ mx: 2.5, mb: 2 }}
          action={
            <Button color="inherit" size="small" onClick={() => setPeriod((p) => ({ ...p, mode: 'all' }))}>
              Show all time
            </Button>
          }
        >
          Showing only <b>{monthLabel(period.month)}</b> — {count} expense{count === 1 ? '' : 's'}. Older expenses are under All time.
        </Alert>
      )}

      {count > expenses.length && (
        <Alert severity="info" sx={{ mx: 2.5, mb: 2 }}>
          Showing the latest {expenses.length} of {count} expenses. Summary totals include all of them.
        </Alert>
      )}

      <Scrollbar>
        <TableContainer sx={{ overflow: 'unset' }}>
          <Table sx={{ minWidth: { md: 760 } }} aria-label="Expenses">
            <TableHead>
              <TableRow>
                {head('description', 'Expense')}
                <TableCell sx={WIDE}>Paid by</TableCell>
                {head('date', 'Date', 'left', true)}
                {head('amount', 'Amount', 'right')}
                {head('share', 'Your share', 'right', true)}
                <TableCell align="right" sx={{ width: 96 }} />
              </TableRow>
            </TableHead>
            <MotionTableBody animateKey={`${page}-${rpp}-${sort.by}-${sort.dir}-${q}-${cat}-${period.mode}`}>
              {visible.map((e) => (
                <MotionRow key={e.id} hover>
                  <TableCell>
                    <Typography variant="subtitle2">{e.description || 'Expense'}</Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                      <Label color={categoryColor(e.category)}>{e.category || 'Other'}</Label>
                      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                        {e.participants} {e.participants === 1 ? 'person' : 'people'}
                      </Typography>
                    </Box>
                    <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mt: 0.5, display: { md: 'none' } }}>
                      {shortDate(e.date)} · paid by {e.payer_id === userId ? 'you' : (e.payer ?? 'former member')}
                    </Typography>
                  </TableCell>
                  <TableCell sx={WIDE}>{e.payer_id === userId ? <Label color="primary">You</Label> : (e.payer ?? 'Former member')}</TableCell>
                  <TableCell sx={{ ...WIDE, whiteSpace: 'nowrap' }}>{shortDate(e.date)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'fontWeightBold', whiteSpace: 'nowrap', verticalAlign: 'top', pt: { xs: 2.25, md: 2 } }}>
                    {money(e.amount)}
                    <Typography variant="caption" component="div" sx={{ color: 'text.secondary', fontWeight: 400, display: { md: 'none' } }}>
                      you {money(e.your_share)}
                    </Typography>
                  </TableCell>
                  <TableCell align="right" sx={{ ...WIDE, whiteSpace: 'nowrap' }}>
                    {money(e.your_share)}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                    {e.payer_id === userId && (
                      <>
                        <IconButton size="small" aria-label={`Edit ${e.description}`} onClick={() => setEditing(e)}>
                          <Iconify width={18} icon="solar:pen-bold" />
                        </IconButton>
                        <IconButton size="small" color="error" aria-label={`Delete ${e.description}`} onClick={() => setRemoving(e)}>
                          <Iconify width={18} icon="solar:trash-bin-trash-bold" />
                        </IconButton>
                      </>
                    )}
                  </TableCell>
                </MotionRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 10 }}>
                    <Typography variant="h6">No expenses found</Typography>
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {q || cat !== 'all'
                        ? 'No expenses match your filters.'
                        : period.mode === 'all'
                          ? 'No expenses yet. Add one to get started.'
                          : 'No expenses in this month — try another month, or switch to All time above.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
            </MotionTableBody>
          </Table>
        </TableContainer>
      </Scrollbar>

      <TablePagination
        component="div"
        count={rows.length}
        page={page}
        onPageChange={(_, p) => setPage(p)}
        rowsPerPage={rpp}
        rowsPerPageOptions={[10, 25, 50]}
        onRowsPerPageChange={(e) => {
          setRpp(Number(e.target.value));
          setPage(0);
        }}
      />

      <EditExpenseDialog
        expense={editing}
        onClose={() => setEditing(null)}
        onSave={async (body) => {
          await post(`/groups/${groupId}/expenses/${editing!.id}/update`, body);
          setEditing(null);
          setVersion((v) => v + 1);
          await refresh();
          notify('Expense updated.');
        }}
      />
      <Dialog open={!!removing} onClose={() => setRemoving(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete this expense?</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            “{removing?.description}” ({money(removing?.amount ?? 0)}) will be removed for everyone in the group, along with its split and any scanned receipt.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={async () => {
              try {
                await post(`/groups/${groupId}/expenses/${removing!.id}/delete`, {});
                setRemoving(null);
                setVersion((v) => v + 1);
                await refresh();
                notify('Expense deleted.');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Could not delete the expense.', 'error');
              }
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}

function EditExpenseDialog({
  expense,
  onClose,
  onSave,
}: {
  expense: Expense | null;
  onClose: () => void;
  onSave: (body: { description: string; amount: string; category: string }) => Promise<void>;
}) {
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (expense) {
      setDescription(expense.description);
      setAmount(Number(expense.amount).toFixed(2));
      setCategory(expense.category && (CATEGORIES as readonly string[]).includes(expense.category) ? expense.category : 'Other');
      setError('');
    }
  }, [expense]);

  const save = async () => {
    try {
      await onSave({ description, amount, category });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the expense.');
    }
  };

  return (
    <Dialog open={!!expense} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Edit expense</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} fullWidth />
        <TextField label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} fullWidth />
        <TextField select label="Category" value={category} onChange={(e) => setCategory(e.target.value)} fullWidth>
          {CATEGORIES.map((c) => (
            <MenuItem key={c} value={c}>
              {c}
            </MenuItem>
          ))}
        </TextField>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Changing the amount re-splits it equally between the same people.
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
