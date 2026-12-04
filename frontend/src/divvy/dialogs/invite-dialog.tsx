'use client';

import { useState } from 'react';

import Typography from '@mui/material/Typography';

import { useDivvy } from '../store';
import { EmailInput } from './email-input';
import { DialogShell } from './dialog-shell';

// ----------------------------------------------------------------------

export function InviteDialog({ onClose }: { onClose: () => void }) {
  const { group, invite } = useDivvy();
  const [emails, setEmails] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!emails.length) {
      setError('Add at least one email address.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await invite(emails);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <DialogShell
      title={`Add people to ${group?.name ?? 'group'}`}
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      error={error}
      submitLabel="Add people"
      submitDisabled={!emails.length}
    >
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Type or paste email addresses. People who already use Divvy are added immediately. Everyone else is added as a
        pending member and gets a join link; when they sign up with that email they’re in.
      </Typography>
      <EmailInput value={emails} onChange={setEmails} />
    </DialogShell>
  );
}
