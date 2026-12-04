'use client';

import { useRef, useState, useEffect } from 'react';
import { m, AnimatePresence } from 'motion/react';

import Box from '@mui/material/Box';

import { money } from 'src/divvy/format';

import type { ReminderCard, ReminderNote, StickyColor } from 'src/divvy/types';

// ----------------------------------------------------------------------

export const HAND = '"Caveat", "Segoe Script", "Bradley Hand", cursive';
export const COLORS: StickyColor[] = ['yellow', 'pink', 'mint', 'blue', 'orange', 'lavender'];
const PAPER: Record<StickyColor, { bg: string; shade: string }> = {
  yellow: { bg: '#FFF59D', shade: '#F4E27A' },
  pink: { bg: '#F8BBD9', shade: '#EFA0C4' },
  mint: { bg: '#B8F2CF', shade: '#9BE3B8' },
  blue: { bg: '#B5E1FA', shade: '#98D0F2' },
  orange: { bg: '#FFD29A', shade: '#F8BE78' },
  lavender: { bg: '#D9CCF5', shade: '#C6B5EE' },
};
/** Each group gets its own slight tilt (stable, so notes never jump around between renders). */
const TILTS = [-4, 3, -2.5, 4.5, -3.5, 2, -5, 3.2];
export const tiltFor = (groupId: number) => TILTS[groupId % TILTS.length];
export const colorFor = (card: ReminderCard, index: number): StickyColor => card.note.color ?? COLORS[index % COLORS.length];

const INK = '#3a2f1a';
const RED_INK = '#b3261e';
const GREEN_INK = '#1b6e3a';

/** Wall-clock "now" in the same format the datetime-local input uses. */
export const localNow = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const isDue = (note: ReminderNote) => !!note.remind_at && !note.done && note.remind_at <= localNow();

function Pin() {
  return (
    <Box
      aria-hidden
      sx={{
        top: -12,
        left: '50%',
        width: 26,
        height: 26,
        ml: '-13px',
        zIndex: 3,
        position: 'absolute',
        borderRadius: '50%',
        background: 'radial-gradient(circle at 34% 30%, #ff9a8f 0%, #e53935 45%, #8e0f0b 100%)',
        boxShadow: '0 6px 8px rgba(0,0,0,0.38), inset -2px -3px 4px rgba(0,0,0,0.25)',
        '&::after': {
          content: '""',
          top: 5,
          left: 6,
          width: 7,
          height: 5,
          borderRadius: '50%',
          position: 'absolute',
          background: 'rgba(255,255,255,0.7)',
          transform: 'rotate(-30deg)',
        },
      }}
    />
  );
}

type Props = {
  card: ReminderCard;
  index: number;
  savedAt?: number;
  onChange: (patch: Partial<ReminderNote>, immediate?: boolean) => void;
};

