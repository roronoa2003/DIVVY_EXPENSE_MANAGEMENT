import type { ReactNode } from 'react';

import { useState } from 'react';

import Box from '@mui/material/Box';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import InputAdornment from '@mui/material/InputAdornment';

import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Box sx={{ gap: 1.5, display: 'flex', flexDirection: 'column', alignItems: 'center', mb: 5, textAlign: 'center' }}>
      <Typography variant="h5">{title}</Typography>
      {children && <Typography variant="body2" sx={{ color: 'text.secondary' }}>{children}</Typography>}
    </Box>
  );
}

export function PasswordField({
  value,
  onChange,
  label = 'Password',
  autoComplete,
  error,
  helperText,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  autoComplete: string;
  error?: boolean;
  helperText?: ReactNode;
}) {
  const [show, setShow] = useState(false);
  return (
    <TextField
      fullWidth
      label={label}
      value={value}
      error={error}
      helperText={helperText}
      autoComplete={autoComplete}
      onChange={(e) => onChange(e.target.value)}
      type={show ? 'text' : 'password'}
      slotProps={{
        inputLabel: { shrink: true },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton onClick={() => setShow((s) => !s)} edge="end" aria-label={show ? 'Hide password' : 'Show password'}>
                <Iconify icon={show ? 'solar:eye-bold' : 'solar:eye-closed-bold'} />
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

export function SubmitRow({ busy, label, error }: { busy: boolean; label: string; error: string }) {
  return (
    <>
      {error && (
        <Alert severity="error" sx={{ width: 1 }}>
          {error}
        </Alert>
      )}
      <Button fullWidth size="large" type="submit" color="inherit" variant="contained" disabled={busy}>
        {busy ? 'Please wait…' : label}
      </Button>
    </>
  );
}
