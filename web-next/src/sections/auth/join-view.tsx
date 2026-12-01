'use client';

import type { InvitePreview } from 'src/divvy/types';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';

import Box from '@mui/material/Box';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Button from '@mui/material/Button';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';

import { RouterLink } from 'src/routes/components';

import { api } from 'src/divvy/api';
import { useAuth } from 'src/divvy/auth';

// ----------------------------------------------------------------------

/** Landing page for an invite link: shows the group and routes to sign-up / sign-in with the email prefilled. */
export function JoinView() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? '';
  const { status, me } = useAuth();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<InvitePreview>(`/invites/token/${encodeURIComponent(token)}`)
      .then(setInvite)
      .catch((e: Error) => setError(e.message));
  }, [token]);

  if (error) {
    return (
      <Box sx={{ textAlign: 'center' }}>
        <Alert severity="error" sx={{ mb: 3, textAlign: 'left' }}>
          {error}
        </Alert>
        <Button component={RouterLink} href="/sign-in" variant="contained" color="inherit">
          Go to sign in
        </Button>
      </Box>
    );
  }
  if (!invite) return <Skeleton variant="rounded" height={260} />;

  const q = `?email=${encodeURIComponent(invite.email)}`;
  const signedInAsInvitee = status === 'authenticated' && me?.email === invite.email;

  return (
    <Box sx={{ textAlign: 'center' }}>
      <Avatar sx={{ width: 64, height: 64, mx: 'auto', mb: 2, fontSize: 28, bgcolor: 'primary.main' }}>
        {invite.group_name.charAt(0).toUpperCase()}
      </Avatar>
      <Typography variant="overline" sx={{ color: 'text.secondary' }}>
        You’re invited to
      </Typography>
      <Typography variant="h4" sx={{ mb: 1 }}>
        {invite.group_name}
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 4, textTransform: 'capitalize' }}>
        {invite.group_type} · {invite.members} members
      </Typography>

      {signedInAsInvitee ? (
        <Button fullWidth size="large" component={RouterLink} href="/" variant="contained" color="inherit">
          Open the group
        </Button>
      ) : invite.pending_signup ? (
        <>
          <Typography variant="body2" sx={{ mb: 3 }}>
            Create an account with <b>{invite.email}</b> and you’ll be in the group right away.
          </Typography>
          <Button fullWidth size="large" component={RouterLink} href={`/sign-up${q}`} variant="contained" color="inherit">
            Create account & join
          </Button>
        </>
      ) : (
        <>
          <Typography variant="body2" sx={{ mb: 3 }}>
            <b>{invite.email}</b> already has an account and is a member. Sign in to open the group.
          </Typography>
          <Button fullWidth size="large" component={RouterLink} href={`/sign-in${q}`} variant="contained" color="inherit">
            Sign in
          </Button>
        </>
      )}
    </Box>
  );
}
