import { useMemo, useState } from 'react';
import { Autocomplete, Box, Button, Chip, InputAdornment, MenuItem, TextField, Typography } from '@mui/material';
import DialogShell from './DialogShell.jsx';
import { useApp } from '../AppContext.jsx';
import { CATEGORIES, equalSplit, isValidAmount, money, todayISO } from '../utils.js';

export default function ExpenseDialog({ onClose }) {
  const { detail, user, addExpense } = useApp();
  const members = detail.members;
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Other');
  const [date, setDate] = useState(todayISO());
  const [people, setPeople] = useState(members);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  const amountOk = isValidAmount(amount);
  const split = useMemo(() => (amountOk ? equalSplit(amount, people.map((p) => p.id)) : []), [amount, amountOk, people]);
  const problems = {
    description: !description.trim() ? 'Enter a description' : '',
    amount: !amountOk ? 'Enter a positive amount with up to two decimals' : '',
    people: !people.length ? 'Choose at least one person' : '',
    date: !date ? 'Choose a date' : '',
  };
  const invalid = Object.values(problems).some(Boolean);

  const submit = async () => {
    setTouched(true);
    if (invalid) return;
    setBusy(true); setError('');
    try {
      await addExpense({ description: description.trim(), amount: Number(amount).toFixed(2), category, date, participants: people.map((p) => p.id) });
      onClose();
    } catch (e) { setError(e.message); setBusy(false); }
  };

  return (
    <DialogShell title="Add expense" onClose={onClose} onSubmit={submit} busy={busy} error={error} submitLabel="Save expense">
      <Typography variant="body2" color="text.secondary">Paid by <b>{user?.name}</b>. The amount is split equally between the people you choose.</Typography>
      <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} autoFocus required
        error={touched && !!problems.description} helperText={touched && problems.description} slotProps={{ htmlInput: { maxLength: 255 } }} />
      <Box sx={{ display: 'grid', gridTemplateColumns: { sm: '1fr 1fr' }, gap: 2 }}>
        <TextField label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} required
          error={touched && !!problems.amount} helperText={touched && problems.amount}
          slotProps={{ input: { startAdornment: <InputAdornment position="start">$</InputAdornment> }, htmlInput: { inputMode: 'decimal' } }} />
        <TextField select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
      </Box>
      <TextField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} error={touched && !!problems.date} />
      <Autocomplete multiple disableCloseOnSelect options={members} value={people} onChange={(_, v) => setPeople(v)}
        getOptionLabel={(o) => o.name} isOptionEqualToValue={(a, b) => a.id === b.id}
        renderValue={(v, getProps) => v.map((o, i) => { const { key, ...p } = getProps({ index: i }); return <Chip key={key} size="small" label={o.name} {...p} />; })}
        renderInput={(params) => <TextField {...params} label="Split between" error={touched && !!problems.people} helperText={touched && problems.people} />} />
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button size="small" onClick={() => setPeople(members)}>Everyone</Button>
        <Button size="small" onClick={() => setPeople([])}>Clear</Button>
      </Box>
      {split.length > 0 && (
        <Box sx={{ bgcolor: 'action.hover', borderRadius: 2, p: 1.5, maxHeight: 140, overflowY: 'auto' }} aria-label="Split preview">
          {split.map((s) => <Box key={s.id} sx={{ display: 'flex', justifyContent: 'space-between' }}><Typography variant="body2">{members.find((m) => m.id === s.id)?.name}</Typography><Typography variant="body2" fontWeight={600}>{money(s.share)}</Typography></Box>)}
        </Box>
      )}
    </DialogShell>
  );
}
