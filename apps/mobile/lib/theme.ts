import { mobileTheme, type MobileDesignTheme } from '@gla-canteen/shared/design/tokens';

export {
  createMobileTheme,
  designTokens,
  formatDisplayDate,
  formatInrMoney,
  mobileTheme,
  type MobileDesignTheme,
  type MobileTypographyStyle,
  type SemanticColorPair,
} from '@gla-canteen/shared/design/tokens';

/**
 * Legacy compatibility surface + canonical white-only MobileDesignTheme.
 * Light theme only per design specification (#FFFFFF background, dark status bar content).
 */
export interface AppThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  primarySoft: string;
  danger: string;
  dangerBg: string;
  warning: string;
  warningBg: string;
  success: string;
  successBg: string;
  info: string;
  infoBg: string;
  locked: string;
  lockedBg: string;
}

export interface AppTheme extends MobileDesignTheme {
  scheme: 'light';
  tokens: MobileDesignTheme;
  colors: MobileDesignTheme['colors'] & AppThemeColors;
  radius: {
    sm: number;
    md: number;
    lg: number;
    pill: number;
  };
}

export const LIGHT_THEME: AppTheme = {
  ...mobileTheme,
  scheme: 'light',
  tokens: mobileTheme,
  colors: {
    ...mobileTheme.colors,
    text: mobileTheme.colors.textPrimary,
    surfaceMuted: mobileTheme.colors.subtle,
    primary: mobileTheme.colors.accent.solid,
    primaryText: mobileTheme.colors.accent.onSolid,
    primarySoft: mobileTheme.colors.accent.soft,
    danger: mobileTheme.colors.danger.text,
    dangerBg: mobileTheme.colors.danger.soft,
    warning: mobileTheme.colors.warning.text,
    warningBg: mobileTheme.colors.warning.soft,
    success: mobileTheme.colors.success.text,
    successBg: mobileTheme.colors.success.soft,
    info: mobileTheme.colors.info.text,
    infoBg: mobileTheme.colors.info.soft,
    locked: mobileTheme.colors.locked.text,
    lockedBg: mobileTheme.colors.locked.soft,
  } as unknown as MobileDesignTheme['colors'] & AppThemeColors,
  radius: {
    sm: mobileTheme.radii.sm,
    md: mobileTheme.radii.md,
    lg: mobileTheme.radii.lg,
    pill: mobileTheme.radii.full,
  },
};

export function getAppTheme(_scheme: 'light' | 'dark' = 'light'): AppTheme {
  return LIGHT_THEME;
}

export function useAppTheme(): AppTheme {
  return LIGHT_THEME;
}
