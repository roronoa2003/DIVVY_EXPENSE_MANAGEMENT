import { heroui } from '@heroui/theme';

// HeroUI palette aligned with the MUI theme (primary indigo #5B6CFF, secondary fuchsia #D946EF).
export default heroui({
  themes: {
    light: { colors: { primary: { DEFAULT: '#5B6CFF', foreground: '#FFFFFF' }, secondary: { DEFAULT: '#D946EF', foreground: '#FFFFFF' } } },
    dark: { colors: { primary: { DEFAULT: '#7E8BFF', foreground: '#FFFFFF' }, secondary: { DEFAULT: '#E36CF5', foreground: '#FFFFFF' } } },
  },
});
