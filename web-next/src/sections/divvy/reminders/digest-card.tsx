'use client';

import { useState } from 'react';
import { m } from 'motion/react';

import Box from '@mui/material/Box';
import Switch from '@mui/material/Switch';

import { post } from 'src/divvy/api';
import { useDivvy } from 'src/divvy/store';

import { HeroButton } from 'src/components/hero-button';

import { HAND } from './sticky-note';

import type { DigestSettings } from 'src/divvy/types';

// ----------------------------------------------------------------------

const INK = '#2d2a3a';
const field = {
  fontFamily: HAND,
  fontSize: 24,
  color: INK,
  background: 'rgba(91,108,255,0.10)',
  border: '1px dashed rgba(45,42,58,0.5)',
  borderRadius: 1,
  px: 1,
  py: 0.25,
  '&:focus': { outline: '2px solid rgba(45,42,58,0.5)' },
} as const;

type Props = {
  digest: DigestSettings;
  savedAt?: number;
  onChange: (patch: Partial<Pick<DigestSettings, 'enabled' | 'weekday' | 'time' | 'budget_alerts'>>) => void;
  onPreview: () => void;
};

/** The "weekly email" index card pinned to the board. */
export function DigestCard({ digest, onChange, onPreview, savedAt }: Props) {
  const { notify } = useDivvy();
  const [sending, setSending] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const sendNow = async () => {
    setSending(true);
    try {
      const r = await post<{ sent_to: string }>('/reminders/digest-send', {});
      notify(`Sent to ${r.sent_to} ✉️`);
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setSending(false);
    }
  };

  const reason = !digest.can_email
    ? 'This is a sample account with no real inbox — use Preview to see the email.'
    : !digest.mail_configured
      ? 'The mail server isn’t set up yet (see .env.mail) — Preview still works.'
      : null;

  return (
    <Box
      component={m.section}
      aria-label="Weekly email settings"
      initial={{ opacity: 0, y: -120, rotate: 6 }}
      animate={{ opacity: 1, y: 0, rotate: -1.2 }}
      transition={{ type: 'spring', stiffness: 150, damping: 13 }}
      whileHover={{ rotate: 0, scale: 1.02, y: -4 }}
      sx={{
        position: 'relative',
        p: '26px 22px 18px 44px',
        color: INK,
        borderRadius: '4px',
        backgroundColor: '#fffdf7',
        backgroundImage:
          'repeating-linear-gradient(transparent 0 31px, rgba(80,120,220,0.28) 31px 32px), linear-gradient(90deg, transparent 32px, rgba(220,60,60,0.5) 32px 34px, transparent 34px)',
        backgroundPosition: '0 14px, 0 0',
        boxShadow: '3px 10px 16px -4px rgba(0,0,0,0.38), 0 2px 3px rgba(0,0,0,0.2)',
        fontFamily: HAND,
        gridColumn: { md: 'span 2' },
        alignSelf: 'start',
      }}
    >
      {/* paper clip */}
      <Box aria-hidden sx={{ position: 'absolute', top: -16, left: 54, width: 22, height: 52, border: '3px solid #9aa3b2', borderRadius: '12px', zIndex: 3, '&::after': { content: '""', position: 'absolute', top: 8, left: 3, right: 3, bottom: 14, border: '3px solid #9aa3b2', borderRadius: '8px' } }} />

      <Box sx={{ fontFamily: HAND, fontWeight: 700, fontSize: 36, lineHeight: 1 }}>weekly email ✉️</Box>
      <Box sx={{ fontFamily: HAND, fontSize: 22, opacity: 0.8 }}>
        every week I get a list of every group I still owe money in{digest.email ? ` → ${digest.email}` : ''}
      </Box>

      <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap', fontFamily: HAND, fontSize: 26 }}>
        <Switch
          checked={digest.enabled}
          onChange={(e) => onChange({ enabled: e.target.checked })}
          slotProps={{ input: { 'aria-label': 'Send the weekly email' } }}
        />
        <span>send on</span>
        <Box
          component="select"
          aria-label="Day of the week"
          value={digest.weekday}
          disabled={!digest.enabled}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange({ weekday: Number(e.target.value) })}
          sx={field}
        >
          {digest.weekdays.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </Box>
        <span>at</span>
        <Box
          component="input"
          type="time"
          aria-label="Time of day"
          value={digest.time}
          disabled={!digest.enabled}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => e.target.value && onChange({ time: e.target.value })}
          sx={field}
        />
        {savedAt ? <Box sx={{ fontSize: 20, opacity: 0.7 }}>saved ✓</Box> : null}
      </Box>

      <Box sx={{ mt: 0.5, display: 'flex', alignItems: 'center', gap: 1.25, fontFamily: HAND, fontSize: 25 }}>
        <Switch
          checked={digest.budget_alerts}
          onChange={(e) => onChange({ budget_alerts: e.target.checked })}
          slotProps={{ input: { 'aria-label': 'Budget warning emails' } }}
        />
        <span>
          warn me by email when a budget hits <b>50%</b>, <b>80%</b> or goes <b>over</b> 💸
        </span>
      </Box>

      <Box sx={{ mt: 1.5, display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <HeroButton tone="soft" size="sm" onPress={onPreview}>
          Preview email
        </HeroButton>
        <HeroButton size="sm" isLoading={sending} isDisabled={!digest.can_email || !digest.mail_configured} onPress={sendNow}>
          Send me one now
        </HeroButton>
        {permission === 'default' && (
          <HeroButton tone="outline" size="sm" onPress={async () => setPermission(await Notification.requestPermission())}>
            Allow browser alerts
          </HeroButton>
        )}
      </Box>
      {reason && <Box sx={{ mt: 1, fontFamily: HAND, fontSize: 20, color: '#8a4b00' }}>{reason}</Box>}
      {digest.last_sent && <Box sx={{ mt: 0.5, fontSize: 18, opacity: 0.65 }}>last sent {digest.last_sent.replace('T', ' ')}</Box>}
    </Box>
  );
}
