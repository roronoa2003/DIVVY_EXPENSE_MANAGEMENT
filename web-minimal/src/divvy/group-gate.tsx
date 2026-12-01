import type { ReactNode } from 'react';

import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';
import LinearProgress from '@mui/material/LinearProgress';

import { usePathname } from 'src/routes/hooks';

import { PageMotion } from 'src/fx/motion';
import { DashboardContent } from 'src/layouts/dashboard';

import { Iconify } from 'src/components/iconify';

import { useDivvy } from './store';

import type { GroupDetail } from './types';

// ----------------------------------------------------------------------

type PageHeaderProps = {
  title: string;
  subtitle?: string;
  actions?: boolean;
};

export function PageHeader({ title, subtitle, actions = true }: PageHeaderProps) {
  const { openDialog, detail } = useDivvy();
  return (
    <Box sx={{ mb: { xs: 3, md: 5 }, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
      <Box sx={{ flexGrow: 1 }}>
        <Typography variant="h3" component="h1" className="fx-gradient-text" sx={{ letterSpacing: '-0.02em' }}>
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {actions && (
        <Box sx={{ display: 'flex', gap: 1.5 }}>
          <Button variant="outlined" color="inherit" disabled={!detail} onClick={() => openDialog('payment')}>
            Pay back
          </Button>
          <Button
            variant="contained"
            color="inherit"
            disabled={!detail}
            startIcon={<Iconify icon="mingcute:add-line" />}
            onClick={() => openDialog('expense')}
          >
            Add expense
          </Button>
        </Box>
      )}
    </Box>
  );
}

type GateProps = {
  title: string;
  children: (detail: GroupDetail) => ReactNode;
  maxWidth?: 'lg' | 'xl';
};

/** Shared page frame: header, loading bar, errors, empty state; renders `children` once data is ready. */
export function GroupGate({ title, children, maxWidth = 'xl' }: GateProps) {
  const { group, groupsLoading, detail, detailLoading, error, setError, userId, refresh, openDialog } = useDivvy();
  const pathname = usePathname();
  const subtitle = group ? `${group.name} · ${group.members} members` : undefined;

  return (
    <DashboardContent maxWidth={maxWidth}>
      <PageHeader title={title} subtitle={subtitle} />
      {(detailLoading || groupsLoading) && detail && <LinearProgress sx={{ mb: 2, height: 3 }} />}
      {error && (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
          onClose={() => setError('')}
          action={
            <Button color="inherit" size="small" onClick={refresh}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      )}
      {!group && !groupsLoading && userId && !error && (
        <Box sx={{ py: 10, textAlign: 'center' }}>
          <Typography variant="h6">No groups yet</Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
            Create a group to start tracking shared expenses, balances and budgets.
          </Typography>
          <Button variant="contained" color="inherit" onClick={() => openDialog('group')}>
            Create group
          </Button>
        </Box>
      )}
      {!detail && !error && (detailLoading || groupsLoading) && (
        <Grid container spacing={3} aria-busy="true" aria-label="Loading">
          {[0, 1, 2, 3].map((i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, md: 3 }}>
              <Skeleton variant="rounded" height={170} animation="wave" sx={{ borderRadius: 2 }} />
            </Grid>
          ))}
          <Grid size={{ xs: 12, md: 8 }}>
            <Skeleton variant="rounded" height={360} animation="wave" sx={{ borderRadius: 2 }} />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Skeleton variant="rounded" height={360} animation="wave" sx={{ borderRadius: 2 }} />
          </Grid>
        </Grid>
      )}
      {detail && <PageMotion motionKey={`${pathname}-${group?.id}`}>{children(detail)}</PageMotion>}
    </DashboardContent>
  );
}
