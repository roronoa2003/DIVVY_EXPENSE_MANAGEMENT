'use client';

import { useState } from 'react';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import InputAdornment from '@mui/material/InputAdornment';

import { useDivvy } from '../store';
import { DialogShell } from './dialog-shell';
import { money, isValidAmount } from '../format';

// ----------------------------------------------------------------------

export function PaymentDialog({ onClose }: { onClose: () => void }) {
  const { detail, userId, recordPayment } = useDivvy();
  const balances = detail?.balances ?? [];
  const mine = Number(balances.find((b) => b.id === userId)?.balance || 0);
  const creditors = balances.filter((b) => b.id !== userId && Number(b.balance) > 0);
  const [payee, setPayee] = useState<number | ''>(creditors[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const owed = Number(creditors.find((c) => c.id === payee)?.balance || 0);
  const max = Math.round(Math.min(-mine, owed) * 100) / 100;

  if (mine >= 0 || !creditors.length) {
    return (
      <DialogShell title="Pay back" onClose={onClose} onSubmit={onClose} submitLabel="Close">
        <Alert severity="info">
          {mine > 0
            ? 'You are owed money in this group, so there is nothing to repay.'
            : 'You have no outstanding balance in this group.'}
        </Alert>
      </DialogShell>
    );
  }

  const amountOk = isValidAmount(amount) && Number(amount) <= max + 1e-9;
  const submit = async () => {
    if (payee === '') return;
    setBusy(true);
    setError('');
    try {
      await recordPayment({ payee_id: payee, amount: Number(amount).toFixed(2) });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <DialogShell
      title="Pay back"
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      error={error}
      submitLabel="Record repayment"
      submitDisabled={!amountOk || payee === ''}
    >
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        You owe the group {money(-mine)}. This records a demo repayment; no real money moves.
      </Typography>
      <TextField
        select
        label="Pay to"
        value={payee}
        onChange={(e) => {
          setPayee(Number(e.target.value));
          setAmount('');
        }}
      >
        {creditors.map((c) => (
          <MenuItem key={c.id} value={c.id}>
            {c.name} — is owed {money(c.balance)}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        autoFocus
        label="Amount"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        error={!!amount && !amountOk}
        helperText={amount && !amountOk ? `Enter an amount up to ${money(max)}` : `Up to ${money(max)}`}
        slotProps={{
          input: {
            startAdornment: <InputAdornment position="start">$</InputAdornment>,
            endAdornment: (
              <Button size="small" color="inherit" onClick={() => setAmount(max.toFixed(2))}>
                Max
              </Button>
            ),
          },
          htmlInput: { inputMode: 'decimal' },
        }}
      />
    </DialogShell>
  );
}
