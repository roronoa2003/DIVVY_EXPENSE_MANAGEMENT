'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { RouterLink } from 'src/routes/components';

import { api } from 'src/divvy/api';
import { useAuth } from 'src/divvy/auth';
import { isEmail } from 'src/divvy/format';

import { SubmitRow, AuthHeading, PasswordField } from './auth-form';

// ----------------------------------------------------------------------

type Sample = { id: number; name: string; group_count: number };

export function SignInView() {
  const { login, demoLogin } = useAuth();
  const params = useSearchParams();
  const [email, setEmail] = useState(params?.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [sample, setSample] = useState<number | ''>('');

  // The sample-account picker only appears when the API was started with --allow-demo-login.
  useEffect(() => {
    api<{ users: Sample[] }>('/demo-users')
      .then((r) => setSamples(r.users))
      .catch(() => setSamples([]));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!isEmail(email) || !password) return;
    setBusy(true);
    setError('');
    try {
      await login(email, password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const openSample = async (id: number) => {
    setSample(id);
    setBusy(true);
    setError('');
    try {
      await demoLogin(id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const signUpHref = `/sign-up${params?.toString() ? `?${params}` : ''}`;

  return (
    <>
      <AuthHeading title="Sign in to Divvy">
        Don’t have an account?{' '}
        <Link component={RouterLink} href={signUpHref} variant="subtitle2" sx={{ ml: 0.5 }}>
          Create one
        </Link>
      </AuthHeading>

      <Box component="form" noValidate onSubmit={submit} sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <TextField
          fullWidth
          autoFocus
          label="Email address"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={touched && !isEmail(email)}
          helperText={touched && !isEmail(email) ? 'Enter a valid email address' : ' '}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <PasswordField
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          error={touched && !password}
          helperText={touched && !password ? 'Enter your password' : ' '}
        />
        <SubmitRow busy={busy} label="Sign in" error={error} />
      </Box>

      {samples.length > 0 && (
        <>
          <Divider sx={{ my: 3, '&::before, &::after': { borderTopStyle: 'dashed' } }}>
            <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 'fontWeightMedium' }}>
              or explore sample data
            </Typography>
          </Divider>
          <TextField
            select
            fullWidth
            label="Open a sample account"
            value={sample}
            disabled={busy}
            onChange={(e) => openSample(Number(e.target.value))}
            helperText="Seeded accounts from the course dataset. Available because this server runs with --allow-demo-login."
            slotProps={{ select: { MenuProps: { slotProps: { paper: { sx: { maxHeight: 360 } } } } } }}
          >
            {samples.map((s) => (
              <MenuItem key={s.id} value={s.id}>
                {s.name} · {s.group_count} groups
              </MenuItem>
            ))}
          </TextField>
        </>
      )}
    </>
  );
}
