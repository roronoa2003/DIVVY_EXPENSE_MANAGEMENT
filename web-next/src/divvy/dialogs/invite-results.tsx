'use client';

import { useState } from 'react';
import { m } from 'motion/react';

import Box from '@mui/material/Box';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Typography from '@mui/material/Typography';
import DialogTitle from '@mui/material/DialogTitle';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';

import { Label } from 'src/components/label';

import { initials } from '../format';
import { joinUrl, useDivvy } from '../store';

// ----------------------------------------------------------------------

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const STATUS = {
  added: { color: 'success', label: 'Added' },
  invited: { color: 'info', label: 'Invited' },
  already_member: { color: 'default', label: 'Already a member' },
} as const;

/** What happened to each email, with a copyable join link for people who still need to sign up. */
export function InviteResultsDialog() {
  const { inviteResults, setInviteResults, notify } = useDivvy();
  const [copied, setCopied] = useState('');
  if (!inviteResults) return null;
  const close = () => setInviteResults(null);
  const pending = inviteResults.filter((r) => r.token);

  const copy = async (email: string, token: string) => {
    if (await copyText(joinUrl(token))) {
      setCopied(email);
      notify('Join link copied', 'info');
    } else {
      notify('Copy failed — select the link and copy it manually', 'error');
    }
  };

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={close} aria-labelledby="invite-results-title">
      <DialogTitle id="invite-results-title">People added</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 1.5 }}>
        {pending.length > 0 && (
          <Alert severity="info">
            Divvy doesn’t send email yet. Share each join link with that person — it’s valid for 30 days.
          </Alert>
        )}
        {inviteResults.map((r, i) => (
          <Box
            key={r.email}
            component={m.div}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0, transition: { delay: 0.06 * i } }} sx={{ p: 1.5, gap: 1.5, display: 'flex', alignItems: 'center', borderRadius: 1.5, bgcolor: 'action.hover' }}>
            <Avatar sx={{ width: 36, height: 36, fontSize: 14 }}>{initials(r.name)}</Avatar>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography variant="subtitle2" noWrap>
                {r.email}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {r.status === 'already_member'
                  ? 'Already in this group'
                  : r.pending_signup
                    ? 'Joins when they sign up with this email'
                    : `${r.name} can see the group now`}
              </Typography>
            </Box>
            <Label color={STATUS[r.status].color}>{STATUS[r.status].label}</Label>
            {r.token && (
              <Button size="small" variant="outlined" color="inherit" onClick={() => copy(r.email, r.token!)}>
                {copied === r.email ? 'Copied' : 'Copy link'}
              </Button>
            )}
          </Box>
        ))}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button variant="contained" color="inherit" onClick={close}>
          Done
        </Button>
      </DialogActions>
    </Dialog>
  );
}
