'use client';

import { m, AnimatePresence } from 'motion/react';
import { useRef, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { post } from 'src/divvy/api';
import { useDivvy } from 'src/divvy/store';

import { Iconify } from 'src/components/iconify';

import { Mascot } from './mascot';

import type { Face } from './mascot';
import type { DivpalReply } from 'src/divvy/types';

// ----------------------------------------------------------------------

type Message = { id: number; role: 'user' | 'assistant'; text: string; reply?: DivpalReply };

const GREETING: DivpalReply = {
  kind: 'intro',
  mood: 'happy',
  rows: [],
  reply: 'Hi, I’m DIVPAL! 👋 I can tell you how much you owe and to whom, who owes you, your spending by category, and your totals. What would you like to know?',
};
const SUGGESTIONS = ['How much do I owe?', 'Who owes me?', 'Spending by category', 'What categories are there?', 'How much did I spend last month?', 'What’s my biggest expense?'];
const TONE: Record<string, string> = { good: 'success.main', bad: 'error.main', warn: 'warning.main' };

let nextId = 1;

export function Divpal() {
  const { userId } = useDivvy();
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  // on phones the mascot is smaller and skips the greeting bubble, so it never covers the page
  const phone = useMediaQuery(theme.breakpoints.down('sm'));
  const [messages, setMessages] = useState<Message[]>([{ id: 0, role: 'assistant', text: GREETING.reply, reply: GREETING }]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [mood, setMood] = useState<Face | null>(null);
  const [hint, setHint] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const moodTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // one friendly wave when you first arrive
  useEffect(() => {
    const seen = `divvy.u${userId}.divpal.waved`;
    try {
      if (localStorage.getItem(seen)) return undefined;
      const show = setTimeout(() => setHint(true), 2500);
      const hide = setTimeout(() => {
        setHint(false);
        localStorage.setItem(seen, '1');
      }, 11000);
      return () => {
        clearTimeout(show);
        clearTimeout(hide);
      };
    } catch {
      return undefined;
    }
  }, [userId]);

  useEffect(() => {
    const el = log.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    else el.scrollTop = el.scrollHeight;
  }, [messages, pending, open]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const face: Face = pending ? 'thinking' : (mood ?? 'idle');

  const setTimedMood = useCallback((next: Face | null, ms = 4500) => {
    clearTimeout(moodTimer.current);
    setMood(next);
    if (next) moodTimer.current = setTimeout(() => setMood(null), ms);
  }, []);

  const ask = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || pending) return;
      setDraft('');
      const asked: Message = { id: nextId++, role: 'user', text: question };
      setMessages((list) => [...list, asked]);
      setPending(true);
      setMood(null);
      const history = [...messages, asked].slice(-9, -1).map((x) => ({ role: x.role, text: x.text }));
      let reply: DivpalReply;
      try {
        reply = await post<DivpalReply>('/divpal/chat', { message: question, history });
      } catch (e) {
        reply = { kind: 'unknown', mood: null, rows: [], reply: (e as Error).message || 'I couldn’t reach the server just now. Please try again.' };
      }
      setPending(false);
      setMessages((list) => [...list, { id: nextId++, role: 'assistant', text: reply.reply, reply }]);
      setTimedMood(reply.mood === 'worried' ? 'worried' : reply.mood === 'happy' ? 'happy' : null);
    },
    [messages, pending, setTimedMood]
  );

  const showSuggestions = messages.length <= 3 && !pending;

  return (
    <Box
      sx={{
        right: { xs: 12, sm: 24 },
        bottom: { xs: 12, sm: 24 },
        zIndex: 1250,
        position: 'fixed',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 1.5,
        '@media print': { display: 'none' },
      }}
    >
      <AnimatePresence>
        {open && (
          <Box
            component={m.section}
            key="panel"
            role="dialog"
            aria-label="DIVPAL chat"
            aria-modal="false"
            initial={{ opacity: 0, scale: 0.82, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.88, y: 20, transition: { duration: 0.14 } }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            onKeyDown={(e: React.KeyboardEvent) => e.key === 'Escape' && setOpen(false)}
            sx={(theme) => ({
              width: { xs: 'calc(100vw - 24px)', sm: 380 },
              height: { xs: 'min(72vh, 560px)', sm: 540 },
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              transformOrigin: 'bottom right',
              borderRadius: 3,
              bgcolor: 'background.paper',
              border: 1,
              borderColor: 'divider',
              boxShadow: `0 28px 60px -16px rgba(0,0,0,0.45), 0 0 0 1px rgba(var(--palette-primary-mainChannel) / 0.18)`,
              ...theme.applyStyles('dark', { boxShadow: '0 28px 60px -16px rgba(0,0,0,0.8), 0 0 0 1px rgba(var(--palette-primary-mainChannel) / 0.3)' }),
            })}
          >
            {/* header */}
            <Box
              sx={{
                px: 2,
                py: 1.25,
                gap: 1.25,
                display: 'flex',
                alignItems: 'center',
                color: 'common.white',
                backgroundImage: 'linear-gradient(120deg, var(--palette-primary-dark), var(--palette-secondary-dark))',
              }}
            >
              <Box sx={{ width: 46, height: 46, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.18)', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
                <Mascot face={face} size={40} />
              </Box>
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography variant="subtitle1" sx={{ lineHeight: 1.1, letterSpacing: '0.04em', fontWeight: 800 }}>
                  DIVPAL
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.85 }}>
                  {pending ? 'thinking…' : 'your spending sidekick'}
                </Typography>
              </Box>
              <Tooltip title="Close">
                <IconButton size="small" aria-label="Close DIVPAL" onClick={() => setOpen(false)} sx={{ color: 'common.white' }}>
                  <Iconify icon="mingcute:close-line" width={20} />
                </IconButton>
              </Tooltip>
            </Box>

            {/* conversation */}
            <Box ref={log} role="log" aria-live="polite" aria-label="Conversation" sx={{ flexGrow: 1, overflowY: 'auto', p: 2, display: 'flex', flexDirection: 'column', gap: 1.25, bgcolor: 'background.neutral' }}>
              {messages.map((msg) => (
                <Bubble key={msg.id} msg={msg} />
              ))}
              {pending && (
                <Box component={m.div} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} aria-label="Waiting for an answer" sx={{ alignSelf: 'flex-start', px: 1.75, py: 1.25, borderRadius: '16px 16px 16px 4px', bgcolor: 'background.paper', boxShadow: 1, display: 'flex', gap: 0.6 }}>
                  {[0, 1, 2].map((i) => (
                    <Box key={i} component={m.span} animate={{ y: [0, -5, 0], opacity: [0.4, 1, 0.4] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'primary.main' }} />
                  ))}
                </Box>
              )}
              {showSuggestions && (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 0.5 }}>
                  {SUGGESTIONS.map((s, i) => (
                    <Box
                      key={s}
                      component={m.button}
                      type="button"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.15 + i * 0.05 }}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => ask(s)}
                      sx={{ px: 1.25, py: 0.5, borderRadius: 5, cursor: 'pointer', typography: 'caption', fontWeight: 'fontWeightSemiBold', color: 'primary.main', bgcolor: 'background.paper', border: 1, borderColor: 'primary.main', font: 'inherit', fontSize: 12.5 }}
                    >
                      {s}
                    </Box>
                  ))}
                </Box>
              )}
            </Box>

            {/* input */}
            <Box
              component="form"
              onSubmit={(e: React.FormEvent) => {
                e.preventDefault();
                ask(draft);
              }}
              sx={{ p: 1.25, gap: 0.75, display: 'flex', alignItems: 'center', borderTop: 1, borderColor: 'divider' }}
            >
              <Box
                ref={input}
                component="input"
                value={draft}
                maxLength={500}
                placeholder="Ask about your spending…"
                aria-label="Ask DIVPAL"
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDraft(e.target.value)}
                sx={{ flexGrow: 1, minWidth: 0, px: 1.5, py: 1, font: 'inherit', fontSize: 14.5, color: 'text.primary', bgcolor: 'background.neutral', border: 1, borderColor: 'divider', borderRadius: 5, outline: 'none', '&:focus': { borderColor: 'primary.main' } }}
              />
              <IconButton type="submit" aria-label="Send" disabled={!draft.trim() || pending} sx={{ color: 'common.white', backgroundImage: 'linear-gradient(135deg, var(--palette-primary-main), var(--palette-secondary-main))', '&.Mui-disabled': { opacity: 0.4, color: 'common.white' } }}>
                <SendIcon />
              </IconButton>
            </Box>
            <Typography variant="caption" sx={{ px: 2, pb: 1, color: 'text.disabled', textAlign: 'center' }}>
              Read-only: I can look things up, but I can’t change anything.
            </Typography>
          </Box>
        )}
      </AnimatePresence>

      {/* the mascot */}
      <Box sx={{ position: 'relative' }}>
        <AnimatePresence>
          {hint && !open && !phone && (
            <Box
              component={m.div}
              key="hint"
              initial={{ opacity: 0, scale: 0.6, x: 20 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ type: 'spring', stiffness: 380, damping: 20 }}
              role="status"
              sx={{ position: 'absolute', right: 'calc(100% - 6px)', bottom: 26, width: 190, px: 1.5, py: 1, borderRadius: '14px 14px 4px 14px', bgcolor: 'background.paper', color: 'text.primary', typography: 'body2', boxShadow: 6, border: 1, borderColor: 'divider' }}
            >
              Hi! I’m <b>DIVPAL</b>. Ask me what you owe 💸
            </Box>
          )}
        </AnimatePresence>
        <Tooltip title={open ? 'Close DIVPAL' : 'Chat with DIVPAL'} placement="left">
          <Box
            component={m.button}
            type="button"
            aria-label={open ? 'Close DIVPAL chat' : 'Open DIVPAL chat'}
            aria-expanded={open}
            onClick={() => {
              setHint(false);
              setOpen((o) => !o);
            }}
            whileHover={{ scale: 1.1, rotate: [0, -6, 6, -3, 0], transition: { duration: 0.5 } }}
            whileTap={{ scale: 0.88 }}
            initial={{ scale: 0, rotate: -40 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.6 }}
            sx={{ p: 0, border: 0, cursor: 'pointer', background: 'none', display: 'block', filter: 'drop-shadow(0 10px 14px rgba(0,0,0,0.35))' }}
          >
            <Mascot face={face} size={phone ? 60 : 88} />
          </Box>
        </Tooltip>
      </Box>
    </Box>
  );
}

