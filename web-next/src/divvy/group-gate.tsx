'use client';

import type { ReactNode } from 'react';

import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Skeleton from '@mui/material/Skeleton';
import Typography from '@mui/material/Typography';
import LinearProgress from '@mui/material/LinearProgress';

import { usePathname } from 'src/routes/hooks';

import { m } from 'motion/react';

import { spring, PageMotion } from 'src/fx/motion';
import { DashboardContent } from 'src/layouts/dashboard';

import { Iconify } from 'src/components/iconify';
import { HeroButton } from 'src/components/hero-button';

import { useDivvy } from './store';

import type { GroupDetail } from './types';

// ----------------------------------------------------------------------

export function CameraIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

const btnVariants = { hidden: { opacity: 0, y: 14, scale: 0.9 }, show: { opacity: 1, y: 0, scale: 1, transition: spring } };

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
        <m.div key={title} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={spring}>
          <Typography variant="h3" component="h1" className="fx-gradient-text" sx={{ letterSpacing: '-0.02em' }}>
            {title}
          </Typography>
        </m.div>
        {subtitle && (
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {actions && (
        <Box
          component={m.div}
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.12 } } }}
          className="fx-page-actions"
          sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap' }}
        >
          <m.div variants={btnVariants} whileHover={{ y: -3 }} whileTap={{ scale: 0.95 }}>
          <HeroButton tone="outline" isDisabled={!detail} onPress={() => openDialog('payment')}>
            Pay back
          </HeroButton>
          </m.div>
          <m.div variants={btnVariants} whileHover={{ y: -3 }} whileTap={{ scale: 0.95 }}>
          <HeroButton tone="soft" isDisabled={!detail} startContent={<CameraIcon />} onPress={() => openDialog('scan')}>
            Scan bill
          </HeroButton>
          </m.div>
          <m.div variants={btnVariants} whileHover={{ y: -3 }} whileTap={{ scale: 0.95 }}>
          <HeroButton
            tone="gradient"
            isDisabled={!detail}
            startContent={<Iconify icon="mingcute:add-line" width={18} />}
            onPress={() => openDialog('expense')}
          >
            Add expense
          </HeroButton>
          </m.div>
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
