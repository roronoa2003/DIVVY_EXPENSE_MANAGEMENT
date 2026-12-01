'use client';

import type { Member } from 'src/divvy/types';

import { useState } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Table from '@mui/material/Table';
import Avatar from '@mui/material/Avatar';
import Button from '@mui/material/Button';
import Popover from '@mui/material/Popover';
import MenuItem from '@mui/material/MenuItem';
import MenuList from '@mui/material/MenuList';
import TableRow from '@mui/material/TableRow';
import TableHead from '@mui/material/TableHead';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import CardHeader from '@mui/material/CardHeader';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import TableContainer from '@mui/material/TableContainer';

import { useDivvy } from 'src/divvy/store';
import { GroupGate } from 'src/divvy/group-gate';
import { Pop, MotionRow, MotionTableBody } from 'src/fx/motion-kit';
import { money, initials } from 'src/divvy/format';
import { copyText } from 'src/divvy/dialogs/invite-results';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';
import { HeroButton } from 'src/components/hero-button';
import { Scrollbar } from 'src/components/scrollbar';

// ----------------------------------------------------------------------

/** Columns shown only from the sm breakpoint up. */
const WIDE = { display: { xs: 'none', sm: 'table-cell' } } as const;

export function MembersView() {
  return <GroupGate title="Members">{(d) => <MembersTable members={d.members} balances={d.balances} />}</GroupGate>;
}

function MembersTable({ members, balances }: { members: Member[]; balances: { id: number; balance: string | number }[] }) {
  const { userId, openDialog, inviteLink, withdraw, notify } = useDivvy();
  const [menu, setMenu] = useState<{ el: HTMLElement; member: Member } | null>(null);
  const pending = members.filter((m) => m.invited).length;

  const copyLink = async (m: Member) => {
    setMenu(null);
    try {
      const url = await inviteLink(m.id);
      notify((await copyText(url)) ? `Join link for ${m.email} copied` : url, 'info');
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  const doWithdraw = async (m: Member) => {
    setMenu(null);
    try {
      await withdraw(m.id);
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };

  return (
    <Card>
      <CardHeader
        title={`${members.length} member${members.length === 1 ? '' : 's'}`}
        subheader={pending ? `${pending} waiting to sign up` : 'Everyone has joined'}
        action={
          <HeroButton size="sm" startContent={<Iconify icon="mingcute:add-line" width={16} />} onPress={() => openDialog('invite')}>
            Add people
          </HeroButton>
        }
        sx={{ pb: 2 }}
      />
      <Scrollbar>
        <TableContainer sx={{ overflow: 'unset' }}>
          <Table aria-label="Group members">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell sx={WIDE}>Role</TableCell>
                <TableCell align="right">Net balance</TableCell>
                <TableCell width={56} />
              </TableRow>
            </TableHead>
            <MotionTableBody animateKey={members.length}>
              {members.map((m) => {
                const v = Number(balances.find((b) => b.id === m.id)?.balance || 0);
                return (
                  <MotionRow key={m.id} hover>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <Pop>
                          <Avatar sx={{ width: 36, height: 36, fontSize: 14, opacity: m.invited ? 0.6 : 1 }}>{initials(m.name)}</Avatar>
                        </Pop>
                        <Box>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            {m.name}
                            {m.id === userId && <Label color="primary">You</Label>}
                          </Box>
                          {m.invited && (
                            <Typography variant="caption" component="div" sx={{ color: 'text.secondary', wordBreak: 'break-all' }}>
                              {m.email}
                            </Typography>
                          )}
                          <Box sx={{ display: { sm: 'none' }, mt: 0.5 }}>
                            {m.invited ? (
                              <Label color="warning">Pending sign-up</Label>
                            ) : (
                              <Label color={m.role === 'admin' ? 'primary' : 'default'}>{m.role}</Label>
                            )}
                          </Box>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell sx={WIDE}>
                      {m.invited ? (
                        <Label color="warning">Pending sign-up</Label>
                      ) : (
                        <Label color={m.role === 'admin' ? 'primary' : 'default'}>{m.role}</Label>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap', color: v > 0 ? 'success.main' : v < 0 ? 'error.main' : 'text.primary' }}>
                      {v > 0 ? '+' : v < 0 ? '−' : ''}
                      {money(Math.abs(v))}
                    </TableCell>
                    <TableCell align="right">
                      {m.invited && (
                        <IconButton
                          aria-label={`Invitation options for ${m.email}`}
                          onClick={(e) => setMenu({ el: e.currentTarget, member: m })}
                        >
                          <Iconify icon="eva:more-vertical-fill" />
                        </IconButton>
                      )}
                    </TableCell>
                  </MotionRow>
                );
              })}
            </MotionTableBody>
          </Table>
        </TableContainer>
      </Scrollbar>

      <Popover
        open={!!menu}
        anchorEl={menu?.el}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuList sx={{ p: 0.5, '& .MuiMenuItem-root': { gap: 1.5, borderRadius: 0.75 } }}>
          <MenuItem onClick={() => menu && copyLink(menu.member)}>
            <Iconify icon="solar:share-bold" />
            Copy join link
          </MenuItem>
          <MenuItem onClick={() => menu && doWithdraw(menu.member)} sx={{ color: 'error.main' }}>
            <Iconify icon="solar:trash-bin-trash-bold" />
            Withdraw invitation
          </MenuItem>
        </MenuList>
      </Popover>
    </Card>
  );
}
