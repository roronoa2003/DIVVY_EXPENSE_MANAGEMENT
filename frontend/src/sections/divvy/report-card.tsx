'use client';

import { useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Table from '@mui/material/Table';
import TableRow from '@mui/material/TableRow';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import CardHeader from '@mui/material/CardHeader';
import Typography from '@mui/material/Typography';

import { api } from 'src/divvy/api';
import { useDivvy } from 'src/divvy/store';
import { money } from 'src/divvy/format';

// ----------------------------------------------------------------------

type Report = {
  categories: { name: string; count: number; spent: number; share: number; biggest: number }[];
  members: { name: string; balance: number }[];
};

/** Shows what the sp_group_report stored procedure returns for the current group. */
export function ReportCard() {
  const { groupId, lastSync } = useDivvy();
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    if (!groupId) return;
    api<Report>(`/groups/${groupId}/report`)
      .then(setReport)
      .catch(() => setReport(null));
  }, [groupId, lastSync]);

  if (!report?.categories || !report.members) return null;
  return (
    <Card>
      <CardHeader title="Group report" subheader="Built by the database itself (stored procedure sp_group_report)." />
      <Box sx={{ p: 3, pt: 2, display: 'grid', gap: 3, gridTemplateColumns: { md: '1fr 1fr' } }}>
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Spending by category
          </Typography>
          <Table size="small" aria-label="Spending by category">
            <TableBody>
              {report.categories.map((c) => (
                <TableRow key={c.name}>
                  <TableCell>{c.name}</TableCell>
                  <TableCell align="right">{c.count} · biggest {money(c.biggest)}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'fontWeightBold' }}>
                    {money(c.spent)} ({c.share}%)
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Who is up or down
          </Typography>
          <Table size="small" aria-label="Member balances report">
            <TableBody>
              {report.members.map((m) => (
                <TableRow key={m.name}>
                  <TableCell>{m.name}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'fontWeightBold', color: m.balance < 0 ? 'error.main' : 'success.main' }}>
                    {money(m.balance)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      </Box>
    </Card>
  );
}
