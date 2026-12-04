'use client';

import type { IconButtonProps } from '@mui/material/IconButton';

import { useState, useCallback } from 'react';

import Box from '@mui/material/Box';
import Avatar from '@mui/material/Avatar';
import Button from '@mui/material/Button';
import Popover from '@mui/material/Popover';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import MenuList from '@mui/material/MenuList';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';

import { useAuth } from 'src/divvy/auth';
import { useDivvy } from 'src/divvy/store';
import { initials } from 'src/divvy/format';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

/** Signed-in account: identity, quick actions, sign out. */
export function AccountPopover({ sx, ...other }: IconButtonProps) {
  const { logout } = useAuth();
  const { me, openDialog, detail } = useDivvy();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);

  return (
    <>
      <IconButton
        aria-label="Account menu"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{
          p: '2px',
          width: 40,
          height: 40,
          background: (theme) =>
            `conic-gradient(${theme.vars.palette.primary.light}, ${theme.vars.palette.warning.light}, ${theme.vars.palette.primary.light})`,
          ...sx,
        }}
        {...other}
      >
        <Avatar sx={{ width: 1, height: 1, fontSize: 14 }}>{initials(me.name)}</Avatar>
      </IconButton>

      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 260 } } }}
      >
        <Box sx={{ p: 2, pb: 1.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography variant="subtitle2" noWrap>
              {me.name}
            </Typography>
            {me.sample && <Label color="warning">Sample</Label>}
          </Box>
          <Typography variant="body2" sx={{ color: 'text.secondary' }} noWrap>
            {me.email}
          </Typography>
        </Box>

        <Divider sx={{ borderStyle: 'dashed' }} />

        <MenuList sx={{ p: 1, '& .MuiMenuItem-root': { gap: 1.5, borderRadius: 0.75, typography: 'body2' } }}>
          <MenuItem
            disabled={!detail}
            onClick={() => {
              close();
              openDialog('invite');
            }}
          >
            <Iconify icon="mingcute:add-line" width={20} />
            Add people to this group
          </MenuItem>
          <MenuItem
            onClick={() => {
              close();
              openDialog('group');
            }}
          >
            <Iconify icon="solar:home-angle-bold-duotone" width={20} />
            Create a group
          </MenuItem>
        </MenuList>

        <Divider sx={{ borderStyle: 'dashed' }} />

        <Box sx={{ p: 1 }}>
          <Button
            fullWidth
            color="error"
            variant="text"
            onClick={() => {
              close();
              logout();
            }}
          >
            Sign out
          </Button>
        </Box>
      </Popover>
    </>
  );
}
