import { AppBar, Avatar, Box, IconButton, MenuItem, Select, Toolbar, Tooltip, Typography, ListItemText } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import { useApp } from '../AppContext.jsx';
import { initials } from '../utils.js';
import { DRAWER, Logo } from './Sidebar.jsx';

export default function TopBar({ onMenu }) {
  const { users, userId, setUserId, mode, toggleMode, group } = useApp();
  return (
    <AppBar position="fixed" color="inherit" elevation={0} sx={{ ml: { md: `${DRAWER}px` }, width: { md: `calc(100% - ${DRAWER}px)` }, borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
      <Toolbar>
        <IconButton edge="start" onClick={onMenu} sx={{ mr: 1, display: { md: 'none' } }} aria-label="Open groups menu"><MenuIcon /></IconButton>
        <Box sx={{ display: { xs: 'block', md: 'none' }, mr: 2 }}><Logo /></Box>
        <Typography color="text.secondary" sx={{ display: { xs: 'none', md: 'block' } }}>
          Workspace&nbsp;/&nbsp;<Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>{group?.name || 'Overview'}</Box>
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Tooltip title={mode === 'light' ? 'Dark mode' : 'Light mode'}>
          <IconButton onClick={toggleMode} aria-label="Toggle colour mode" sx={{ mr: 1 }}>{mode === 'light' ? <DarkModeIcon /> : <LightModeIcon />}</IconButton>
        </Tooltip>
        <Select
          size="small" value={users.length && userId ? userId : ''} displayEmpty onChange={(e) => setUserId(Number(e.target.value))}
          inputProps={{ 'aria-label': 'Signed-in demo user' }} sx={{ minWidth: 200, maxWidth: 260 }}
          renderValue={(id) => {
            const u = users.find((x) => x.id === id);
            return u ? <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Avatar sx={{ width: 24, height: 24, fontSize: 11, bgcolor: 'primary.main' }}>{initials(u.name)}</Avatar>{u.name}</Box> : 'Loading users…';
          }}
          MenuProps={{ PaperProps: { sx: { maxHeight: 420 } } }}
        >
          {users.map((u) => (
            <MenuItem key={u.id} value={u.id}>
              <ListItemText primary={u.name} secondary={`${u.group_count} groups · ${u.expense_count} expenses paid`} />
            </MenuItem>
          ))}
        </Select>
      </Toolbar>
    </AppBar>
  );
}
