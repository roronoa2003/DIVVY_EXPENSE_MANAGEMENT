import { useState } from 'react';
import { Autocomplete, Chip, MenuItem, TextField, Typography } from '@mui/material';
import DialogShell from './DialogShell.jsx';
import { useApp } from '../AppContext.jsx';
import { GROUP_TYPES } from '../utils.js';

export default function GroupDialog({ onClose }) {
  const { users, userId, createGroup } = useApp();
  const [name, setName] = useState('');
  const [type, setType] = useState('friends');
  const [members, setMembers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const nameErr = !name.trim() ? 'Enter a group name' : name.trim().length > 100 ? 'Maximum 100 characters' : '';

  const submit = async () => {
    setTouched(true);
    if (nameErr) return;
    setBusy(true); setError('');
    try { await createGroup({ name: name.trim(), type, members: members.map((m) => m.id) }); onClose(); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <DialogShell title="Create group" onClose={onClose} onSubmit={submit} busy={busy} error={error} submitLabel="Create group">
      <Typography variant="body2" color="text.secondary">You will be added as the group admin. Members are added directly; no invitations are sent.</Typography>
      <TextField label="Group name" value={name} onChange={(e) => setName(e.target.value)} autoFocus required error={touched && !!nameErr} helperText={touched && nameErr} />
      <TextField select label="Type" value={type} onChange={(e) => setType(e.target.value)}>
        {GROUP_TYPES.map((t) => <MenuItem key={t} value={t} sx={{ textTransform: 'capitalize' }}>{t}</MenuItem>)}
      </TextField>
      <Autocomplete multiple disableCloseOnSelect options={users.filter((u) => u.id !== userId)} value={members} onChange={(_, v) => setMembers(v)}
        getOptionLabel={(o) => o.name} isOptionEqualToValue={(a, b) => a.id === b.id}
        renderValue={(v, getProps) => v.map((o, i) => { const { key, ...p } = getProps({ index: i }); return <Chip key={key} size="small" label={o.name} {...p} />; })}
        renderInput={(params) => <TextField {...params} label="Add members" placeholder="Search people" />} />
    </DialogShell>
  );
}
