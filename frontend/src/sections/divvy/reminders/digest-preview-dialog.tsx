'use client';

import { useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Alert from '@mui/material/Alert';
import Dialog from '@mui/material/Dialog';
import Skeleton from '@mui/material/Skeleton';
import DialogTitle from '@mui/material/DialogTitle';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { api } from 'src/divvy/api';

import { HeroButton } from 'src/components/hero-button';

import type { DigestPreview } from 'src/divvy/types';

// ----------------------------------------------------------------------

/** Shows exactly the email the weekly script would send (rendered in a sandboxed frame). */
export function DigestPreviewDialog({ onClose }: { onClose: () => void }) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'));
  const [preview, setPreview] = useState<DigestPreview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<DigestPreview>('/reminders/digest-preview')
      .then(setPreview)
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" fullScreen={phone} aria-labelledby="digest-title">
      <DialogTitle id="digest-title" sx={{ pb: 0.5 }}>
        {preview?.subject ?? 'Weekly email preview'}
        {preview && (
          <Box sx={{ typography: 'body2', color: 'text.secondary', fontWeight: 400, mt: 0.5 }}>
            To: {preview.to} · {preview.groups_owing} group{preview.groups_owing === 1 ? '' : 's'} owing · total ${preview.total}
          </Box>
        )}
      </DialogTitle>
      <DialogContent>
        {error && <Alert severity="error">{error}</Alert>}
        {!preview && !error && <Skeleton variant="rounded" height={420} />}
        {preview && (
          <Box
            component="iframe"
            title="Weekly email preview"
            sandbox=""
            srcDoc={preview.html}
            sx={{ width: 1, height: { xs: '62vh', md: '66vh' }, border: 1, borderColor: 'divider', borderRadius: 1.5, bgcolor: '#f4f4fb' }}
          />
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <HeroButton tone="outline" onPress={onClose}>
          Close
        </HeroButton>
      </DialogActions>
    </Dialog>
  );
}
