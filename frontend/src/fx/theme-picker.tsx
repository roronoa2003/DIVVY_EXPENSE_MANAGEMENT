'use client';

import { useState } from 'react';
import { m } from 'motion/react';

import Box from '@mui/material/Box';
import Popover from '@mui/material/Popover';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';

import { PRESETS } from 'src/theme/presets';
import { usePreset } from 'src/theme/preset-context';

// ----------------------------------------------------------------------

function Swatch({ colors, size = 36 }: { colors: string[]; size?: number }) {
  return (
    <Box
      aria-hidden
      sx={{
        width: size,
        height: size,
        borderRadius: '50%',
        flexShrink: 0,
        backgroundImage: `conic-gradient(from 210deg, ${colors[0]}, ${colors[1]}, ${colors[2]}, ${colors[0]})`,
        boxShadow: `0 6px 18px -4px ${colors[0]}99`,
      }}
    />
  );
}

/** Header button + popover to switch the live colour theme. */
export function ThemePicker() {
  const { preset, setPreset } = usePreset();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const current = PRESETS.find((p) => p.id === preset) ?? PRESETS[0];

  return (
    <>
      <Tooltip title="Colour theme">
        <IconButton aria-label="Colour theme" onClick={(e) => setAnchor(e.currentTarget)}>
          <m.span whileHover={{ rotate: 90, scale: 1.15 }} whileTap={{ scale: 0.9 }} style={{ display: 'inline-flex' }}>
            <Swatch size={22} colors={[current.primary, current.secondary, current.info]} />
          </m.span>
        </IconButton>
      </Tooltip>

      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 300, p: 1.5 } } }}
      >
        <Typography variant="overline" sx={{ px: 1, color: 'text.disabled' }}>
          Colour theme
        </Typography>
        <Box
          component={m.div}
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.05 } } }}
          sx={{ display: 'grid', gap: 0.5, mt: 0.5 }}
          role="radiogroup"
          aria-label="Colour theme"
        >
          {PRESETS.map((p) => {
            const on = p.id === preset;
            return (
              <Box
                key={p.id}
                component={m.button}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={p.name}
                variants={{ hidden: { opacity: 0, x: -12 }, show: { opacity: 1, x: 0 } }}
                whileHover={{ x: 4 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  setPreset(p.id);
                }}
                sx={{
                  p: 1,
                  gap: 1.5,
                  width: 1,
                  border: 1,
                  display: 'flex',
                  cursor: 'pointer',
                  textAlign: 'left',
                  alignItems: 'center',
                  borderRadius: 1.5,
                  color: 'text.primary',
                  bgcolor: on ? 'action.selected' : 'transparent',
                  borderColor: on ? 'primary.main' : 'transparent',
                  font: 'inherit',
                }}
              >
                <Swatch colors={[p.primary, p.secondary, p.info]} />
                <Box sx={{ flexGrow: 1 }}>
                  <Typography variant="subtitle2">{p.name}</Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {p.tagline}
                  </Typography>
                </Box>
                {on && (
                  <Box component="span" aria-hidden sx={{ color: 'primary.main', fontWeight: 'fontWeightBold' }}>
                    ✓
                  </Box>
                )}
              </Box>
            );
          })}
        </Box>
      </Popover>
    </>
  );
}
