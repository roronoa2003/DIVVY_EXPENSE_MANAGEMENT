import { useMemo, useState } from 'react';
import { Box, Chip, InputAdornment, MenuItem, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TableSortLabel, TextField, ToggleButton, ToggleButtonGroup, Typography, Alert, Skeleton } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { useApp } from '../AppContext.jsx';
import { CATEGORIES, money, shortDate } from '../utils.js';

const CAT_COLOR = { Groceries: 'success', Dining: 'warning', Utilities: 'info', Travel: 'secondary', Supplies: 'primary', Other: 'default' };

export default function ExpensesPanel() {
  const { detail, detailLoading, userId, period, setPeriod } = useApp();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [sort, setSort] = useState({ by: 'date', dir: 'desc' });
  const [page, setPage] = useState(0);
  const [rpp, setRpp] = useState(10);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (detail?.expenses || []).filter((e) =>
      (cat === 'all' || e.category === cat) && `${e.description} ${e.category} ${e.payer}`.toLowerCase().includes(term));
    const f = sort.dir === 'asc' ? 1 : -1;
    const key = { date: (e) => e.date + String(e.id).padStart(10, '0'), amount: (e) => Number(e.amount), share: (e) => Number(e.your_share), description: (e) => e.description.toLowerCase() }[sort.by];
    return [...list].sort((a, b) => (key(a) > key(b) ? f : key(a) < key(b) ? -f : 0));
  }, [detail, q, cat, sort]);

  const sortBy = (by) => { setSort((s) => ({ by, dir: s.by === by && s.dir === 'desc' ? 'asc' : 'desc' })); setPage(0); };
  const head = (by, label, align) => (
    <TableCell align={align} sortDirection={sort.by === by ? sort.dir : false}>
      <TableSortLabel active={sort.by === by} direction={sort.by === by ? sort.dir : 'desc'} onClick={() => sortBy(by)}>{label}</TableSortLabel>
    </TableCell>
  );
  const visible = rows.slice(page * rpp, page * rpp + rpp);
  const limited = detail && detail.summary.count > detail.expenses.length;

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2, alignItems: { md: 'center' } }}>
        <TextField placeholder="Search description, category or payer" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} sx={{ flexGrow: 1, maxWidth: { md: 380 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': 'Search expenses' } }} />
        <TextField select label="Category" value={cat} onChange={(e) => { setCat(e.target.value); setPage(0); }} sx={{ minWidth: 150 }}>
          <MenuItem value="all">All categories</MenuItem>
          {CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
        <Box sx={{ flexGrow: 1 }} />
        <ToggleButtonGroup size="small" exclusive value={period.mode} onChange={(_, v) => v && setPeriod((p) => ({ ...p, mode: v }))} aria-label="Period">
          <ToggleButton value="all">All time</ToggleButton>
          <ToggleButton value="month">Month</ToggleButton>
        </ToggleButtonGroup>
        {period.mode === 'month' && (
          <TextField type="month" value={period.month} onChange={(e) => e.target.value && setPeriod((p) => ({ ...p, month: e.target.value }))} slotProps={{ htmlInput: { 'aria-label': 'Month' } }} />
        )}
      </Stack>
      {limited && <Alert severity="info" sx={{ mb: 2 }}>Showing the latest {detail.expenses.length} of {detail.summary.count} expenses. Summary totals include all of them.</Alert>}
      <TableContainer>
        <Table size="medium" aria-label="Expenses">
          <TableHead>
            <TableRow>
              {head('description', 'Expense')}
              <TableCell>Paid by</TableCell>
              {head('date', 'Date')}
              {head('amount', 'Amount', 'right')}
              {head('share', 'Your share', 'right')}
            </TableRow>
          </TableHead>
          <TableBody>
            {!detail && detailLoading && [0, 1, 2, 3, 4].map((i) => <TableRow key={i}><TableCell colSpan={5}><Skeleton height={32} /></TableCell></TableRow>)}
            {visible.map((e) => (
              <TableRow key={e.id} hover>
                <TableCell>
                  <Typography fontWeight={600}>{e.description || 'Expense'}</Typography>
                  <Stack direction="row" spacing={1} sx={{ mt: 0.5, alignItems: 'center' }}>
                    <Chip size="small" label={e.category || 'Other'} color={CAT_COLOR[e.category] || 'default'} variant="outlined" />
                    <Typography variant="caption" color="text.secondary">{e.participants} {e.participants === 1 ? 'person' : 'people'}</Typography>
                  </Stack>
                </TableCell>
                <TableCell>{e.payer_id === userId ? <Chip size="small" color="primary" label="You" /> : e.payer || 'Former member'}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{shortDate(e.date)}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>{money(e.amount)}</TableCell>
                <TableCell align="right">{money(e.your_share)}</TableCell>
              </TableRow>
            ))}
            {detail && rows.length === 0 && (
              <TableRow><TableCell colSpan={5} align="center" sx={{ py: 6, color: 'text.secondary' }}>
                {q || cat !== 'all' ? 'No expenses match your filters.' : period.mode === 'all' ? 'No expenses yet. Add one to get started.' : 'No expenses in this month. Choose All time to see other dates.'}
              </TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <TablePagination component="div" count={rows.length} page={page} onPageChange={(_, p) => setPage(p)} rowsPerPage={rpp} rowsPerPageOptions={[10, 25, 50]} onRowsPerPageChange={(e) => { setRpp(Number(e.target.value)); setPage(0); }} />
    </Box>
  );
}
