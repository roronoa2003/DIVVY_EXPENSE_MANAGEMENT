'use client';

import { SvgColor } from 'src/components/svg-color';

// ----------------------------------------------------------------------

const icon = (name: string) => <SvgColor src={`/assets/icons/navbar/${name}.svg`} />;

export type NavItem = {
  title: string;
  path: string;
  icon: React.ReactNode;
  info?: React.ReactNode;
};

export const navData: NavItem[] = [
  { title: 'Overview', path: '/', icon: icon('ic-analytics') },
  { title: 'Expenses', path: '/expenses', icon: icon('ic-cart') },
  { title: 'Balances', path: '/balances', icon: icon('ic-lock') },
  { title: 'Budgets', path: '/budgets', icon: icon('ic-blog') },
  { title: 'Members', path: '/members', icon: icon('ic-user') },
  { title: 'Reminders', path: '/reminders', icon: icon('ic-notes') },
];