export function StickyNote({ card, index, savedAt, onChange }: Props) {
  const { note } = card;
  const tilt = tiltFor(card.group_id);
  const color = colorFor(card, index);
  const paper = PAPER[color];
  const owe = Number(card.owe);
  const owed = Number(card.owed_to_you);
  const due = isDue(note);

  // keep the textarea responsive: local draft, saved after a pause by the hook
  const [draft, setDraft] = useState(note.text);
  const last = useRef(note.text);
  useEffect(() => {
    if (note.text !== last.current) {
      last.current = note.text;
      setDraft(note.text);
    }
  }, [note.text]);

  const [showSaved, setShowSaved] = useState(false);
  useEffect(() => {
    if (!savedAt) return undefined;
    setShowSaved(true);
    const t = setTimeout(() => setShowSaved(false), 1600);
    return () => clearTimeout(t);
  }, [savedAt]);

  return (
    <Box
      component={m.article}
      aria-label={`Sticky note for ${card.name}`}
      initial={{ opacity: 0, y: -140, rotate: tilt * 3.5, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, rotate: tilt, scale: 1 }}
      transition={{ type: 'spring', stiffness: 150, damping: 13, mass: 0.9, delay: 0.08 + index * 0.09 }}
      whileHover={{ rotate: 0, scale: 1.04, y: -8, zIndex: 6, transition: { type: 'spring', stiffness: 320, damping: 20 } }}
      sx={{
        position: 'relative',
        minHeight: 330,
        p: '26px 22px 18px',
        color: INK,
        fontFamily: HAND,
        borderRadius: '3px 3px 14px 3px',
        backgroundColor: paper.bg,
        backgroundImage: `linear-gradient(170deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0) 38%), linear-gradient(0deg, ${paper.shade} 0%, rgba(0,0,0,0) 22%)`,
        boxShadow: '3px 10px 16px -4px rgba(0,0,0,0.38), 0 2px 3px rgba(0,0,0,0.2)',
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        transformOrigin: '50% 0%',
        // curled bottom-right corner
        '&::after': {
          content: '""',
          right: 0,
          bottom: 0,
          width: 34,
          height: 34,
          position: 'absolute',
          borderRadius: '0 0 14px 0',
          background: `linear-gradient(135deg, rgba(0,0,0,0) 50%, rgba(0,0,0,0.18) 50%, ${paper.shade} 78%)`,
        },
      }}
    >
      <Pin />

      <Box>
        <Box sx={{ fontFamily: HAND, fontWeight: 700, fontSize: 32, lineHeight: 1.12, wordBreak: 'break-word', textDecoration: note.done ? 'line-through' : 'none', textDecorationThickness: 2 }}>
          {card.name}
        </Box>
        <Box sx={{ fontFamily: HAND, fontSize: 20, lineHeight: 1.2, mt: 0.75, opacity: 0.7 }}>
          <span style={{ textTransform: 'capitalize' }}>{card.type}</span> · {card.members} people
        </Box>
      </Box>

      {/* what you owe */}
      <Box sx={{ minHeight: 92 }}>
        {owe > 0 ? (
          <>
            <Box sx={{ fontFamily: HAND, fontSize: 22, lineHeight: 1.2 }}>you owe</Box>
            <Box sx={{ fontFamily: HAND, fontWeight: 700, fontSize: 44, lineHeight: 1.15, mt: 0.75, color: RED_INK, position: 'relative', display: 'inline-block' }}>
              {money(owe)}
              <svg viewBox="0 0 120 10" width="100%" height="10" preserveAspectRatio="none" aria-hidden style={{ position: 'absolute', left: 0, bottom: -6 }}>
                <path d="M2 6 C 20 1, 30 10, 50 5 S 85 1, 118 6" fill="none" stroke={RED_INK} strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </Box>
            <Box sx={{ mt: 1, fontFamily: HAND, fontSize: 21, lineHeight: 1.15 }}>
              {card.pay_to.slice(0, 3).map((p) => (
                <Box key={p.name}>
                  → pay {p.name} <b>{money(p.amount)}</b>
                </Box>
              ))}
              {card.pay_to.length > 3 && <Box sx={{ opacity: 0.7 }}>…and {card.pay_to.length - 3} more</Box>}
            </Box>
          </>
        ) : owed > 0 ? (
          <>
            <Box sx={{ fontFamily: HAND, fontSize: 22, lineHeight: 1.2 }}>owed to you</Box>
            <Box sx={{ fontFamily: HAND, fontWeight: 700, fontSize: 44, lineHeight: 1.15, mt: 0.75, color: GREEN_INK }}>{money(owed)}</Box>
          </>
        ) : (
          <Box sx={{ fontFamily: HAND, fontWeight: 700, fontSize: 34, color: GREEN_INK, pt: 1 }}>all settled ✓</Box>
        )}
      </Box>

      {/* the reminder */}
      <Box
        component="textarea"
        aria-label={`Reminder for ${card.name}`}
        placeholder="write a reminder…"
        value={draft}
        maxLength={280}
        rows={3}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
          setDraft(e.target.value);
          last.current = e.target.value;
          onChange({ text: e.target.value });
        }}
        sx={{
          width: 1,
          resize: 'none',
          border: 'none',
          outline: 'none',
          color: INK,
          fontFamily: HAND,
          fontSize: 25,
          lineHeight: '30px',
          background: 'repeating-linear-gradient(transparent 0 29px, rgba(58,47,26,0.22) 29px 30px)',
          textDecoration: note.done ? 'line-through' : 'none',
          '&::placeholder': { color: 'rgba(58,47,26,0.45)' },
          '&:focus': { background: 'repeating-linear-gradient(rgba(255,255,255,0.35) 0 29px, rgba(58,47,26,0.3) 29px 30px)' },
        }}
      />

      {/* when */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', fontFamily: HAND, fontSize: 21 }}>
        <span aria-hidden>⏰</span>
        <Box
          component="input"
          type="datetime-local"
          aria-label={`Remind me about ${card.name} at`}
          value={note.remind_at ?? ''}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange({ remind_at: e.target.value || null }, true)}
          sx={{
            flex: '1 1 150px',
            minWidth: 0,
            fontFamily: HAND,
            fontSize: 20,
            color: INK,
            background: 'rgba(255,255,255,0.45)',
            border: '1px dashed rgba(58,47,26,0.5)',
            borderRadius: 1,
            px: 0.75,
            py: 0.25,
            '&:focus': { outline: '2px solid rgba(58,47,26,0.5)' },
          }}
        />
        <AnimatePresence>
          {due && (
            <Box
              component={m.span}
              initial={{ scale: 0, rotate: -20 }}
              animate={{ scale: 1, rotate: [-6, 6, -6] }}
              exit={{ scale: 0 }}
              transition={{ scale: { type: 'spring', stiffness: 400, damping: 14 }, rotate: { repeat: 3, duration: 0.5 } }}
              sx={{ color: RED_INK, fontWeight: 700 }}
            >
              due now!
            </Box>
          )}
        </AnimatePresence>
      </Box>

      {/* footer: colour dots + done */}
      <Box sx={{ mt: 'auto', pt: 0.5, display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <Box role="radiogroup" aria-label="Note colour" sx={{ display: 'flex', gap: 0.5 }}>
          {COLORS.map((c) => (
            <Box
              key={c}
              component="button"
              type="button"
              role="radio"
              aria-checked={c === color}
              aria-label={`${c} note`}
              onClick={() => onChange({ color: c }, true)}
              sx={{
                p: 0,
                width: 18,
                height: 18,
                cursor: 'pointer',
                borderRadius: '50%',
                background: PAPER[c].bg,
                border: c === color ? `2px solid ${INK}` : '1px solid rgba(58,47,26,0.45)',
                transition: 'transform 140ms',
                '&:hover': { transform: 'scale(1.25)' },
              }}
            />
          ))}
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <AnimatePresence>
          {showSaved && (
            <Box component={m.span} initial={{ opacity: 0 }} animate={{ opacity: 0.75 }} exit={{ opacity: 0 }} sx={{ fontFamily: HAND, fontSize: 18 }}>
              saved ✓
            </Box>
          )}
        </AnimatePresence>
        <Box
          component="label"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, cursor: 'pointer', fontFamily: HAND, fontSize: 23, fontWeight: 600, userSelect: 'none', zIndex: 2 }}
        >
          <Box
            component="input"
            type="checkbox"
            checked={note.done}
            aria-label={`Mark ${card.name} reminder done`}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange({ done: e.target.checked }, true)}
            sx={{ width: 20, height: 20, accentColor: GREEN_INK, cursor: 'pointer' }}
          />
          done
        </Box>
      </Box>

      {/* DONE stamp */}
      <AnimatePresence>
        {note.done && (
          <Box
            component={m.div}
            aria-hidden
            initial={{ scale: 2.4, opacity: 0, rotate: -30 }}
            animate={{ scale: 1, opacity: 0.88, rotate: -14 }}
            exit={{ scale: 1.6, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 16 }}
            sx={{
              top: '38%',
              left: '50%',
              ml: '-70px',
              width: 140,
              position: 'absolute',
              textAlign: 'center',
              color: GREEN_INK,
              fontFamily: HAND,
              fontWeight: 700,
              fontSize: 46,
              lineHeight: 1,
              letterSpacing: 3,
              border: `4px solid ${GREEN_INK}`,
              borderRadius: 2,
              py: 0.5,
              pointerEvents: 'none',
              mixBlendMode: 'multiply',
            }}
          >
            DONE
          </Box>
        )}
      </AnimatePresence>
    </Box>
  );
}
