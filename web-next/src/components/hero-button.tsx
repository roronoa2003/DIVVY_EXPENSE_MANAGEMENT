'use client';

import type { ButtonProps } from '@heroui/button';

import { Button } from '@heroui/button';

// ----------------------------------------------------------------------

type Tone = 'gradient' | 'soft' | 'outline';

const TONES: Record<Tone, Pick<ButtonProps, 'color' | 'variant' | 'className'>> = {
  // HeroUI "shadow" button with a brand gradient — the primary call to action
  gradient: {
    color: 'primary',
    variant: 'shadow',
    className: 'bg-gradient-to-tr from-primary to-secondary text-white font-semibold shadow-lg shadow-primary/50',
  },
  // tinted, used for secondary actions (e.g. Scan bill)
  soft: { color: 'secondary', variant: 'flat', className: 'font-semibold' },
  // quiet outline (e.g. Pay back)
  outline: { color: 'default', variant: 'bordered', className: 'font-semibold' },
};

export type HeroButtonProps = ButtonProps & { tone?: Tone };

/**
 * HeroUI Button inside the MUI design: ripple, press scale and built-in loading spinner.
 * Styled through HeroUI's Tailwind theme, which uses the same primary/secondary colours as MUI.
 */
export function HeroButton({ tone = 'gradient', className, radius = 'lg', ...props }: HeroButtonProps) {
  const preset = TONES[tone];
  return (
    <Button
      radius={radius}
      color={preset.color}
      variant={preset.variant}
      // MUI defines a global --spacing (8px) that Tailwind v4 also uses for sizes; scope Tailwind's 0.25rem here.
      className={['[--spacing:0.25rem]', preset.className, className].filter(Boolean).join(' ')}
      {...props}
    />
  );
}
