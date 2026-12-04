'use client';

import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';
import { useColorScheme } from '@mui/material/styles';

// ----------------------------------------------------------------------

/** Animated sun ⇄ moon. */
export function ThemeToggle() {
  const { mode, systemMode, setMode } = useColorScheme();
  const dark = (mode === 'system' ? systemMode : mode) === 'dark';

  return (
    <Tooltip title={dark ? 'Light mode' : 'Dark mode'}>
      <IconButton aria-label="Toggle colour mode" onClick={() => {
          document.documentElement.classList.add('fx-theme-anim');
          setTimeout(() => document.documentElement.classList.remove('fx-theme-anim'), 700);
          setMode(dark ? 'light' : 'dark');
        }}>
        <Box
          component="svg"
          viewBox="0 0 24 24"
          sx={{
            width: 24,
            height: 24,
            color: dark ? 'warning.light' : 'secondary.main',
            transition: 'transform 600ms cubic-bezier(0.22, 1, 0.36, 1), color 400ms',
            transform: dark ? 'rotate(180deg)' : 'rotate(0deg)',
          }}
        >
          <mask id="fx-moon-mask">
            <rect width="24" height="24" fill="white" />
            <Box
              component="circle"
              r="9"
              fill="black"
              sx={{ transition: 'all 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
              cx={dark ? 30 : 17}
              cy={dark ? 0 : 7}
            />
          </mask>
          <Box
            component="circle"
            cx="12"
            cy="12"
            fill="currentColor"
            mask="url(#fx-moon-mask)"
            r={dark ? 5 : 9}
            sx={{ transition: 'r 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
          />
          <Box
            component="g"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            sx={{ transition: 'opacity 500ms, transform 600ms', transformOrigin: 'center', opacity: dark ? 1 : 0, transform: dark ? 'scale(1)' : 'scale(0.4)' }}
          >
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <line key={a} x1="12" y1="1.5" x2="12" y2="3.5" transform={`rotate(${a} 12 12)`} />
            ))}
          </Box>
        </Box>
      </IconButton>
    </Tooltip>
  );
}
