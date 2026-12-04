import { Avatar, Box, Divider, Drawer, List, ListItemButton, ListItemIcon, ListItemText, ListSubheader, Skeleton, Toolbar, Typography, Button, Chip } from '@mui/material';
import HomeWorkIcon from '@mui/icons-material/HomeWork';
import PeopleIcon from '@mui/icons-material/People';
import FamilyRestroomIcon from '@mui/icons-material/FamilyRestroom';
import FlightIcon from '@mui/icons-material/Flight';
import WorkIcon from '@mui/icons-material/Work';
import AddIcon from '@mui/icons-material/Add';
import { useApp } from '../AppContext.jsx';

export const DRAWER = 280;
export const TYPE_ICONS = { roommates: <HomeWorkIcon />, friends: <PeopleIcon />, family: <FamilyRestroomIcon />, travel: <FlightIcon />, project: <WorkIcon /> };

export function Logo({ light }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
      <Avatar variant="rounded" sx={{ bgcolor: 'primary.main', width: 34, height: 34, fontWeight: 800 }}>D</Avatar>
      <Typography variant="h6" sx={{ color: light ? 'inherit' : 'text.primary', letterSpacing: '-0.02em' }}>Divvy</Typography>
    </Box>
  );
}

function Content({ onClose, onCreate }) {
  const { groups, groupsLoading, groupId, setGroupId } = useApp();
  return (
    <>
      <Toolbar sx={{ px: 3 }}><Logo /></Toolbar>
      <Divider />
      <List
        sx={{ px: 1.5, flexGrow: 1, overflowY: 'auto' }}
        subheader={<ListSubheader disableSticky sx={{ bgcolor: 'transparent', lineHeight: '36px', display: 'flex', justifyContent: 'space-between' }}>
          <Typography variant="overline" color="text.secondary">Your groups</Typography>
          <Chip size="small" label={groupsLoading ? '…' : groups.length} aria-label="group count" />
        </ListSubheader>}
      >
        {groupsLoading && [0, 1, 2].map((i) => <Skeleton key={i} height={48} sx={{ mx: 1 }} />)}
        {!groupsLoading && groups.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }}>No memberships yet.</Typography>}
        {groups.map((g) => (
          <ListItemButton key={g.id} selected={g.id === groupId} onClick={() => { setGroupId(g.id); onClose?.(); }} sx={{ borderRadius: 2, mb: 0.5 }}>
            <ListItemIcon sx={{ minWidth: 40, color: g.id === groupId ? 'primary.main' : 'text.secondary' }}>{TYPE_ICONS[g.type] || <PeopleIcon />}</ListItemIcon>
            <ListItemText primary={g.name} secondary={`${g.members} members · ${g.type}`} slotProps={{ primary: { noWrap: true, fontWeight: 600 }, secondary: { noWrap: true, sx: { textTransform: 'capitalize' } } }} />
          </ListItemButton>
        ))}
      </List>
      <Divider />
      <Box sx={{ p: 2 }}><Button fullWidth variant="outlined" startIcon={<AddIcon />} onClick={onCreate}>Create group</Button></Box>
    </>
  );
}

export default function Sidebar({ mobileOpen, onClose, onCreate }) {
  const paper = { width: DRAWER, boxSizing: 'border-box' };
  return (
    <Box component="nav" aria-label="Groups" sx={{ width: { md: DRAWER }, flexShrink: { md: 0 } }}>
      <Drawer variant="temporary" open={mobileOpen} onClose={onClose} ModalProps={{ keepMounted: true }} sx={{ display: { xs: 'block', md: 'none' }, '& .MuiDrawer-paper': paper }}>
        <Content onClose={onClose} onCreate={onCreate} />
      </Drawer>
      <Drawer variant="permanent" open sx={{ display: { xs: 'none', md: 'block' }, '& .MuiDrawer-paper': paper }}>
        <Content onCreate={onCreate} />
      </Drawer>
    </Box>
  );
}