// ----------------------------------------------------------------------

function Bubble({ msg }: { msg: Message }) {
  const mine = msg.role === 'user';
  const rows = msg.reply?.rows ?? [];
  return (
    <Box
      component={m.div}
      initial={{ opacity: 0, y: 10, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
      data-role={msg.role}
      sx={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '92%' }}
    >
      <Box
        sx={{
          px: 1.75,
          py: 1.1,
          typography: 'body2',
          lineHeight: 1.5,
          wordBreak: 'break-word',
          borderRadius: mine ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
          color: mine ? 'common.white' : 'text.primary',
          bgcolor: mine ? undefined : 'background.paper',
          backgroundImage: mine ? 'linear-gradient(135deg, var(--palette-primary-main), var(--palette-secondary-main))' : undefined,
          boxShadow: 1,
        }}
      >
        {msg.text}
        {rows.length > 0 && (
          <Box component="ul" aria-label="Details" sx={{ m: 0, mt: 1, p: 0, listStyle: 'none', display: 'grid', gap: 0.75 }}>
            {rows.map((r, i) => (
              <Box
                key={`${r.label}-${i}`}
                component={m.li}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.12 + i * 0.04 }}
                sx={{ gap: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', pt: 0.75, borderTop: 1, borderColor: 'divider' }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2" sx={{ lineHeight: 1.25 }}>
                    {r.label}
                  </Typography>
                  {r.sub && (
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', lineHeight: 1.3 }}>
                      {r.sub}
                    </Typography>
                  )}
                </Box>
                {r.value && (
                  <Typography variant="subtitle2" sx={{ flexShrink: 0, color: r.tone ? TONE[r.tone] : 'text.primary' }}>
                    {r.value}
                  </Typography>
                )}
              </Box>
            ))}
          </Box>
        )}
      </Box>
    </Box>
  );
}

const svgProps = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

function SendIcon() {
  return (
    <svg {...svgProps}>
      <path d="M4 12 20 4l-4 16-4-6-8-2Z" />
    </svg>
  );
}
