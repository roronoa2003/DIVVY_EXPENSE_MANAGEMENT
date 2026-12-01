'use client';

import type { GroupDetail } from 'src/divvy/types';
import type { TransactionsView } from './transactions-dialog';

import { memo, useState } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Grid from '@mui/material/Grid';
import { useTheme, useColorScheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import CardHeader from '@mui/material/CardHeader';

import { useDivvy } from 'src/divvy/store';
import { StaggerItem } from 'src/fx/motion';
import { AnimatedBar } from 'src/fx/motion-kit';
import { GroupGate } from 'src/divvy/group-gate';
import { useRouter } from 'src/routes/hooks';

import { money, shortDate, forMonth, CATEGORY_PALETTE, monthTitle, forCategory, monthlySeries, spendByCategory } from 'src/divvy/format';

import { TransactionsDialog } from './transactions-dialog';
import { AnalyticsOrderTimeline } from '../overview/analytics-order-timeline';
import { AnalyticsCurrentVisits } from '../overview/analytics-current-visits';
import { AnalyticsWebsiteVisits } from '../overview/analytics-website-visits';
import { AnalyticsWidgetSummary } from '../overview/analytics-widget-summary';
import { AnalyticsConversionRates } from '../overview/analytics-conversion-rates';

// ----------------------------------------------------------------------

const trend = (v: number[]) => {
  const [a, b] = v.slice(-2).reverse();
  return v.length >= 2 && b ? ((a - b) / b) * 100 : undefined;
};
const STATUS_TYPE: Record<string, string> = { completed: 'order2', pending: 'order4', rejected: 'order5' };

export function OverviewView() {
  const { userId, period } = useDivvy();
  return (
    <GroupGate title="Overview">
      {(d) => <Content d={d} userId={userId} allTime={period.mode === 'all'} />}
    </GroupGate>
  );
}

// Memoised so ApexCharts only re-render when the data changes, not on unrelated store updates.
const Content = memo(function Content({ d, userId, allTime }: { d: GroupDetail; userId: number | null; allTime: boolean }) {
  const theme = useTheme();
  const router = useRouter();
  const { setPeriod } = useDivvy();
  const series = monthlySeries(d.expenses);
  // slice colours: a fixed, widely-spaced palette (see CATEGORY_PALETTE) so neighbouring slices are easy to tell apart,
  // plus a thin gap in the card's own colour between slices. The popup uses the exact colour of the slice you clicked.
  const pieColors = [...CATEGORY_PALETTE];
  const { mode, systemMode } = useColorScheme();
  const dark = (mode === 'system' ? systemMode : mode) === 'dark';
  const gap = dark ? (theme.colorSchemes.dark?.palette.background.paper ?? '#12132E') : '#FFFFFF';
  const [selected, setSelected] = useState<{ kind: 'category' | 'month'; index: number } | null>(null);
  const categories = spendByCategory(d.expenses);
  const mine = Number(d.balances.find((b) => b.id === userId)?.balance || 0);
  const scope = allTime ? 'All time' : 'Selected month';
  const balances = [...d.balances].sort((a, b) => Number(b.balance) - Number(a.balance)).slice(0, 10);
  const capped = d.summary.count > d.expenses.length;

  const totalAll = d.expenses.reduce((sum, e) => sum + Number(e.amount), 0) || 1;
  const note = capped ? `Based on the latest ${d.expenses.length} of ${d.summary.count} expenses.` : undefined;
  let view: TransactionsView | null = null;
  let openAll = () => {};
  if (selected?.kind === 'category' && categories[selected.index]) {
    const label = categories[selected.index].label;
    const rows = forCategory(d.expenses, label);
    view = {
      kind: 'Category',
      title: label,
      color: pieColors[selected.index % pieColors.length],
      expenses: rows,
      share: rows.reduce((sum, e) => sum + Number(e.amount), 0) / totalAll,
      note,
    };
    openAll = () => router.push(`/expenses?category=${encodeURIComponent(label)}`);
  } else if (selected?.kind === 'month' && series.keys[selected.index]) {
    const key = series.keys[selected.index];
    const rows = forMonth(d.expenses, key);
    view = {
      kind: 'Month',
      title: monthTitle(key),
      color: theme.palette.primary.main,
      expenses: rows,
      share: rows.reduce((sum, e) => sum + Number(e.amount), 0) / totalAll,
      note,
    };
    openAll = () => {
      setPeriod((p) => ({ ...p, mode: 'month', month: key }));
      router.push('/expenses');
    };
  }

  return (
    <Grid container spacing={3}>
      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
        <StaggerItem>
        <AnalyticsWidgetSummary
          title="Group spend"
          value={money(d.summary.total)}
          count={{ value: Number(d.summary.total), format: money }}
          percent={trend(series.total)}
          icon={<img alt="Group spend" src="/assets/icons/glass/ic-glass-bag.svg" />}
          chart={{ categories: series.categories, series: series.total }}
        />
        </StaggerItem>
      </Grid>
      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
        <StaggerItem>
        <AnalyticsWidgetSummary
          title="Your share"
          value={money(d.summary.your_share)}
          count={{ value: Number(d.summary.your_share), format: money }}
          percent={trend(series.share)}
          color="secondary"
          icon={<img alt="Your share" src="/assets/icons/glass/ic-glass-users.svg" />}
          chart={{ categories: series.categories, series: series.share }}
        />
        </StaggerItem>
      </Grid>
      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
        <StaggerItem>
        <AnalyticsWidgetSummary
          title={mine > 0 ? 'You are owed' : mine < 0 ? 'You owe' : 'Your balance'}
          value={mine === 0 ? 'Settled' : money(Math.abs(mine))}
          count={mine === 0 ? undefined : { value: Math.abs(mine), format: money }}
          color={mine < 0 ? 'error' : 'success'}
          icon={<img alt="Balance" src="/assets/icons/glass/ic-glass-buy.svg" />}
          chart={{ categories: balances.map((b) => b.name), series: balances.map((b) => Number(b.balance)), format: money }}
        />
        </StaggerItem>
      </Grid>
      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
        <StaggerItem>
        <AnalyticsWidgetSummary
          title="Expenses"
          value={String(d.summary.count)}
          count={{ value: d.summary.count, format: (n) => String(Math.round(n)) }}
          color="warning"
          icon={<img alt="Expenses" src="/assets/icons/glass/ic-glass-message.svg" />}
          chart={{
            categories: series.categories,
            series: series.count,
            format: (n: number) => `${n} expense${n === 1 ? '' : 's'}`,
          }}
        />
        </StaggerItem>
      </Grid>

      <Grid size={{ xs: 12, md: 6, lg: 4 }}>
        <StaggerItem>
        {categories.length ? (
          <AnalyticsCurrentVisits
            title="Spend by category"
            subheader={`${scope}${capped ? ` · latest ${d.expenses.length} expenses` : ''} · click a slice`}
            onPick={(i) => setSelected({ kind: 'category', index: i })}
            chart={{ series: categories.slice(0, 6), colors: pieColors, options: { stroke: { width: 3, colors: [gap] } } }}
          />
        ) : (
          <EmptyCard title="Spend by category" text="No expenses yet." />
        )}
        </StaggerItem>
      </Grid>

      <Grid size={{ xs: 12, md: 6, lg: 8 }}>
        <StaggerItem>
        <AnalyticsWebsiteVisits
          title="Monthly spend"
          subheader="Group total vs. your share · click a month"
          onPick={(i) => setSelected({ kind: 'month', index: i })}
          chart={{
            categories: series.categories,
            series: [
              { name: 'Group total', data: series.total },
              { name: 'Your share', data: series.share },
            ],
          }}
        />
        </StaggerItem>
      </Grid>

      <Grid size={{ xs: 12, md: 6, lg: 8 }}>
        <StaggerItem>
        <AnalyticsConversionRates
          title="Member balances"
          subheader="Positive = owed money, negative = owes the group"
          chart={{
            categories: balances.map((b) => b.name),
            series: [{ name: 'Balance', data: balances.map((b) => Number(b.balance)) }],
            options: {
              // A shared tooltip is not supported on horizontal bars; per-bar tooltips are.
              tooltip: { shared: false, intersect: false, y: { formatter: (v: number) => money(v), title: { formatter: () => '' } } },
              dataLabels: { enabled: false },
              legend: { show: false },
              plotOptions: {
                bar: {
                  horizontal: true,
                  borderRadius: 3,
                  barHeight: '55%',
                  colors: {
                    ranges: [
                      { from: -1e9, to: -0.005, color: theme.palette.error.main },
                      { from: 0.005, to: 1e9, color: theme.palette.success.main },
                    ],
                  },
                },
              },
            },
          }}
        />
        </StaggerItem>
      </Grid>

      <Grid size={{ xs: 12, md: 6, lg: 4 }}>
        <StaggerItem>
        {d.payments.length ? (
          <AnalyticsOrderTimeline
            title="Recent repayments"
            list={d.payments.slice(0, 5).map((p) => ({
              id: String(p.id),
              type: STATUS_TYPE[p.status] ?? 'order1',
              title: `${p.payer ?? 'Former member'} → ${p.payee ?? 'Former member'} · ${money(p.amount)}`,
              time: p.date,
            }))}
          />
        ) : (
          <EmptyCard title="Recent repayments" text="No repayments yet." />
        )}
        </StaggerItem>
      </Grid>

      <Grid size={12}>
        <StaggerItem>
        <Card>
          <CardHeader title="Budgets" subheader={d.budgets.length ? undefined : 'No budgets for this period'} />
          <Box sx={{ p: 3, pt: 1, display: 'grid', gap: 3, gridTemplateColumns: { md: 'repeat(2, 1fr)' } }}>
            {d.budgets.map((b, i) => {
              const limit = Number(b.limit);
              const spent = Number(b.spent);
              const pct = limit ? (spent / limit) * 100 : 0;
              return (
                <Box key={`${b.category}-${b.start}-${i}`}>
                  <Box
                    sx={{
                      mb: 0.75,
                      gap: 0.25,
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'baseline',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Typography variant="subtitle2" sx={{ mr: 2 }}>
                      {b.category}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {money(spent)} of {money(limit)} · {shortDate(b.start)} – {shortDate(b.end)}
                    </Typography>
                  </Box>
                  <AnimatedBar
                    value={pct}
                    label={`${b.category} budget used`}
                    color={`var(--palette-${spent > limit ? 'error' : pct >= 80 ? 'warning' : 'success'}-main)`}
                  />
                </Box>
              );
            })}
          </Box>
        </Card>
        </StaggerItem>
      </Grid>
      {view && (
        <TransactionsDialog
          view={view}
          onClose={() => setSelected(null)}
          onViewAll={() => {
            openAll();
            setSelected(null);
          }}
        />
      )}
    </Grid>
  );
});

function EmptyCard({ title, text }: { title: string; text: string }) {
  return (
    <Card sx={{ height: 1 }}>
      <CardHeader title={title} />
      <Typography sx={{ p: 3, color: 'text.secondary' }}>{text}</Typography>
    </Card>
  );
}
