'use client';

import { useMemo, useState } from 'react';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Autocomplete from '@mui/material/Autocomplete';
import InputAdornment from '@mui/material/InputAdornment';

import { useDivvy } from '../store';
import { DialogShell } from './dialog-shell';
import { money, todayISO, CATEGORIES, equalSplit, isValidAmount } from '../format';

import type { Member } from '../types';

// ----------------------------------------------------------------------

export function ExpenseDialog({ onClose }: { onClose: () => void }) {
  const { detail, me, addExpense } = useDivvy();
  const members = detail?.members ?? [];
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Other');
  const [date, setDate] = useState(todayISO());
  const [people, setPeople] = useState<Member[]>(members);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  const amountOk = isValidAmount(amount);
  const split = useMemo(
    () => (amountOk ? equalSplit(amount, people.map((p) => p.id)) : []),
    [amount, amountOk, people]
  );
  const problems = {
    description: description.trim() ? '' : 'Enter a description',
    amount: amountOk ? '' : 'Enter a positive amount with up to two decimals',
    people: people.length ? '' : 'Choose at least one person',
    date: date ? '' : 'Choose a date',
  };
  const invalid = Object.values(problems).some(Boolean);

  const submit = async () => {
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    setError('');
    try {
      await addExpense({
        description: description.trim(),
        amount: Number(amount).toFixed(2),
        category,
        date,
        participants: people.map((p) => p.id),
      });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <DialogShell title="Add expense" onClose={onClose} onSubmit={submit} busy={busy} error={error} submitLabel="Save expense">
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Paid by <b>{me.name}</b> (you). The amount is split equally between the people you choose.
      </Typography>

      <TextField
        autoFocus
        required
        label="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        error={touched && !!problems.description}
        helperText={touched && problems.description}
        slotProps={{ htmlInput: { maxLength: 255 } }}
      />

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { sm: '1fr 1fr' } }}>
        <TextField
          required
          label="Amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={touched && !!problems.amount}
          helperText={touched && problems.amount}
          slotProps={{
            input: { startAdornment: <InputAdornment position="start">$</InputAdornment> },
            htmlInput: { inputMode: 'decimal' },
          }}
        />
        <TextField select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => (
            <MenuItem key={c} value={c}>
              {c}
            </MenuItem>
          ))}
        </TextField>
      </Box>

      <TextField
        label="Date"
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        error={touched && !!problems.date}
        slotProps={{ inputLabel: { shrink: true } }}
      />

      <Autocomplete
        multiple
        disableCloseOnSelect
        options={members}
        value={people}
        onChange={(_, v) => setPeople(v)}
        getOptionLabel={(o) => o.name}
        isOptionEqualToValue={(a, b) => a.id === b.id}
        renderTags={(v, getItemProps) =>
          v.map((o, i) => {
            const { key, ...p } = getItemProps({ index: i });
            return <Chip key={key} size="small" label={o.name} {...p} />;
          })
        }
        renderInput={(params) => (
          <TextField {...params} label="Split between" error={touched && !!problems.people} helperText={touched && problems.people} />
        )}
      />

      <Box sx={{ display: 'flex', gap: 1, mt: -1.5 }}>
        <Button size="small" color="inherit" onClick={() => setPeople(members)}>
          Everyone
        </Button>
        <Button size="small" color="inherit" onClick={() => setPeople([])}>
          Clear
        </Button>
      </Box>

      {split.length > 0 && (
        <Box aria-label="Split preview" sx={{ bgcolor: 'action.hover', borderRadius: 1.5, p: 1.5, maxHeight: 140, overflowY: 'auto' }}>
          {split.map((s) => (
            <Box key={s.id} sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="body2">{members.find((m) => m.id === s.id)?.name}</Typography>
              <Typography variant="subtitle2">{money(s.share)}</Typography>
            </Box>
          ))}
        </Box>
      )}
    </DialogShell>
  );
}
