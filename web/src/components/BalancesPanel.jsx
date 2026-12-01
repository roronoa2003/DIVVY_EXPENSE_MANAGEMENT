import { Avatar, Box, Button, Chip, Divider, Grid, List, ListItem, ListItemAvatar, ListItemText, Stack, Typography, Table, TableHead, TableRow, TableCell, TableBody } from '@mui/material';
import { useApp } from '../AppContext.jsx';
import { initials, money, shortDate } from '../utils.js';

const STATUS = { completed: 'success', pending: 'warning', rejected: 'error' };

export default function BalancesPanel({ onPay }) {
  const { detail, userId } = useApp();
  const max = Math.max(1, ...detail.balances.map((b) => Math.abs(Number(b.balance))));
  const mine = Number(detail.balances.find((b) => b.id === userId)?.balance || 0);
  return (
    <Grid container spacing={4}>
      <Grid size={{ xs: 12, lg: 6 }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="h6">Net balances</Typography>
          {mine < 0 && <Button size="small" variant="contained" onClick={onPay}>Pay back</Button>}
        </Stack>
        <Typography variant="body2" color="text.secondary">Positive means owed money; negative means owes the group. Only completed repayments count.</Typography>
        <List>
          {detail.balances.map((p) => {
            const v = Number(p.balance);
            return (
              <ListItem key={p.id} divider disableGutters secondaryAction={
                <Box sx={{ textAlign: 'right' }}>
                  <Typography fontWeight={700} color={v > 0 ? 'success.main' : v < 0 ? 'error.main' : 'text.primary'}>{money(Math.abs(v))}</Typography>
                  <Typography variant="caption" color="text.secondary">{v > 0 ? 'is owed' : v < 0 ? 'owes the group' : 'settled up'}</Typography>
                </Box>}>
                <ListItemAvatar><Avatar sx={{ bgcolor: p.id === userId ? 'primary.main' : undefined }}>{initials(p.name)}</Avatar></ListItemAvatar>
                <ListItemText sx={{ pr: 14 }} primary={`${p.name}${p.id === userId ? ' (you)' : ''}`} secondary={
                  <Box component="span" sx={{ display: 'block', height: 6, borderRadius: 3, bgcolor: 'action.hover', mt: 0.75 }}>
                    <Box component="span" sx={{ display: 'block', height: 6, borderRadius: 3, width: `${(Math.abs(v) / max) * 100}%`, bgcolor: v >= 0 ? 'success.main' : 'error.main' }} />
                  </Box>} />
              </ListItem>
            );
          })}
        </List>
      </Grid>
      <Grid size={{ xs: 12, lg: 6 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>Repayment history</Typography>
        {detail.payments.length === 0 ? <Typography color="text.secondary">No repayments yet.</Typography> : (
          <Table size="small" aria-label="Repayment history">
            <TableHead><TableRow><TableCell>From → To</TableCell><TableCell>Date</TableCell><TableCell>Status</TableCell><TableCell align="right">Amount</TableCell></TableRow></TableHead>
            <TableBody>
              {detail.payments.slice(0, 25).map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.payer || 'Former member'} → {p.payee || 'Former member'}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{shortDate(p.date)}</TableCell>
                  <TableCell><Chip size="small" label={p.status} color={STATUS[p.status] || 'default'} variant="outlined" /></TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600 }}>{money(p.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {detail.payments.length > 25 && <Typography variant="caption" color="text.secondary">Showing latest 25 of {detail.payments.length}.</Typography>}
      </Grid>
    </Grid>
  );
}
