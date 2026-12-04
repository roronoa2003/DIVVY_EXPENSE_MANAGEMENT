'use client';

import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';

import { useDivvy } from './store';

// ----------------------------------------------------------------------

/** Success toasts. Errors are rendered inline by <GroupGate>. */
export function StatusBanner() {
  const { toast, setToast } = useDivvy();
  return (
    <Snackbar
      key={toast?.key}
      open={!!toast}
      autoHideDuration={4000}
      onClose={(_, reason) => reason !== 'clickaway' && setToast(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
    >
      {toast ? (
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>
          {toast.message}
        </Alert>
      ) : undefined}
    </Snackbar>
  );
}
