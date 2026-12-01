import { useState } from 'react';
import { Alert, Box, Snackbar, Toolbar, Typography, Button, Paper } from '@mui/material';
import GroupsIcon from '@mui/icons-material/Groups';
import AddIcon from '@mui/icons-material/Add';
import { useApp } from './AppContext.jsx';
import Sidebar, { DRAWER } from './components/Sidebar.jsx';
import TopBar from './components/TopBar.jsx';
import GroupDashboard from './components/GroupDashboard.jsx';
import GroupDialog from './components/GroupDialog.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

export default function App() {
  const { groups, groupsLoading, group, error, setError, toast, setToast, userId } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [groupDialog, setGroupDialog] = useState(false);

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <TopBar onMenu={() => setMobileOpen(true)} />
      <Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} onCreate={() => { setMobileOpen(false); setGroupDialog(true); }} />
      <Box component="main" sx={{ flexGrow: 1, width: { md: `calc(100% - ${DRAWER}px)` }, p: { xs: 2, md: 4 } }}>
        <Toolbar />
        <ErrorBoundary>
          {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
          {group ? <GroupDashboard /> : !groupsLoading && userId && !error && (
            <Paper variant="outlined" sx={{ p: 6, textAlign: 'center', maxWidth: 560, mx: 'auto', mt: 6 }}>
              <GroupsIcon sx={{ fontSize: 48, color: 'text.secondary' }} />
              <Typography variant="h6" sx={{ mt: 1 }}>{groups.length ? 'Select a group' : 'No groups yet'}</Typography>
              <Typography color="text.secondary" sx={{ mb: 3 }}>Create a group to start tracking shared expenses, balances and budgets.</Typography>
              <Button variant="contained" startIcon={<AddIcon />} onClick={() => setGroupDialog(true)}>Create group</Button>
            </Paper>
          )}
        </ErrorBoundary>
      </Box>
      {groupDialog && <GroupDialog open onClose={() => setGroupDialog(false)} />}
      <Snackbar open={!!toast} autoHideDuration={4000} key={toast?.key} onClose={(_, r) => r !== 'clickaway' && setToast(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)}>{toast.message}</Alert> : undefined}
      </Snackbar>
    </Box>
  );
}
