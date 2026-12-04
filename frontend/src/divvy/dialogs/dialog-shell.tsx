'use client';

import { Children } from 'react';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import { useTheme } from '@mui/material/styles';
import DialogTitle from '@mui/material/DialogTitle';

import { StaggerList } from 'src/fx/motion-kit';
import { HeroButton } from 'src/components/hero-button';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import useMediaQuery from '@mui/material/useMediaQuery';

// ----------------------------------------------------------------------

type Props = {
  title: string;
  onClose: () => void;
  onSubmit: () => void;
  busy?: boolean;
  error?: string;
  submitLabel: string;
  submitDisabled?: boolean;
  children: React.ReactNode;
};

export function DialogShell({ title, onClose, onSubmit, busy, error, submitLabel, submitDisabled, children }: Props) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'));

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      fullScreen={phone}
      onClose={busy ? undefined : onClose}
      aria-labelledby="divvy-dialog-title"
    >
      {/* The form must be a flex column so DialogContent scrolls and the actions stay inside the dialog. */}
      <form
        noValidate
        style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: '1 1 auto' }}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <DialogTitle id="divvy-dialog-title">{title}</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 2.5, pt: '8px !important' }}>
          {error && <Alert severity="error">{error}</Alert>}
          <StaggerList>{Children.toArray(children)}</StaggerList>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={onClose} disabled={busy} color="inherit">
            Cancel
          </Button>
          <HeroButton type="submit" isLoading={busy} isDisabled={submitDisabled}>
            {busy ? 'Saving…' : submitLabel}
          </HeroButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
