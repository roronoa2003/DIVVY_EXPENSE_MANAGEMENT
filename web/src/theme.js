import { createTheme } from '@mui/material/styles';

export const buildTheme = (mode) => createTheme({
  palette: {
    mode,
    primary: { main: mode === 'light' ? '#1b4dd8' : '#7aa2ff' },
    secondary: { main: '#0e9384' },
    success: { main: '#16a34a' },
    error: { main: '#d92d20' },
    warning: { main: '#dc6803' },
    background: mode === 'light' ? { default: '#f5f7fb', paper: '#ffffff' } : { default: '#0e1320', paper: '#151b2b' },
    divider: mode === 'light' ? '#e4e8f0' : '#252d42',
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, sans-serif',
    h4: { fontWeight: 700, letterSpacing: '-0.02em' },
    h5: { fontWeight: 700, letterSpacing: '-0.01em' },
    h6: { fontWeight: 650 },
    button: { textTransform: 'none', fontWeight: 600 },
    overline: { fontWeight: 700, letterSpacing: '0.08em' },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiCard: { defaultProps: { variant: 'outlined' } },
    MuiTableCell: { styleOverrides: { head: { fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'inherit', opacity: 0.75 } } },
    MuiDialog: { defaultProps: { fullWidth: true } },
    MuiTextField: { defaultProps: { size: 'small' } },
  },
});
