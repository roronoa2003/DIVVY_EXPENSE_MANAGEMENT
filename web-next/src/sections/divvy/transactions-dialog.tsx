'use client';

import { m } from 'motion/react';

import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Dialog from '@mui/material/Dialog';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { money, shortDate } from 'src/divvy/format';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';
import { HeroButton } from 'src/components/hero-button';

import { spring } from 'src/fx/motion';

import { useDivvy } from 'src/divvy/store';

import type { Expense } from 'src/divvy/types';

// ----------------------------------------------------------------------

// Paper that animates with Motion (spring scale + rise) instead of MUI's plain fade.
const MotionPaper = m.create(Paper);

export type TransactionsView = {
  title: string; // "Dining" or "October 2026"
  kind: string; // "Category" | "Month"
  color: string; // accent (matches the clicked slice / bar)
  expenses: Expense[];
  /** share of the chart's total, e.g. 0.512 for a pie slice */
  share?: number;
  /** shown in the footer, e.g. when the chart is based on only the latest expenses */
  note?: string;
};

type Props = { view: TransactionsView; onClose: () => void; onViewAll: () => void };

/** Smooth popup listing the transactions behind a clicked chart slice or bar. */
export function TransactionsDialog({ view, onClose, onViewAll }: Props) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'));
  const { userId } = useDivvy();
  const rows = [...view.expenses].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
  const total = rows.reduce((s, e) => s + Number(e.amount), 0);
  const mine = rows.reduce((s, e) => s + Number(e.your_share), 0);

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      fullScreen={phone}
      onClose={onClose}
      aria-labelledby="txn-title"
      slots={{ paper: MotionPaper as never }}
      slotProps={{
        backdrop: { sx: { backdropFilter: 'blur(3px)' } },
        paper: {
          initial: { opacity: 0, scale: 0.8, y: 40 },
          animate: { opacity: 1, scale: 1, y: 0 },
          transition: { ...spring, stiffness: 260, damping: 24 },
          sx: { animation: 'none', overflow: 'hidden' },
        } as never,
      }}
    >
      {/* header: accent bar, title, totals */}
      <Box
        sx={{
          px: 3,
          pt: 2.5,
          pb: 2,
          position: 'relative',
          borderBottom: 1,
          borderColor: 'divider',
          '&::before': { content: '""', position: 'absolute', inset: '0 0 auto 0', height: 5, background: view.color },
        }}
      >
        <Box sx={{ gap: 1.5, display: 'flex', alignItems: 'center' }}>
          <Box aria-hidden sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: view.color, boxShadow: `0 0 12px ${view.color}` }} />
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography variant="overline" sx={{ color: 'text.secondary', lineHeight: 1.2 }}>
              {view.kind}
            </Typography>
            <Typography id="txn-title" variant="h5" noWrap>
              {view.title}
            </Typography>
          </Box>
          <IconButton aria-label="Close" onClick={onClose}>
            <Iconify icon="mingcute:close-line" />
          </IconButton>
        </Box>
        <Box sx={{ mt: 1.5, display: 'flex', gap: 3, flexWrap: 'wrap' }}>
          <Stat label="Total" value={money(total)} />
          <Stat label="Transactions" value={String(rows.length)} />
          <Stat label="Your share" value={money(mine)} />
          {view.share !== undefined && <Stat label="Of all spending" value={`${(view.share * 100).toFixed(1)}%`} />}
        </Box>
      </Box>

      {/* the transactions */}
      <Box
        component={m.ul}
        initial="hidden"
        animate="show"
        variants={{ hidden: {}, show: { transition: { staggerChildren: 0.035, delayChildren: 0.12 } } }}
        aria-label={`${view.title} transactions`}
        sx={{ m: 0, p: 0, listStyle: 'none', overflowY: 'auto', maxHeight: phone ? 'none' : '52vh', flexGrow: 1 }}
      >
        {rows.length === 0 && (
          <Typography sx={{ p: 4, textAlign: 'center', color: 'text.secondary' }}>No transactions here.</Typography>
        )}
        {rows.map((e) => (
          <Box
            key={e.id}
            component={m.li}
            variants={{ hidden: { opacity: 0, x: -16 }, show: { opacity: 1, x: 0, transition: spring } }}
            sx={{ px: 3, py: 1.5, gap: 2, display: 'flex', alignItems: 'center', borderBottom: 1, borderColor: 'divider', '&:last-of-type': { borderBottom: 0 } }}
          >
            <Box sx={{ minWidth: 0, flexGrow: 1 }}>
              <Typography variant="subtitle2" sx={{ wordBreak: 'break-word' }}>
                {e.description || 'Expense'}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {shortDate(e.date)} · paid by {e.payer_id === userId ? 'you' : (e.payer ?? 'a former member')} · {e.participants}{' '}
                {e.participants === 1 ? 'person' : 'people'}
              </Typography>
              {view.kind === 'Month' && (
                <Box sx={{ mt: 0.5 }}>
                  <Label color="default">{e.category || 'Other'}</Label>
                </Box>
              )}
            </Box>
            <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
              <Typography variant="subtitle2">{money(e.amount)}</Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                you {money(e.your_share)}
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>

      <Box sx={{ px: 3, py: 2, gap: 1, display: 'flex', alignItems: 'center', borderTop: 1, borderColor: 'divider' }}>
        {view.note && (
          <Typography variant="caption" sx={{ color: 'text.secondary', flexGrow: 1 }}>
            {view.note}
          </Typography>
        )}
        <Box sx={{ flexGrow: 1 }} />
        <HeroButton tone="outline" onPress={onClose}>
          Close
        </HeroButton>
        <HeroButton onPress={onViewAll}>Open in Expenses</HeroButton>
      </Box>
    </Dialog>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
        {label}
      </Typography>
      <Typography variant="h6">{value}</Typography>
    </Box>
  );
}
