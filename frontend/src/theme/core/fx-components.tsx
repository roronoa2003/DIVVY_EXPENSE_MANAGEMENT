'use client';

import type { Theme, Components } from '@mui/material/styles';

import { varAlpha } from 'minimal-shared/utils';

// ----------------------------------------------------------------------
// Divvy FX layer, tuned for smoothness:
// - only transform / opacity are animated (GPU-composited, no layout or repaint per frame)
// - hover lift is a transform; the glow is a short shadow transition that only runs on hover
// - no backdrop-filter / blur on surfaces, no infinite animations
// Replaces the kit's MuiCard / MuiButton / MuiBackdrop / MuiTableCell overrides (originals kept).
// ----------------------------------------------------------------------

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

export const brandGradient = (theme: Theme, angle = 135) =>
  `linear-gradient(${angle}deg, ${theme.vars.palette.primary.main}, ${theme.vars.palette.secondary.main})`;

const MuiCard: Components<Theme>['MuiCard'] = {
  styleOverrides: {
    root: ({ theme }) => ({
      // kit originals
      zIndex: 0,
      position: 'relative',
      boxShadow: theme.vars.customShadows.card,
      borderRadius: theme.shape.borderRadius * 2,
      // theme accent: a thin brand-gradient line along the top edge + tinted hairline border
      border: `1px solid ${varAlpha(theme.vars.palette.primary.mainChannel, 0.10)}`,
      backgroundImage: `linear-gradient(90deg, ${theme.vars.palette.primary.main}, ${theme.vars.palette.secondary.main} 60%, ${theme.vars.palette.info.main})`,
      backgroundSize: '100% 3px',
      backgroundRepeat: 'no-repeat',
      // fx: lift + soft glow on hover (short transition, only while hovering)
      transition: `transform 240ms ${EASE}, box-shadow 240ms ${EASE}`,
      '@media (hover: hover)': {
        '&:hover': {
          transform: 'translate3d(0, -3px, 0)',
          boxShadow: `0 22px 44px -14px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.5)}, 0 0 0 1px ${varAlpha(theme.vars.palette.secondary.mainChannel, 0.22)}, ${theme.vars.customShadows.card}`,
        },
      },
    }),
  },
};

const MuiButton: Components<Theme>['MuiButton'] = {
  defaultProps: { disableElevation: true },
  styleOverrides: {
    root: {
      transition: `transform 160ms ${EASE}, background-color 200ms, color 200ms, border-color 200ms`,
      '&:active': { transform: 'scale(0.97)' },
    },
    containedInherit: ({ theme }) => ({
      position: 'relative',
      overflow: 'hidden',
      isolation: 'isolate',
      color: theme.vars.palette.common.white,
      backgroundImage: brandGradient(theme, 120),
      // shine sweep (transform only)
      '&::after': {
        content: '""',
        position: 'absolute',
        top: 0,
        left: 0,
        width: '40%',
        height: '100%',
        pointerEvents: 'none',
        transform: 'translate3d(-150%, 0, 0) skewX(-20deg)',
        background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent)',
        transition: `transform 600ms ${EASE}`,
      },
      '&:hover': { color: theme.vars.palette.common.white, backgroundImage: brandGradient(theme, 120) },
      '&:hover::after': { transform: 'translate3d(320%, 0, 0) skewX(-20deg)' },
      '&.Mui-disabled': { backgroundImage: 'none' },
    }),
    sizeLarge: { minHeight: 48 },
  },
};

const MuiBackdrop: Components<Theme>['MuiBackdrop'] = {
  styleOverrides: {
    root: ({ theme }) => ({ backgroundColor: varAlpha(theme.vars.palette.grey['900Channel'], 0.6) }),
    invisible: { background: 'transparent' },
  },
};

const MuiDialog: Components<Theme>['MuiDialog'] = {
  styleOverrides: {
    paper: { animation: `fx-pop-in 240ms ${EASE}` },
  },
};

const MuiPopover: Components<Theme>['MuiPopover'] = {
  styleOverrides: {
    paper: { animation: `fx-pop-in 180ms ${EASE}` },
  },
};

const MuiLinearProgress: Components<Theme>['MuiLinearProgress'] = {
  styleOverrides: {
    root: ({ theme }) => ({
      height: 8,
      borderRadius: 8,
      backgroundColor: varAlpha(theme.vars.palette.grey['500Channel'], 0.16),
    }),
    bar: { borderRadius: 8 },
  },
};

const MuiTableRow: Components<Theme>['MuiTableRow'] = {
  styleOverrides: {
    root: ({ theme }) => ({
      transition: 'background-color 160ms',
      '&.MuiTableRow-hover:hover': {
        backgroundColor: varAlpha(theme.vars.palette.primary.mainChannel, 0.05),
      },
    }),
  },
};

const MuiTableCell: Components<Theme>['MuiTableCell'] = {
  styleOverrides: {
    head: ({ theme }) => ({
      // kit original
      fontSize: theme.typography.pxToRem(14),
      color: theme.vars.palette.text.secondary,
      fontWeight: theme.typography.fontWeightSemiBold,
      backgroundColor: theme.vars.palette.background.neutral,
    }),
  },
};

const MuiToggleButton: Components<Theme>['MuiToggleButton'] = {
  styleOverrides: {
    root: ({ theme }) => ({
      transition: 'background-color 200ms, color 200ms',
      '&.Mui-selected, &.Mui-selected:hover': {
        color: theme.vars.palette.common.white,
        backgroundImage: brandGradient(theme, 120),
      },
    }),
  },
};

export const fxComponents = {
  MuiCard,
  MuiButton,
  MuiBackdrop,
  MuiDialog,
  MuiPopover,
  MuiLinearProgress,
  MuiTableRow,
  MuiTableCell,
  MuiToggleButton,
};
