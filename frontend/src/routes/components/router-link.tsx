'use client';

import type { LinkProps } from 'next/link';

import Link from 'next/link';

// ----------------------------------------------------------------------

type RouterLinkProps = Omit<LinkProps, 'href'> &
  Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> & {
    href: string;
    ref?: React.Ref<HTMLAnchorElement>;
  };

/** The kit's link abstraction, now a Next.js <Link> (client-side navigation + prefetch). */
export function RouterLink({ href, ref, ...other }: RouterLinkProps) {
  return <Link ref={ref} href={href} {...other} />;
}
