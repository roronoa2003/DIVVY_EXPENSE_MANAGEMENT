import { Avatar, Chip, List, ListItem, ListItemAvatar, ListItemText } from '@mui/material';
import { useApp } from '../AppContext.jsx';
import { initials } from '../utils.js';

export default function MembersPanel() {
  const { detail, userId } = useApp();
  return (
    <List aria-label="Group members">
      {detail.members.map((m) => (
        <ListItem key={m.id} divider secondaryAction={<Chip size="small" label={m.role} color={m.role === 'admin' ? 'primary' : 'default'} sx={{ textTransform: 'capitalize' }} />}>
          <ListItemAvatar><Avatar>{initials(m.name)}</Avatar></ListItemAvatar>
          <ListItemText primary={`${m.name}${m.id === userId ? ' (you)' : ''}`} />
        </ListItem>
      ))}
    </List>
  );
}
