import { DarkTheme, type Theme } from '@react-navigation/native';

import type { ShootingRating } from './api/types';

/** Dark, low-glare "darkroom" palette with golden-hour accents. */
export const colors = {
  background: '#0B0B0D',
  surface: '#16161A',
  surfaceRaised: '#1F1F25',
  border: '#2A2A31',
  text: '#F2EFE9',
  textMuted: '#9A968F',
  textFaint: '#6A675F',
  gold: '#F2B544',
  goldDeep: '#D9822B',
  goldSoft: 'rgba(242, 181, 68, 0.14)',
  blue: '#6F8FD8',
  blueSoft: 'rgba(111, 143, 216, 0.14)',
  danger: '#E5675C',
  success: '#7CC48A',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 6, md: 12, lg: 18, pill: 999 };

export const ratingColors: Record<ShootingRating, string> = {
  Excellent: colors.gold,
  Good: colors.success,
  Fair: '#C9B26B',
  Poor: colors.danger,
};

export const ratingLabels: Record<ShootingRating, string> = {
  Excellent: 'Doskonałe',
  Good: 'Dobre',
  Fair: 'Przeciętne',
  Poor: 'Słabe',
};

export const navigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.gold,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    notification: colors.goldDeep,
  },
};
