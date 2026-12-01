import { useState } from 'react';
import { Alert, Button, InputAdornment, MenuItem, TextField, Typography } from '@mui/material';
import DialogShell from './DialogShell.jsx';
import { useApp } from '../AppContext.jsx';
import { isValidAmount, money } from '../utils.js';

export default function PaymentDialog({ onClose }) {
  const { detail, userId, recordPayment } = useApp();
  const mine = Number(detail.balances.find((b) => b.id === userId)?.balance || 0);
  const creditors = detail.balances.filter((b) => b.id !== userId && Number(b.balance) > 0);
  const [payee, setPayee] = useState(creditors[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const owed = Number(creditors.find((c) => c.id === payee)?.balance || 0);
  const max = Math.round(Math.min(-mine, owed) * 100) / 100;

  if (mine >= 0 || !creditors.length) {
    return (
      <DialogShell title="Pay back" onClose={onClose} onSubmit={onClose} submitLabel="Close">
        <Alert severity="info">{mine > 0 ? 'You are owed money in this group, so there is nothing to repay.' : 'You have no outstanding balance in this group.'}</Alert>
      </DialogShell>
    );
  }
  const amountOk = isValidAmount(amount) && Number(amount) <= max + 1e-9;
  const submit = async () => {
    setBusy(true); setError('');
    try { await recordPayment({ payee_id: payee, amount: Number(amount).toFixed(2) }); onClose(); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <DialogShell title="Pay back" onClose={onClose} onSubmit={submit} busy={busy} error={error} submitLabel="Record repayment" submitDisabled={!amountOk || !payee}>
      <Typography variant="body2" color="text.secondary">You owe the group {money(-mine)}. This records a demo repayment; no real money moves.</Typography>
      <TextField select label="Pay to" value={payee} onChange={(e) => { setPayee(e.target.value); setAmount(''); }}>
        {creditors.map((c) => <MenuItem key={c.id} value={c.id}>{c.name} — is owed {money(c.balance)}</MenuItem>)}
      </TextField>
      <TextField label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus
        error={!!amount && !amountOk} helperText={amount && !amountOk ? `Enter an amount up to ${money(max)}` : `Up to ${money(max)}`}
        slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment>, endAdornment: <Button size="small" onClick={() => setAmount(max.toFixed(2))}>Max</Button> }, htmlInput: { inputMode: 'decimal' } }} />
    </DialogShell>
  );
}
