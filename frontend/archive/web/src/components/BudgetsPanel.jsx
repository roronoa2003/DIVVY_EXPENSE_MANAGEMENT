import { Box, Card, CardContent, Grid, LinearProgress, Stack, Typography, Chip } from '@mui/material';
import { useApp } from '../AppContext.jsx';
import { money, shortDate } from '../utils.js';

export default function BudgetsPanel() {
  const { detail, period } = useApp();
  if (!detail.budgets.length) {
    return <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>{period.mode === 'all' ? 'This group has no budgets.' : 'No budgets overlap this month. Switch the Expenses period to All time to see every budget.'}</Typography>;
  }
  return (
    <Grid container spacing={2}>
      {detail.budgets.map((b, i) => {
        const limit = Number(b.limit), spent = Number(b.spent), pct = limit ? (spent / limit) * 100 : 0;
        const over = spent > limit;
        const color = over ? 'error' : pct >= 80 ? 'warning' : 'success';
        return (
          <Grid key={`${b.category}-${b.start}-${i}`} size={{ xs: 12, md: 6, xl: 4 }}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="h6">{b.category}</Typography>
                  <Chip size="small" color={color} label={over ? 'Over budget' : pct >= 80 ? 'Near limit' : 'On track'} />
                </Stack>
                <Typography variant="h5" sx={{ mt: 1 }}>{money(spent)} <Typography component="span" color="text.secondary">of {money(limit)}</Typography></Typography>
                <LinearProgress variant="determinate" value={Math.min(100, pct)} color={color} aria-label={`${b.category} budget used`} sx={{ my: 1.5, height: 8, borderRadius: 4 }} />
                <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
                  <Typography variant="caption" color="text.secondary">{shortDate(b.start)} – {shortDate(b.end)}</Typography>
                  <Typography variant="caption" color={over ? 'error.main' : 'text.secondary'}>{money(Math.abs(limit - spent))} {over ? 'over' : 'left'}</Typography>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        );
      })}
    </Grid>
  );
}
