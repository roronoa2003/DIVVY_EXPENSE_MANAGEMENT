'use client';

import { m } from 'motion/react';
import { useMemo, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import Avatar from '@mui/material/Avatar';
import InputBase from '@mui/material/InputBase';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import { useColorScheme } from '@mui/material/styles';

import { useRouter } from 'src/routes/hooks';

import { PRESETS } from 'src/theme/presets';
import { usePreset } from 'src/theme/preset-context';

import { useAuth } from 'src/divvy/auth';
import { useDivvy } from 'src/divvy/store';
import { initials } from 'src/divvy/format';

import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

type Command = { id: string; section: string; label: string; hint?: string; badge?: string; run: () => void };

const PAGES = [
  { label: 'Overview', path: '/' },
  { label: 'Expenses', path: '/expenses' },
  { label: 'Balances', path: '/balances' },
  { label: 'Budgets', path: '/budgets' },
  { label: 'Members', path: '/members' },
  { label: 'Reminders', path: '/reminders' },
];

/** ⌘K / Ctrl+K command palette: navigate, switch group or user, run actions. */
export function CommandPalette() {
  const router = useRouter();
  const { groups, setGroupId, openDialog, detail } = useDivvy();
  const { logout } = useAuth();
  const { setPreset } = usePreset();
  const { mode, systemMode, setMode } = useColorScheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('divvy:command-palette', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('divvy:command-palette', onOpen);
    };
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setQ('');
    setActive(0);
  }, []);

  const commands = useMemo<Command[]>(() => {
    const dark = (mode === 'system' ? systemMode : mode) === 'dark';
    const list: Command[] = [
      ...PAGES.map((p) => ({ id: `page-${p.path}`, section: 'Go to', label: p.label, hint: p.path, run: () => router.push(p.path) })),
      ...(detail
        ? [
            { id: 'act-expense', section: 'Actions', label: 'Add expense', hint: 'Split a new bill', run: () => openDialog('expense') },
            { id: 'act-pay', section: 'Actions', label: 'Pay back', hint: 'Record a repayment', run: () => openDialog('payment') },
            { id: 'act-scan', section: 'Actions', label: 'Scan a bill', hint: 'OCR + AI categorise & split', run: () => openDialog('scan') },
          ]
        : []),
      { id: 'act-group', section: 'Actions', label: 'Create group', hint: 'New shared ledger', run: () => openDialog('group') },
      ...PRESETS.map((p) => ({ id: `theme-${p.id}`, section: 'Theme', label: `${p.name} theme`, hint: p.tagline, run: () => setPreset(p.id) })),
      { id: 'act-theme', section: 'Actions', label: dark ? 'Switch to light mode' : 'Switch to dark mode', run: () => setMode(dark ? 'light' : 'dark') },
      ...groups.map((g) => ({ id: `group-${g.id}`, section: 'Groups', label: g.name, badge: g.type, run: () => setGroupId(g.id) })),
      ...(detail ? [{ id: 'act-invite', section: 'Actions', label: 'Add people by email', hint: 'Invite to this group', run: () => openDialog('invite') }] : []),
      { id: 'act-logout', section: 'Account', label: 'Sign out', run: () => logout() },
    ];
    return list;
  }, [router, groups, detail, mode, systemMode, setMode, openDialog, setGroupId, logout, setPreset]);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const filtered = term
      ? commands.filter((c) => `${c.section} ${c.label} ${c.hint ?? ''} ${c.badge ?? ''}`.toLowerCase().includes(term))
      : commands;
    return filtered.slice(0, 40);
  }, [commands, q]);

  const run = (c?: Command) => {
    if (!c) return;
    close();
    c.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[active]);
    }
  };

  useEffect(() => {
    document.getElementById(`cmd-${results[active]?.id}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, results]);

  let lastSection = '';

  return (
    <Dialog
      open={open}
      onClose={close}
      fullWidth
      maxWidth="sm"
      aria-label="Command palette"
      slotProps={{ paper: { sx: { position: 'absolute', top: '12vh', m: 0, overflow: 'hidden' } } }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2.5, py: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Iconify icon="eva:search-fill" width={22} sx={{ color: 'text.disabled' }} />
        <InputBase
          autoFocus
          fullWidth
          value={q}
          placeholder="Search pages, groups, people, actions…"
          inputProps={{ 'aria-label': 'Command search' }}
          onKeyDown={onKeyDown}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          sx={{ typography: 'h6', fontWeight: 400 }}
        />
        <Kbd>esc</Kbd>
      </Box>

      <Box role="listbox" sx={{ maxHeight: 420, overflowY: 'auto', p: 1 }}>
        {results.length === 0 && (
          <Typography sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>No results for “{q}”</Typography>
        )}
        {results.map((c, i) => {
          const header = c.section !== lastSection;
          lastSection = c.section;
          return (
            <Box key={c.id} component={m.div} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 36, delay: Math.min(i, 10) * 0.018 }}>
              {header && (
                <Typography variant="overline" sx={{ display: 'block', px: 1.5, pt: 1.5, pb: 0.5, color: 'text.disabled' }}>
                  {c.section}
                </Typography>
              )}
              <ButtonBase
                id={`cmd-${c.id}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => run(c)}
                sx={{
                  width: 1,
                  gap: 1.5,
                  px: 1.5,
                  py: 1.1,
                  borderRadius: 1.5,
                  position: 'relative',
                  justifyContent: 'flex-start',
                  textAlign: 'left',
                  '& > *:not(.cmd-hl)': { position: 'relative', zIndex: 1 },
                }}
              >
                {i === active && (
                  <m.span
                    className="cmd-hl"
                    layoutId="cmd-highlight"
                    transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      zIndex: 0,
                      borderRadius: 12,
                      background: 'var(--palette-action-selected)',
                      boxShadow: 'inset 3px 0 0 var(--palette-primary-main)',
                    }}
                  />
                )}
                <Avatar sx={{ width: 28, height: 28, fontSize: 12, bgcolor: i === active ? 'primary.main' : undefined }}>
                  {c.section === 'Go to' ? '→' : c.section === 'Actions' ? '⚡' : initials(c.label)}
                </Avatar>
                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap>
                    {c.label}
                  </Typography>
                  {c.hint && (
                    <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
                      {c.hint}
                    </Typography>
                  )}
                </Box>
                {c.badge && (
                  <Typography variant="caption" sx={{ color: 'text.secondary', textTransform: 'capitalize' }}>
                    {c.badge}
                  </Typography>
                )}
                {i === active && <Kbd>↵</Kbd>}
              </ButtonBase>
            </Box>
          );
        })}
      </Box>

      <Box sx={{ display: 'flex', gap: 2, px: 2.5, py: 1.25, borderTop: 1, borderColor: 'divider', typography: 'caption', color: 'text.secondary' }}>
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> navigate
        </span>
        <span>
          <Kbd>↵</Kbd> select
        </span>
        <Box component="span" sx={{ ml: 'auto' }}>
          Jump to any page, group or action
        </Box>
      </Box>
    </Dialog>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <Box
      component="kbd"
      sx={{
        px: 0.75,
        py: 0.1,
        minWidth: 22,
        textAlign: 'center',
        borderRadius: 0.75,
        typography: 'caption',
        fontFamily: 'inherit',
        border: 1,
        borderColor: 'divider',
        borderBottomWidth: 2,
        color: 'text.secondary',
      }}
    >
      {children}
    </Box>
  );
}

/** Header trigger that looks like a search field. */
export function CommandTrigger() {
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <ButtonBase
      aria-label="Open command palette"
      onClick={() => window.dispatchEvent(new Event('divvy:command-palette'))}
      sx={{
        gap: 1,
        px: 1.5,
        py: 0.75,
        borderRadius: 1.5,
        border: 1,
        borderColor: 'divider',
        color: 'text.secondary',
        typography: 'body2',
        transition: 'all 250ms',
        '&:hover': { borderColor: 'primary.main', color: 'text.primary', boxShadow: (t) => `0 0 0 4px rgba(${t.vars.palette.primary.mainChannel} / 0.16)` },
      }}
    >
      <Iconify icon="eva:search-fill" width={18} />
      <Box component="span" sx={{ display: { xs: 'none', md: 'inline' }, mr: 3 }}>
        Search or jump to…
      </Box>
      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
        <Kbd>{isMac ? '⌘K' : 'Ctrl K'}</Kbd>
      </Box>
    </ButtonBase>
  );
}
