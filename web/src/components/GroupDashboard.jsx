import { useState } from 'react';
import { Avatar, AvatarGroup, Badge, Box, Button, Chip, LinearProgress, Paper, Stack, Tab, Tabs, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import PaymentsIcon from '@mui/icons-material/Payments';
import RefreshIcon from '@mui/icons-material/Refresh';
import { useApp } from '../AppContext.jsx';
import { initials } from '../utils.js';
import StatCards from './StatCards.jsx';
import ExpensesPanel from './ExpensesPanel.jsx';
import BalancesPanel from './BalancesPanel.jsx';
import BudgetsPanel from './BudgetsPanel.jsx';
import MembersPanel from './MembersPanel.jsx';
import ExpenseDialog from './ExpenseDialog.jsx';
import PaymentDialog from './PaymentDialog.jsx';

export default function GroupDashboard() {
  const { group, detail, detailLoading, userId, period, refresh } = useApp();
  const [tab, setTab] = useState('expenses');
  const [dialog, setDialog] = useState(null);
  const ready = !!detail;

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ justifyContent: 'space-between', alignItems: { md: 'center' }, mb: 3 }}>
        <Box>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Typography variant="h4" component="h1">{group.name}</Typography>
            <Chip label={group.type} size="small" sx={{ textTransform: 'capitalize' }} />
          </Stack>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mt: 1 }}>
            <AvatarGroup max={5} sx={{ '& .MuiAvatar-root': { width: 28, height: 28, fontSize: 12 } }}>
              {(detail?.members || []).map((m) => <Tooltip key={m.id} title={m.name}><Avatar>{initials(m.name)}</Avatar></Tooltip>)}
            </AvatarGroup>
            <Typography color="text.secondary" variant="body2">{group.members} members</Typography>
          </Stack>
        </Box>
        <Stack direction="row" spacing={1}>
          <Tooltip title="Reload"><span><Button variant="outlined" color="inherit" onClick={refresh} disabled={detailLoading} aria-label="Reload data"><RefreshIcon /></Button></span></Tooltip>
          <Button variant="outlined" startIcon={<PaymentsIcon />} disabled={!ready} onClick={() => setDialog('payment')}>Pay back</Button>
          <Button variant="contained" startIcon={<AddIcon />} disabled={!ready} onClick={() => setDialog('expense')}>Add expense</Button>
        </Stack>
      </Stack>

      <StatCards detail={detail} userId={userId} loading={detailLoading && !ready} allTime={period.mode === 'all'} />

      <Paper variant="outlined" sx={{ mt: 3, overflow: 'hidden' }}>
        {detailLoading && <LinearProgress />}
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: 1, borderColor: 'divider', px: 1 }} variant="scrollable">
          <Tab value="expenses" label={<Badge color="primary" badgeContent={detail?.summary.count} max={9999} sx={{ '& .MuiBadge-badge': { right: -14 } }}>Expenses</Badge>} sx={{ pr: 4 }} />
          <Tab value="balances" label="Balances" />
          <Tab value="budgets" label="Budgets" />
          <Tab value="members" label="Members" />
        </Tabs>
        <Box sx={{ p: { xs: 1.5, md: 3 } }} role="tabpanel">
          {tab === 'expenses' && <ExpensesPanel />}
          {tab === 'balances' && ready && <BalancesPanel onPay={() => setDialog('payment')} />}
          {tab === 'budgets' && ready && <BudgetsPanel />}
          {tab === 'members' && ready && <MembersPanel />}
        </Box>
      </Paper>

      {dialog === 'expense' && <ExpenseDialog open onClose={() => setDialog(null)} />}
      {dialog === 'payment' && <PaymentDialog open onClose={() => setDialog(null)} />}
    </Box>
  );
}
