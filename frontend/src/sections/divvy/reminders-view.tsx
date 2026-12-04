'use client';

import { useState } from 'react';
import { m } from 'motion/react';

import Box from '@mui/material/Box';
import Alert from '@mui/material/Alert';
import Typography from '@mui/material/Typography';

import { money } from 'src/divvy/format';
import { DashboardContent } from 'src/layouts/dashboard';

import { PageHeader } from 'src/divvy/group-gate';

import { DigestCard } from './reminders/digest-card';
import { StickyNote, isDue } from './reminders/sticky-note';
import { useReminders } from './reminders/use-reminders';
import { DigestPreviewDialog } from './reminders/digest-preview-dialog';

// ----------------------------------------------------------------------

export function RemindersView() {
  const { data, error, saved, patchNote, saveDigest } = useReminders();
  const [preview, setPreview] = useState(false);

  // notes that are due or owe money float to the top-left of the board
  const cards = data
    ? [...data.groups].sort(
        (a, b) =>
          Number(isDue(b.note)) - Number(isDue(a.note)) ||
          Number(b.note.done === false && Number(b.owe) > 0) - Number(a.note.done === false && Number(a.owe) > 0) ||
          Number(b.owe) - Number(a.owe)
      )
    : [];
  const owing = data?.groups.filter((g) => Number(g.owe) > 0).length ?? 0;

  return (
    <DashboardContent maxWidth="xl">
      <PageHeader
        title="Reminders"
        subtitle={
          data
            ? owing
              ? `You owe ${money(data.total_owe)} across ${owing} group${owing === 1 ? '' : 's'} — pin a note for each so nothing slips.`
              : 'You are all settled up. Pin a note to remember anything about a group.'
            : 'Loading your groups…'
        }
        actions={false}
      />
      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      <Box
        component={m.div}
        aria-label="Reminders pinboard"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        sx={(theme) => ({
          position: 'relative',
          p: { xs: 2.5, md: 5 },
          borderRadius: 2,
          // cork: three offset dot layers + a soft light sweep (all static, painted once)
          backgroundColor: '#c99a68',
          backgroundImage: [
            'radial-gradient(rgba(96,58,22,0.34) 1px, transparent 1.7px)',
            'radial-gradient(rgba(255,238,205,0.34) 1px, transparent 1.7px)',
            'radial-gradient(rgba(70,40,12,0.24) 2px, transparent 2.8px)',
            'linear-gradient(135deg, rgba(255,255,255,0.14), rgba(0,0,0,0.12))',
          ].join(','),
          backgroundSize: '9px 9px, 13px 13px, 23px 23px, 100% 100%',
          backgroundPosition: '0 0, 4px 6px, 9px 3px, 0 0',
          // wooden frame
          boxShadow:
            'inset 0 0 0 11px #7a4a22, inset 0 0 0 13px #b07a42, inset 0 10px 36px rgba(0,0,0,0.4), 0 24px 44px -22px rgba(0,0,0,0.55)',
          ...theme.applyStyles('dark', {
            backgroundColor: '#8a6440',
            boxShadow:
              'inset 0 0 0 11px #4a2d14, inset 0 0 0 13px #7c5126, inset 0 10px 36px rgba(0,0,0,0.55), 0 24px 44px -22px rgba(0,0,0,0.8)',
          }),
        })}
      >
        {!data && !error && (
          <Typography sx={{ color: '#3a2f1a', fontFamily: '"Caveat", cursive', fontSize: 28, p: 3 }}>pinning up your notes…</Typography>
        )}
        {data && (
          <Box
            sx={{
              display: 'grid',
              gap: { xs: '44px 22px', md: '52px 34px' },
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(270px, 1fr))' },
              px: { xs: 1.5, md: 2 },
              pt: 2.5,
              pb: 2,
            }}
          >
            <DigestCard digest={data.digest} savedAt={saved[-1]} onChange={saveDigest} onPreview={() => setPreview(true)} />
            {cards.map((card, i) => (
              <StickyNote
                key={card.group_id}
                card={card}
                index={i + 1}
                savedAt={saved[card.group_id]}
                onChange={(patch, immediate) => patchNote(card.group_id, patch, immediate)}
              />
            ))}
            {cards.length === 0 && (
              <Typography sx={{ color: '#3a2f1a', fontFamily: '"Caveat", cursive', fontSize: 30, gridColumn: '1 / -1', textAlign: 'center', py: 6 }}>
                you are not in any groups yet — create one from the sidebar and its note will appear here
              </Typography>
            )}
          </Box>
        )}
      </Box>

      {preview && <DigestPreviewDialog onClose={() => setPreview(false)} />}
    </DashboardContent>
  );
}
