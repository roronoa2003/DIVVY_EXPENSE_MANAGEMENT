import type { RouteObject } from 'react-router';

import { m } from 'motion/react';
import { lazy, Suspense } from 'react';
import { varAlpha } from 'minimal-shared/utils';
import { Outlet, useLocation } from 'react-router-dom';

import Box from '@mui/material/Box';
import LinearProgress, { linearProgressClasses } from '@mui/material/LinearProgress';

import { AuthLayout } from 'src/layouts/auth';
import { DashboardLayout } from 'src/layouts/dashboard';

import { AuthGuard, GuestGuard } from './components';

// ----------------------------------------------------------------------

export const OverviewPage = lazy(() => import('src/pages/overview'));
export const ExpensesPage = lazy(() => import('src/pages/expenses'));
export const BalancesPage = lazy(() => import('src/pages/balances'));
export const BudgetsPage = lazy(() => import('src/pages/budgets'));
export const MembersPage = lazy(() => import('src/pages/members'));
export const Page404 = lazy(() => import('src/pages/page-not-found'));
export const SignInPage = lazy(() => import('src/pages/sign-in'));
export const SignUpPage = lazy(() => import('src/pages/sign-up'));
export const JoinPage = lazy(() => import('src/pages/join'));

/** Auth pages swap with a soft spring (sign-in ⇄ sign-up ⇄ join). */
function AuthOutlet() {
  const { pathname } = useLocation();
  return (
    <m.div key={pathname} initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
      <Outlet />
    </m.div>
  );
}

const renderFallback = () => (
  <Box
    sx={{
      display: 'flex',
      flex: '1 1 auto',
      alignItems: 'center',
      justifyContent: 'center',
    }}
  >
    <LinearProgress
      sx={{
        width: 1,
        maxWidth: 320,
        bgcolor: (theme) => varAlpha(theme.vars.palette.text.primaryChannel, 0.16),
        [`& .${linearProgressClasses.bar}`]: { bgcolor: 'text.primary' },
      }}
    />
  </Box>
);

export const routesSection: RouteObject[] = [
  {
    element: (
      <AuthGuard>
        <DashboardLayout>
          <Suspense fallback={renderFallback()}>
            <Outlet />
          </Suspense>
        </DashboardLayout>
      </AuthGuard>
    ),
    children: [
      { index: true, element: <OverviewPage /> },
      { path: 'expenses', element: <ExpensesPage /> },
      { path: 'balances', element: <BalancesPage /> },
      { path: 'budgets', element: <BudgetsPage /> },
      { path: 'members', element: <MembersPage /> },
    ],
  },
  {
    element: (
      <AuthLayout>
        <Suspense fallback={renderFallback()}>
          <AuthOutlet />
        </Suspense>
      </AuthLayout>
    ),
    children: [
      { path: 'sign-in', element: <GuestGuard><SignInPage /></GuestGuard> },
      { path: 'sign-up', element: <GuestGuard><SignUpPage /></GuestGuard> },
      { path: 'join/:token', element: <JoinPage /> },
    ],
  },
  {
    path: '404',
    element: <Page404 />,
  },
  { path: '*', element: <Page404 /> },
];
