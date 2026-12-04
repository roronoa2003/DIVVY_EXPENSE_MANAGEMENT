import { redirect } from 'next/navigation';

import { auth } from 'src/auth';

import { DashboardShell } from './dashboard-shell';

// Defence in depth: the proxy already redirects guests, the layout re-checks on the server.
export default async function Layout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect('/sign-in');
  return <DashboardShell>{children}</DashboardShell>;
}
