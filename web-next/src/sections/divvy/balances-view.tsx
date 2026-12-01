'use client';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Grid from '@mui/material/Grid';
import Table from '@mui/material/Table';
import Avatar from '@mui/material/Avatar';
import TableRow from '@mui/material/TableRow';
import TableHead from '@mui/material/TableHead';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import CardHeader from '@mui/material/CardHeader';
import Typography from '@mui/material/Typography';
import TableContainer from '@mui/material/TableContainer';

import { useDivvy } from 'src/divvy/store';
import { StaggerItem } from 'src/fx/motion';
import { GroupGate } from 'src/divvy/group-gate';
import { Pop, MotionRow, MotionTableBody } from 'src/fx/motion-kit';
import { money, initials, shortDate } from 'src/divvy/format';

import { ReportCard } from './report-card';

import { Label } from 'src/components/label';
import { Scrollbar } from 'src/components/scrollbar';

// ----------------------------------------------------------------------

/** Columns shown only from the sm breakpoint up; on phones their content moves under the name. */
const WIDE = { display: { xs: 'none', sm: 'table-cell' } } as const;
const NARROW = { display: { sm: 'none' } } as const;

const STATUS_COLOR = { completed: 'success', pending: 'warning', rejected: 'error' } as const;

export function BalancesView() {
  const { userId } = useDivvy();
  return (
    <GroupGate title="Balances">
      {(d) => (
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, lg: 6 }}>
            <StaggerItem>
            <Card>
              <CardHeader
                title="Net balances"
                subheader="Positive means owed money; negative means owes the group. Only completed repayments count."
              />
              <Scrollbar>
                <TableContainer sx={{ overflow: 'unset', mt: 2 }}>
                  <Table aria-label="Net balances">
                    <TableHead>
                      <TableRow>
                        <TableCell>Member</TableCell>
                        <TableCell sx={WIDE}>Status</TableCell>
                        <TableCell align="right">Balance</TableCell>
                      </TableRow>
                    </TableHead>
                    <MotionTableBody animateKey="balances">
                      {d.balances.map((p) => {
                        const v = Number(p.balance);
                        return (
                          <MotionRow key={p.id} hover>
                            <TableCell>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                                <Pop>
                                  <Avatar sx={{ width: 36, height: 36, fontSize: 14, flexShrink: 0 }}>{initials(p.name)}</Avatar>
                                </Pop>
                                <Box sx={{ minWidth: 0 }}>
                                  <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                                    {p.name}
                                    {p.id === userId && <Label color="primary">You</Label>}
                                  </Box>
                                  <Typography variant="caption" sx={{ ...NARROW, color: 'text.secondary' }}>
                                    {v > 0 ? 'Is owed' : v < 0 ? 'Owes the group' : 'Settled up'}
                                  </Typography>
                                </Box>
                              </Box>
                            </TableCell>
                            <TableCell sx={WIDE}>
                              <Label color={v > 0 ? 'success' : v < 0 ? 'error' : 'default'}>
                                {v > 0 ? 'Is owed' : v < 0 ? 'Owes group' : 'Settled'}
                              </Label>
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                whiteSpace: 'nowrap',
                                fontWeight: 'fontWeightBold',
                                color: v > 0 ? 'success.main' : v < 0 ? 'error.main' : 'text.primary',
                              }}
                            >
                              {money(Math.abs(v))}
                            </TableCell>
                          </MotionRow>
                        );
                      })}
                    </MotionTableBody>
                  </Table>
                </TableContainer>
              </Scrollbar>
            </Card>
            </StaggerItem>
          </Grid>

          <Grid size={{ xs: 12, lg: 6 }}>
            <StaggerItem>
            <Card>
              <CardHeader title="Repayment history" subheader={d.payments.length ? `Latest ${Math.min(25, d.payments.length)} of ${d.payments.length}` : undefined} />
              {d.payments.length === 0 ? (
                <Typography sx={{ p: 3, color: 'text.secondary' }}>No repayments yet.</Typography>
              ) : (
                <Scrollbar>
                  <TableContainer sx={{ overflow: 'unset', mt: 2 }}>
                    <Table aria-label="Repayment history">
                      <TableHead>
                        <TableRow>
                          <TableCell>From → To</TableCell>
                          <TableCell sx={WIDE}>Date</TableCell>
                          <TableCell sx={WIDE}>Status</TableCell>
                          <TableCell align="right">Amount</TableCell>
                        </TableRow>
                      </TableHead>
                      <MotionTableBody animateKey="payments">
                        {d.payments.slice(0, 25).map((p) => (
                          <MotionRow key={p.id} hover>
                            <TableCell>
                              {p.payer ?? 'Former member'} → {p.payee ?? 'Former member'}
                              <Box sx={{ ...NARROW, mt: 0.5, gap: 1, alignItems: 'center', flexWrap: 'wrap' }} component="div">
                                <Typography variant="caption" sx={{ color: 'text.secondary', mr: 1 }}>
                                  {shortDate(p.date)}
                                </Typography>
                                <Label color={STATUS_COLOR[p.status as keyof typeof STATUS_COLOR] ?? 'default'}>{p.status}</Label>
                              </Box>
                            </TableCell>
                            <TableCell sx={{ ...WIDE, whiteSpace: 'nowrap' }}>{shortDate(p.date)}</TableCell>
                            <TableCell sx={WIDE}>
                              <Label color={STATUS_COLOR[p.status as keyof typeof STATUS_COLOR] ?? 'default'}>{p.status}</Label>
                            </TableCell>
                            <TableCell align="right" sx={{ fontWeight: 'fontWeightSemiBold', whiteSpace: 'nowrap', verticalAlign: 'top', pt: 2 }}>
                              {money(p.amount)}
                            </TableCell>
                          </MotionRow>
                        ))}
                      </MotionTableBody>
                    </Table>
                  </TableContainer>
                </Scrollbar>
              )}
            </Card>
            </StaggerItem>
          </Grid>
          <Grid size={12}>
            <ReportCard />
          </Grid>
        </Grid>
      )}
    </GroupGate>
  );
}
