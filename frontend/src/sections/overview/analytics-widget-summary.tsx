'use client';

import type { CardProps } from '@mui/material/Card';
import type { PaletteColorKey } from 'src/theme/core';
import type { ChartOptions } from 'src/components/chart';

import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import { useTheme } from '@mui/material/styles';

import { fPercent } from 'src/utils/format-number';

import { Tilt } from 'src/fx/tilt';
import { CountUp } from 'src/fx/count-up';
import { m } from 'motion/react';

import { Sparkline } from 'src/fx/sparkline';

import { Iconify } from 'src/components/iconify';
import { SvgColor } from 'src/components/svg-color';

// ----------------------------------------------------------------------

type Props = CardProps & {
  title: string;
  /** Pre-formatted headline value, e.g. "$1,234.00". */
  value: string;
  /** When given, the headline animates (count-up) to this number using `format`. */
  count?: { value: number; format: (n: number) => string };
  percent?: number;
  color?: PaletteColorKey;
  icon: React.ReactNode;
  chart: {
    series: number[];
    categories: string[];
    /** how to show a hovered point's value (defaults to the headline formatter) */
    format?: (n: number) => string;
    options?: ChartOptions;
  };
};

export function AnalyticsWidgetSummary({
  sx,
  icon,
  title,
  value,
  count,
  chart,
  percent,
  color = 'primary',
  ...other
}: Props) {
  const theme = useTheme();


  const renderTrending = () =>
    percent === undefined ? null : (
    <Box
      sx={{
        top: { xs: 12, sm: 16 },
        gap: 0.5,
        right: { xs: 12, sm: 16 },
        display: 'flex',
        position: 'absolute',
        alignItems: 'center',
      }}
    >
      <Iconify width={20} icon={percent < 0 ? 'eva:trending-down-fill' : 'eva:trending-up-fill'} />
      <Box component="span" sx={{ typography: { xs: 'caption', sm: 'subtitle2' }, fontWeight: 600 }}>
        {percent > 0 && '+'}
        {fPercent(percent)}
      </Box>
    </Box>
  );

  return (
    <Tilt max={6}>
    <Card
      sx={[
        () => ({
          p: { xs: 2, sm: 3 },
          position: 'relative',
          height: 1,
          overflow: 'hidden',
          border: 'none',
          color: 'common.white',
          backgroundSize: '100% 100%',
          backgroundRepeat: 'no-repeat',
          // vivid: a rich two-stop gradient of the card colour, with a soft coloured glow
          backgroundImage: `linear-gradient(140deg, ${theme.vars.palette[color].main} 0%, ${theme.vars.palette[color].dark} 100%)`,
          boxShadow: `0 18px 36px -16px ${varAlpha(theme.vars.palette[color].mainChannel, 0.75)}`,
          '&:hover': {
            boxShadow: `0 26px 48px -16px ${varAlpha(theme.vars.palette[color].mainChannel, 0.95)}`,
          },
        }),
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...other}
    >
      <m.div whileHover={{ rotate: [0, -8, 8, -4, 0], scale: 1.12 }} transition={{ duration: 0.6 }} className="fx-stat-icon" style={{ transformOrigin: '50% 60%' }}>
        {icon}
      </m.div>

      {renderTrending()}

      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'flex-end',
        }}
      >
        <Box sx={{ flexGrow: 1, minWidth: { xs: 0, sm: 112 } }}>
          <Box sx={{ mb: { xs: 0.5, sm: 1 }, typography: { xs: 'caption', sm: 'subtitle2' }, fontWeight: 600 }}>{title}</Box>

          <Box sx={{ typography: { xs: 'h6', sm: 'h4' }, whiteSpace: 'nowrap' }}>{count ? <CountUp value={count.value} format={count.format} /> : value}</Box>
        </Box>

        <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
        <Sparkline
          data={chart.series}
          categories={chart.categories}
          format={chart.format ?? count?.format}
          color="#FFFFFF"
          label={`${title} trend`}
        />
        </Box>
      </Box>

      <SvgColor
        src="/assets/background/shape-square.svg"
        sx={{
          top: 0,
          left: -20,
          width: 240,
          zIndex: -1,
          height: 240,
          opacity: 0.2,
          position: 'absolute',
          color: 'common.white',
        }}
      />
    </Card>
    </Tilt>
  );
}
