'use client';

import type { ButtonBaseProps } from '@mui/material/ButtonBase';

import { useState, useCallback } from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Avatar from '@mui/material/Avatar';
import Divider from '@mui/material/Divider';
import Popover from '@mui/material/Popover';
import MenuList from '@mui/material/MenuList';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import MenuItem, { menuItemClasses } from '@mui/material/MenuItem';

import { useDivvy } from 'src/divvy/store';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

/** Group switcher: the kit's "workspace" popover wired to the user's Divvy groups. */
export function WorkspacesPopover({ sx, ...other }: ButtonBaseProps) {
  const { groups, group, setGroupId, openDialog, groupsLoading } = useDivvy();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);

  const close = useCallback(() => setAnchor(null), []);

  return (
    <>
      <ButtonBase
        disableRipple
        aria-label="Switch group"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{
          pl: 2,
          py: 2,
          gap: 1.5,
          pr: 1.5,
          width: 1,
          borderRadius: 1.5,
          textAlign: 'left',
          justifyContent: 'flex-start',
          bgcolor: (theme) => varAlpha(theme.vars.palette.grey['500Channel'], 0.08),
          ...sx,
        }}
        {...other}
      >
        <Avatar sx={{ width: 28, height: 28, fontSize: 13, bgcolor: 'primary.main' }}>
          {group?.name.charAt(0).toUpperCase() ?? '?'}
        </Avatar>

        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" noWrap>
            {group?.name ?? (groupsLoading ? 'Loading…' : 'No group')}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', textTransform: 'capitalize' }}>
            {group ? `${group.type} · ${group.members} members` : 'Select a group'}
          </Typography>
        </Box>

        <Iconify width={16} icon="carbon:chevron-sort" sx={{ color: 'text.disabled' }} />
      </ButtonBase>

      <Popover open={!!anchor} anchorEl={anchor} onClose={close}>
        <MenuList
          disablePadding
          sx={{
            p: 0.5,
            gap: 0.5,
            width: 280,
            maxHeight: 360,
            display: 'flex',
            flexDirection: 'column',
            [`& .${menuItemClasses.root}`]: {
              p: 1.25,
              gap: 1.5,
              borderRadius: 0.75,
              [`&.${menuItemClasses.selected}`]: {
                bgcolor: 'action.selected',
                fontWeight: 'fontWeightSemiBold',
              },
            },
          }}
        >
          {groups.map((g) => (
            <MenuItem
              key={g.id}
              selected={g.id === group?.id}
              onClick={() => {
                setGroupId(g.id);
                close();
              }}
            >
              <Avatar sx={{ width: 24, height: 24, fontSize: 12 }}>{g.name.charAt(0).toUpperCase()}</Avatar>
              <Box component="span" sx={{ flexGrow: 1 }} className="line-clamp-1">
                {g.name}
              </Box>
              <Label color="info">{g.type}</Label>
            </MenuItem>
          ))}
          {groups.length === 0 && (
            <Typography variant="body2" sx={{ p: 1.5, color: 'text.secondary' }}>
              No memberships yet.
            </Typography>
          )}
          <Divider sx={{ borderStyle: 'dashed' }} />
          <MenuItem
            onClick={() => {
              close();
              openDialog('group');
            }}
          >
            <Iconify icon="mingcute:add-line" width={20} />
            Create group
          </MenuItem>
        </MenuList>
      </Popover>
    </>
  );
}
