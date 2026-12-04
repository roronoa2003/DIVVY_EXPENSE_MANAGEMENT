'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';

import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import TextField from '@mui/material/TextField';
import LinearProgress from '@mui/material/LinearProgress';

import { RouterLink } from 'src/routes/components';

import { useAuth } from 'src/divvy/auth';
import { isEmail } from 'src/divvy/format';

import { SubmitRow, AuthHeading, PasswordField } from './auth-form';

// ----------------------------------------------------------------------

export const passwordStrength = (p: string) => {
  let score = 0;
  if (p.length >= 8) score += 1;
  if (p.length >= 12) score += 1;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score += 1;
  if (/\d/.test(p)) score += 1;
  if (/[^A-Za-z0-9]/.test(p)) score += 1;
  return score; // 0..5
};

export function SignUpView() {
  const { signup } = useAuth();
  const params = useSearchParams();
  const invitedEmail = params?.get('email') ?? '';
  const [name, setName] = useState('');
  const [email, setEmail] = useState(invitedEmail);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  const problems = {
    name: !name.trim() ? 'Enter your name' : name.trim().length > 100 ? 'Up to 100 characters' : '',
    email: isEmail(email) ? '' : 'Enter a valid email address',
    password: password.length < 8 ? 'Use at least 8 characters' : password.length > 128 ? 'Up to 128 characters' : '',
    confirm: confirm !== password ? 'Passwords do not match' : '',
  };
  const strength = passwordStrength(password);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.values(problems).some(Boolean)) return;
    setBusy(true);
    setError('');
    try {
      await signup(name.trim(), email.trim(), password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <AuthHeading title="Create your account">
        Already have one?{' '}
        <Link component={RouterLink} href={`/sign-in${params?.toString() ? `?${params}` : ''}`} variant="subtitle2" sx={{ ml: 0.5 }}>
          Sign in
        </Link>
      </AuthHeading>

      <Box component="form" noValidate onSubmit={submit} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
        <TextField
          fullWidth
          autoFocus
          label="Full name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={touched && !!problems.name}
          helperText={touched && problems.name}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 100 } }}
        />
        <TextField
          fullWidth
          label="Email address"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={touched && !!problems.email}
          helperText={
            touched && problems.email
              ? problems.email
              : invitedEmail && email.trim().toLowerCase() === invitedEmail.toLowerCase()
                ? 'This is the address you were invited with — you’ll join the group automatically.'
                : ''
          }
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <Box>
          <PasswordField
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            error={touched && !!problems.password}
            helperText={touched && problems.password ? problems.password : 'At least 8 characters'}
          />
          {password && (
            <LinearProgress
              variant="determinate"
              aria-label="Password strength"
              value={(strength / 5) * 100}
              color={strength <= 2 ? 'error' : strength <= 3 ? 'warning' : 'success'}
              sx={{ mt: 1, height: 4 }}
            />
          )}
        </Box>
        <PasswordField
          label="Confirm password"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          error={touched && !!problems.confirm}
          helperText={touched && problems.confirm}
        />
        <SubmitRow busy={busy} label="Create account" error={error} />
      </Box>
    </>
  );
}
