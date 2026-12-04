import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import LinearProgress from '@mui/material/LinearProgress';

import { useDivvy } from 'src/divvy/store';
import { StaggerItem } from 'src/fx/motion';
import { GroupGate } from 'src/divvy/group-gate';
import { money, shortDate } from 'src/divvy/format';

import { Label } from 'src/components/label';

// ----------------------------------------------------------------------

export function BudgetsView() {
  const { period } = useDivvy();
  return (
    <GroupGate title="Budgets">
      {(d) =>
        d.budgets.length === 0 ? (
          <Box sx={{ py: 10, textAlign: 'center' }}>
            <Typography variant="h6">No budgets</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {period.mode === 'all'
                ? 'This group has no budgets.'
                : 'No budgets overlap the selected month. Switch the Expenses period to All time to see every budget.'}
            </Typography>
          </Box>
        ) : (
          <Grid container spacing={3}>
            {d.budgets.map((b, i) => {
              const limit = Number(b.limit);
              const spent = Number(b.spent);
              const pct = limit ? (spent / limit) * 100 : 0;
              const over = spent > limit;
              const color = over ? 'error' : pct >= 80 ? 'warning' : 'success';
              return (
                <Grid key={`${b.category}-${b.start}-${i}`} size={{ xs: 12, md: 6, xl: 4 }}>
                  <StaggerItem>
                  <Card sx={{ p: 3, height: 1 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Typography variant="h6">{b.category}</Typography>
                      <Label color={color}>{over ? 'Over budget' : pct >= 80 ? 'Near limit' : 'On track'}</Label>
                    </Box>
                    <Typography variant="h4" sx={{ mt: 1.5 }}>
                      {money(spent)}{' '}
                      <Typography component="span" variant="body2" sx={{ color: 'text.secondary' }}>
                        of {money(limit)}
                      </Typography>
                    </Typography>
                    <LinearProgress
                      variant="determinate"
                      value={Math.min(100, pct)}
                      color={color}
                      aria-label={`${b.category} budget used`}
                      sx={{ my: 2 }}
                    />
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                        {shortDate(b.start)} – {shortDate(b.end)}
                      </Typography>
                      <Typography variant="caption" sx={{ color: over ? 'error.main' : 'text.secondary' }}>
                        {money(Math.abs(limit - spent))} {over ? 'over' : 'left'}
                      </Typography>
                    </Box>
                  </Card>
                  </StaggerItem>
                </Grid>
              );
            })}
          </Grid>
        )
      }
    </GroupGate>
  );
}
