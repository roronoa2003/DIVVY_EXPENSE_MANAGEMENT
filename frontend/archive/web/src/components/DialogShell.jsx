import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';

export default function DialogShell({ title, onClose, onSubmit, busy, error, submitLabel, submitDisabled, children }) {
  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="sm" component="form" noValidate
      onSubmit={(e) => { e.preventDefault(); onSubmit(); }} aria-labelledby="dlg-title">
      <DialogTitle id="dlg-title">{title}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2, pt: '8px !important' }}>
        {error && <Alert severity="error">{error}</Alert>}
        {children}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={busy} color="inherit">Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy || submitDisabled}>{busy ? 'Saving…' : submitLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}
