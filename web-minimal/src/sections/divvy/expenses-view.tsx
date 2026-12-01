import type { Expense } from 'src/divvy/types';

import { useMemo, useState } from 'react';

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

import { useDivvy } from 'src/divvy/store';
import { GroupGate } from 'src/divvy/group-gate';
import { money, shortDate, CATEGORIES } from 'src/divvy/format';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';
import { Scrollbar } from 'src/components/scrollbar';

// ----------------------------------------------------------------------

type SortKey = 'description' | 'date' | 'amount' | 'share';
const CAT_COLOR: Record<string, 'success' | 'warning' | 'info' | 'secondary' | 'primary' | 'default'> = {
  Groceries: 'success',
  Dining: 'warning',
  Utilities: 'info',
  Travel: 'secondary',
  Supplies: 'primary',
};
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
  const { userId, period, setPeriod } = useDivvy();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [sort, setSort] = useState<{ by: SortKey; dir: 'asc' | 'desc' }>({ by: 'date', dir: 'desc' });
  const [page, setPage] = useState(0);
  const [rpp, setRpp] = useState(10);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = expenses.filter(
      (e) => (cat === 'all' || e.category === cat) && `${e.description} ${e.category} ${e.payer}`.toLowerCase().includes(term)
    );
    const f = sort.dir === 'asc' ? 1 : -1;
    const key = sorters[sort.by];
    return [...list].sort((a, b) => (key(a) > key(b) ? f : key(a) < key(b) ? -f : 0));
  }, [expenses, q, cat, sort]);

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
          onChange={(_, v) => v && setPeriod((p) => ({ ...p, mode: v }))}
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
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.map((e) => (
                <TableRow key={e.id} hover>
                  <TableCell>
                    <Typography variant="subtitle2">{e.description || 'Expense'}</Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                      <Label color={CAT_COLOR[e.category] ?? 'default'}>{e.category || 'Other'}</Label>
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
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 10 }}>
                    <Typography variant="h6">No expenses found</Typography>
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {q || cat !== 'all'
                        ? 'No expenses match your filters.'
                        : period.mode === 'all'
                          ? 'No expenses yet. Add one to get started.'
                          : 'No expenses in this month. Choose All time to see other dates.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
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
    </Card>
  );
}
