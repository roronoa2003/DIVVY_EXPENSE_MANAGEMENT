'use client';

import { useState } from 'react';

import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { useDivvy } from '../store';
import { GROUP_TYPES } from '../format';
import { EmailInput } from './email-input';
import { DialogShell } from './dialog-shell';

// ----------------------------------------------------------------------

export function GroupDialog({ onClose }: { onClose: () => void }) {
  const { createGroup } = useDivvy();
  const [name, setName] = useState('');
  const [type, setType] = useState('friends');
  const [emails, setEmails] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  const nameErr = !name.trim() ? 'Enter a group name' : name.trim().length > 100 ? 'Maximum 100 characters' : '';

  const submit = async () => {
    setTouched(true);
    if (nameErr) return;
    setBusy(true);
    setError('');
    try {
      await createGroup({ name: name.trim(), type, emails });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <DialogShell title="Create group" onClose={onClose} onSubmit={submit} busy={busy} error={error} submitLabel="Create group">
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        You’ll be the group admin. Add people by email now or later from the Members page.
      </Typography>
      <TextField
        autoFocus
        required
        label="Group name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={touched && !!nameErr}
        helperText={touched && nameErr}
      />
      <TextField select label="Type" value={type} onChange={(e) => setType(e.target.value)}>
        {GROUP_TYPES.map((t) => (
          <MenuItem key={t} value={t} sx={{ textTransform: 'capitalize' }}>
            {t}
          </MenuItem>
        ))}
      </TextField>
      <EmailInput
        value={emails}
        onChange={setEmails}
        label="Add people by email (optional)"
        helperText="People with an account join right away; others get a link to sign up."
      />
    </DialogShell>
  );
}
