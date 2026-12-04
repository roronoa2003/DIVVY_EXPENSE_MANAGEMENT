import { Card, CardContent, Grid, Skeleton, Typography, Box } from '@mui/material';
import PaidIcon from '@mui/icons-material/Paid';
import PieChartIcon from '@mui/icons-material/PieChart';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import { money } from '../utils.js';

function Stat({ icon, label, value, caption, color = 'primary.main', loading }) {
  return (
    <Card sx={{ height: '100%' }}>
      <CardContent sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
        <Box sx={{ color, bgcolor: 'action.hover', p: 1.25, borderRadius: 2, display: 'flex' }}>{icon}</Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" color="text.secondary">{label}</Typography>
          {loading ? <Skeleton width={110} height={40} /> : <Typography variant="h5" data-testid={`stat-${label}`} sx={{ color }}>{value}</Typography>}
          {loading ? <Skeleton width={150} /> : <Typography variant="caption" color="text.secondary">{caption}</Typography>}
        </Box>
      </CardContent>
    </Card>
  );
}

export default function StatCards({ detail, userId, loading, allTime }) {
  const s = detail?.summary;
  const bal = Number(detail?.balances.find((p) => p.id === userId)?.balance || 0);
  const scope = allTime ? 'across all dates' : 'in the selected month';
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, sm: 6, lg: 3 }}><Stat loading={loading || !s} icon={<PaidIcon />} label="Group spend" value={money(s?.total)} caption={`${s?.count ?? 0} expense${s?.count === 1 ? '' : 's'} ${scope}`} /></Grid>
      <Grid size={{ xs: 12, sm: 6, lg: 3 }}><Stat loading={loading || !s} icon={<PieChartIcon />} label="Your share" value={money(s?.your_share)} caption="Your portion of the above" color="secondary.main" /></Grid>
      <Grid size={{ xs: 12, sm: 6, lg: 3 }}><Stat loading={loading || !s} icon={<AccountBalanceWalletIcon />} label={bal > 0 ? 'You are owed' : bal < 0 ? 'You owe' : 'Balance'} value={bal === 0 ? 'Settled' : money(Math.abs(bal))} caption="All-time, after completed repayments" color={bal > 0 ? 'success.main' : bal < 0 ? 'error.main' : 'text.primary'} /></Grid>
      <Grid size={{ xs: 12, sm: 6, lg: 3 }}><Stat loading={loading || !s} icon={<ReceiptLongIcon />} label="Budgets tracked" value={detail?.budgets.length ?? 0} caption={`${detail?.members.length ?? 0} members in group`} color="warning.main" /></Grid>
    </Grid>
  );
}
