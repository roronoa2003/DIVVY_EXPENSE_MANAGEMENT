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


  const chartColor = theme.palette[color].dark;

  const renderTrending = () =>
    percent === undefined ? null : (
    <Box
      sx={{
        top: 16,
        gap: 0.5,
        right: 16,
        display: 'flex',
        position: 'absolute',
        alignItems: 'center',
      }}
    >
      <Iconify width={20} icon={percent < 0 ? 'eva:trending-down-fill' : 'eva:trending-up-fill'} />
      <Box component="span" sx={{ typography: 'subtitle2' }}>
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
          p: 3,
          boxShadow: 'none',
          position: 'relative',
          height: 1,
          color: `${color}.darker`,
          backgroundColor: 'common.white',
          ...theme.applyStyles('dark', {
            color: `${color}.lighter`,
            backgroundColor: varAlpha(theme.vars.palette.background.paperChannel, 0.6),
          }),
          backgroundImage: `linear-gradient(135deg, ${varAlpha(theme.vars.palette[color].lighterChannel, 0.48)}, ${varAlpha(theme.vars.palette[color].lightChannel, 0.48)})`,
        }),
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...other}
    >
      <Box sx={{ width: 48, height: 48, mb: 3 }}>{icon}</Box>

      {renderTrending()}

      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'flex-end',
        }}
      >
        <Box sx={{ flexGrow: 1, minWidth: 112 }}>
          <Box sx={{ mb: 1, typography: 'subtitle2' }}>{title}</Box>

          <Box sx={{ typography: 'h4' }}>{count ? <CountUp value={count.value} format={count.format} /> : value}</Box>
        </Box>

        <Sparkline
          data={chart.series}
          categories={chart.categories}
          format={chart.format ?? count?.format}
          color={chartColor}
          label={`${title} trend`}
        />
      </Box>

      <SvgColor
        src="/assets/background/shape-square.svg"
        sx={{
          top: 0,
          left: -20,
          width: 240,
          zIndex: -1,
          height: 240,
          opacity: 0.24,
          position: 'absolute',
          color: `${color}.main`,
        }}
      />
    </Card>
    </Tilt>
  );
}
