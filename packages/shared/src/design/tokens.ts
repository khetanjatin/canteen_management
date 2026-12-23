/**
 * Shared Design System Tokens — Single Source of Truth for Web & Mobile.
 * Rebrand in this one file to update colors, Inter typography, spacing, radii, shadows, and motion.
 */

export const designTokens = {
  colors: {
    background: '#FFFFFF',
    surface: '#FAFAFA',
    subtle: '#F4F4F5',
    border: '#E4E4E7',
    textPrimary: '#18181B',
    textSecondary: '#52525B',
    textMuted: '#A1A1AA',
    accent: {
      solid: '#0F766E',
      hover: '#0D6A63',
      soft: '#E6F4F1',
      text: '#0F766E',
      onSolid: '#FFFFFF',
      ring: 'rgba(15, 118, 110, 0.30)',
    },
    web: {
      pageBg: '#F3F7F7',
      cardBg: '#FFFFFF',
      border: '#DCE5E5',
      tableHeaderBg: '#EEF4F4',
      tableHeaderText: '#3B5E5B',
      tableZebraBg: '#FAFCFC',
      sidebar: {
        bg: '#0F3D3A',
        logoBg: '#0B2F2D',
        hoverBg: '#164E4A',
        text: 'rgba(255, 255, 255, 0.72)',
        textActive: '#FFFFFF',
        indicator: '#5EEAD4',
        sectionLabel: 'rgba(153, 246, 228, 0.65)',
        iconIdle: '#6DB3AD',
        border: 'rgba(255, 255, 255, 0.08)',
      },
      topBarGradient: 'linear-gradient(90deg, #0F766E 0%, #10B981 100%)',
    },
    charts: {
      categorical: ['#0F766E', '#2563EB', '#D97706', '#7C3AED', '#E11D48', '#475569'] as const,
      grid: '#DCE5E5',
    },
    semantic: {
      success: {
        solid: '#16A34A',
        soft: '#DCFCE7',
        text: '#15803D',
        onSolid: '#FFFFFF',
      },
      emerald: {
        solid: '#059669',
        soft: '#D1FAE5',
        text: '#047857',
        onSolid: '#FFFFFF',
      },
      warning: {
        solid: '#CA8A04',
        soft: '#FEF9C3',
        text: '#854D0E',
        onSolid: '#FFFFFF',
      },
      orange: {
        solid: '#EA580C',
        soft: '#FFEDD5',
        text: '#C2410C',
        onSolid: '#FFFFFF',
      },
      danger: {
        solid: '#DC2626',
        soft: '#FEE2E2',
        text: '#B91C1C',
        onSolid: '#FFFFFF',
      },
      info: {
        solid: '#2563EB',
        soft: '#DBEAFE',
        text: '#1D4ED8',
        onSolid: '#FFFFFF',
      },
      purple: {
        solid: '#7C3AED',
        soft: '#EDE9FE',
        text: '#6D28D9',
        onSolid: '#FFFFFF',
      },
      indigo: {
        solid: '#4F46E5',
        soft: '#E0E7FF',
        text: '#4338CA',
        onSolid: '#FFFFFF',
      },
      locked: {
        solid: '#D97706',
        soft: '#FEF3C7',
        text: '#92400E',
        onSolid: '#FFFFFF',
      },
    },
  },
  typography: {
    fontFamily: {
      web: "var(--font-inter), 'Inter', ui-sans-serif, system-ui, -apple-system, sans-serif",
      mobile: {
        regular: 'Inter_400Regular',
        medium: 'Inter_500Medium',
        semibold: 'Inter_600SemiBold',
      },
    },
    weights: {
      regular: '400',
      medium: '500',
      semibold: '600',
    },
    numericVariant: 'tabular-nums' as const,
    scale: {
      caption: {
        fontSize: 11,
        lineHeight: 16,
        fontWeight: '500' as const,
        letterSpacingEm: 0.01,
        letterSpacingPx: 0.11,
      },
      small: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '400' as const,
        letterSpacingEm: 0.005,
        letterSpacingPx: 0.06,
      },
      body: {
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '400' as const,
        letterSpacingEm: 0,
        letterSpacingPx: 0,
      },
      bodyStrong: {
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '600' as const,
        letterSpacingEm: 0,
        letterSpacingPx: 0,
      },
      title: {
        fontSize: 16,
        lineHeight: 24,
        fontWeight: '600' as const,
        letterSpacingEm: -0.01,
        letterSpacingPx: -0.16,
      },
      heading: {
        fontSize: 20,
        lineHeight: 28,
        fontWeight: '600' as const,
        letterSpacingEm: -0.015,
        letterSpacingPx: -0.3,
      },
      display: {
        fontSize: 28,
        lineHeight: 36,
        fontWeight: '600' as const,
        letterSpacingEm: -0.02,
        letterSpacingPx: -0.56,
      },
    },
  },
  spacing: {
    baseUnit: 4,
    scale: {
      0: 0,
      1: 4,
      2: 8,
      3: 12,
      4: 16,
      5: 20,
      6: 24,
      8: 32,
      10: 40,
      12: 48,
    },
    pagePadding: {
      mobile: 16,
      web: 24,
    },
  },
  radii: {
    sm: 6,
    md: 8,
    lg: 12,
    full: 9999,
  },
  borders: {
    hairlineWidth: 1,
  },
  shadows: {
    default: 'none' as const,
    raised: {
      web: '0 4px 16px -2px rgba(24, 24, 27, 0.06), 0 2px 6px -1px rgba(24, 24, 27, 0.04)',
      mobile: {
        shadowColor: '#18181B',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 12,
        elevation: 3,
      },
    },
  },
  motion: {
    durations: {
      fast: 120,
      normal: 180,
      slow: 240,
    },
    easing: 'cubic-bezier(0.2, 0, 0, 1)',
    easingBezier: [0.2, 0, 0, 1] as const,
    rules: {
      allowedEffects: ['fade', 'slide'] as const,
      allowBounce: false as const,
    },
  },
} as const;

export type DesignTokens = typeof designTokens;

export interface SemanticColorPair {
  solid: string;
  soft: string;
  text: string;
  onSolid: string;
}

export interface MobileTypographyStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  fontWeight: '400' | '500' | '600';
  letterSpacing: number;
}

export interface MobileDesignTheme {
  colors: {
    background: string;
    surface: string;
    subtle: string;
    border: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: SemanticColorPair;
    success: SemanticColorPair;
    warning: SemanticColorPair;
    danger: SemanticColorPair;
    info: SemanticColorPair;
    locked: SemanticColorPair;
  };
  typography: {
    caption: MobileTypographyStyle;
    small: MobileTypographyStyle;
    body: MobileTypographyStyle;
    bodyStrong: MobileTypographyStyle;
    title: MobileTypographyStyle;
    heading: MobileTypographyStyle;
    display: MobileTypographyStyle;
    tabularNums: readonly ['tabular-nums'];
  };
  spacing: DesignTokens['spacing']['scale'];
  pagePadding: number;
  radii: DesignTokens['radii'];
  borderWidth: number;
  shadows: {
    none: Record<string, never>;
    raised: DesignTokens['shadows']['raised']['mobile'];
  };
  motion: DesignTokens['motion'];
}

function mobileFontForWeight(weight: '400' | '500' | '600'): string {
  if (weight === '600') return designTokens.typography.fontFamily.mobile.semibold;
  if (weight === '500') return designTokens.typography.fontFamily.mobile.medium;
  return designTokens.typography.fontFamily.mobile.regular;
}

export function createMobileTheme(tokens: DesignTokens = designTokens): MobileDesignTheme {
  const s = tokens.typography.scale;
  const toMobileStyle = (entry: (typeof s)[keyof typeof s]): MobileTypographyStyle => ({
    fontFamily: mobileFontForWeight(entry.fontWeight),
    fontSize: entry.fontSize,
    lineHeight: entry.lineHeight,
    fontWeight: entry.fontWeight,
    letterSpacing: entry.letterSpacingPx,
  });

  return {
    colors: {
      background: tokens.colors.background,
      surface: tokens.colors.surface,
      subtle: tokens.colors.subtle,
      border: tokens.colors.border,
      textPrimary: tokens.colors.textPrimary,
      textSecondary: tokens.colors.textSecondary,
      textMuted: tokens.colors.textMuted,
      accent: tokens.colors.accent,
      success: tokens.colors.semantic.success,
      warning: tokens.colors.semantic.warning,
      danger: tokens.colors.semantic.danger,
      info: tokens.colors.semantic.info,
      locked: tokens.colors.semantic.locked,
    },
    typography: {
      caption: toMobileStyle(s.caption),
      small: toMobileStyle(s.small),
      body: toMobileStyle(s.body),
      bodyStrong: toMobileStyle(s.bodyStrong),
      title: toMobileStyle(s.title),
      heading: toMobileStyle(s.heading),
      display: toMobileStyle(s.display),
      tabularNums: ['tabular-nums'],
    },
    spacing: tokens.spacing.scale,
    pagePadding: tokens.spacing.pagePadding.mobile,
    radii: tokens.radii,
    borderWidth: tokens.borders.hairlineWidth,
    shadows: {
      none: {},
      raised: tokens.shadows.raised.mobile,
    },
    motion: tokens.motion,
  };
}

export const mobileTheme: MobileDesignTheme = createMobileTheme();

/**
 * Tailwind CSS preset consumable in tailwind.config.{js,ts} or via @config in Tailwind v4.
 */
export const canteenTailwindPreset = {
  theme: {
    extend: {
      colors: {
        canvas: designTokens.colors.background,
        'web-canvas': designTokens.colors.web.pageBg,
        surface: designTokens.colors.surface,
        subtle: designTokens.colors.subtle,
        hairline: designTokens.colors.border,
        'web-border': designTokens.colors.web.border,
        'table-header': designTokens.colors.web.tableHeaderBg,
        'table-header-ink': designTokens.colors.web.tableHeaderText,
        'table-zebra': designTokens.colors.web.tableZebraBg,
        sidebar: {
          DEFAULT: designTokens.colors.web.sidebar.bg,
          logo: designTokens.colors.web.sidebar.logoBg,
          hover: designTokens.colors.web.sidebar.hoverBg,
          indicator: designTokens.colors.web.sidebar.indicator,
          icon: designTokens.colors.web.sidebar.iconIdle,
        },
        ink: {
          primary: designTokens.colors.textPrimary,
          secondary: designTokens.colors.textSecondary,
          muted: designTokens.colors.textMuted,
        },
        brand: {
          DEFAULT: designTokens.colors.accent.solid,
          hover: designTokens.colors.accent.hover,
          soft: designTokens.colors.accent.soft,
          text: designTokens.colors.accent.text,
          foreground: designTokens.colors.accent.onSolid,
        },
        status: {
          success: designTokens.colors.semantic.success.solid,
          'success-soft': designTokens.colors.semantic.success.soft,
          'success-text': designTokens.colors.semantic.success.text,
          emerald: designTokens.colors.semantic.emerald.solid,
          'emerald-soft': designTokens.colors.semantic.emerald.soft,
          'emerald-text': designTokens.colors.semantic.emerald.text,
          warning: designTokens.colors.semantic.warning.solid,
          'warning-soft': designTokens.colors.semantic.warning.soft,
          'warning-text': designTokens.colors.semantic.warning.text,
          orange: designTokens.colors.semantic.orange.solid,
          'orange-soft': designTokens.colors.semantic.orange.soft,
          'orange-text': designTokens.colors.semantic.orange.text,
          danger: designTokens.colors.semantic.danger.solid,
          'danger-soft': designTokens.colors.semantic.danger.soft,
          'danger-text': designTokens.colors.semantic.danger.text,
          info: designTokens.colors.semantic.info.solid,
          'info-soft': designTokens.colors.semantic.info.soft,
          'info-text': designTokens.colors.semantic.info.text,
          purple: designTokens.colors.semantic.purple.solid,
          'purple-soft': designTokens.colors.semantic.purple.soft,
          'purple-text': designTokens.colors.semantic.purple.text,
          indigo: designTokens.colors.semantic.indigo.solid,
          'indigo-soft': designTokens.colors.semantic.indigo.soft,
          'indigo-text': designTokens.colors.semantic.indigo.text,
          locked: designTokens.colors.semantic.locked.solid,
          'locked-soft': designTokens.colors.semantic.locked.soft,
          'locked-text': designTokens.colors.semantic.locked.text,
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        caption: [
          `${designTokens.typography.scale.caption.fontSize}px`,
          {
            lineHeight: `${designTokens.typography.scale.caption.lineHeight}px`,
            fontWeight: designTokens.typography.scale.caption.fontWeight,
            letterSpacing: `${designTokens.typography.scale.caption.letterSpacingEm}em`,
          },
        ],
        small: [
          `${designTokens.typography.scale.small.fontSize}px`,
          {
            lineHeight: `${designTokens.typography.scale.small.lineHeight}px`,
            fontWeight: designTokens.typography.scale.small.fontWeight,
            letterSpacing: `${designTokens.typography.scale.small.letterSpacingEm}em`,
          },
        ],
        body: [
          `${designTokens.typography.scale.body.fontSize}px`,
          {
            lineHeight: `${designTokens.typography.scale.body.lineHeight}px`,
            fontWeight: designTokens.typography.scale.body.fontWeight,
            letterSpacing: `${designTokens.typography.scale.body.letterSpacingEm}em`,
          },
        ],
        table: [
          '13px',
          {
            lineHeight: '18px',
            fontWeight: '400',
            letterSpacing: '0em',
          },
        ],
        stat: [
          '22px',
          {
            lineHeight: '28px',
            fontWeight: '600',
            letterSpacing: '-0.02em',
          },
        ],
        'body-strong': [
          `${designTokens.typography.scale.bodyStrong.fontSize}px`,
          {
            lineHeight: `${designTokens.typography.scale.bodyStrong.lineHeight}px`,
            fontWeight: designTokens.typography.scale.bodyStrong.fontWeight,
            letterSpacing: `${designTokens.typography.scale.bodyStrong.letterSpacingEm}em`,
          },
        ],
        title: [
          `${designTokens.typography.scale.title.fontSize}px`,
          {
            lineHeight: `${designTokens.typography.scale.title.lineHeight}px`,
            fontWeight: designTokens.typography.scale.title.fontWeight,
            letterSpacing: `${designTokens.typography.scale.title.letterSpacingEm}em`,
          },
        ],
        heading: [
          `${designTokens.typography.scale.heading.fontSize}px`,
          {
            lineHeight: `${designTokens.typography.scale.heading.lineHeight}px`,
            fontWeight: designTokens.typography.scale.heading.fontWeight,
            letterSpacing: `${designTokens.typography.scale.heading.letterSpacingEm}em`,
          },
        ],
        display: [
          `${designTokens.typography.scale.display.fontSize}px`,
          {
            lineHeight: `${designTokens.typography.scale.display.lineHeight}px`,
            fontWeight: designTokens.typography.scale.display.fontWeight,
            letterSpacing: `${designTokens.typography.scale.display.letterSpacingEm}em`,
          },
        ],
      },
      borderRadius: {
        ds: `${designTokens.radii.sm}px`,
        'ds-md': `${designTokens.radii.md}px`,
        'ds-lg': `${designTokens.radii.lg}px`,
        'ds-full': `${designTokens.radii.full}px`,
      },
      boxShadow: {
        none: designTokens.shadows.default,
        raised: designTokens.shadows.raised.web,
      },
      transitionDuration: {
        fast: `${designTokens.motion.durations.fast}ms`,
        normal: `${designTokens.motion.durations.normal}ms`,
        slow: `${designTokens.motion.durations.slow}ms`,
      },
      transitionTimingFunction: {
        calm: designTokens.motion.easing,
      },
    },
  },
} as const;

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/**
 * Formats an INR monetary amount using Indian numbering grouping (e.g. "₹1,24,500.00").
 */
export function formatInrMoney(value: number, fractionDigits = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '';
  const absFormatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(Math.abs(safe));
  return `${sign}₹${absFormatted}`;
}

/**
 * Formats an ISO YYYY-MM-DD string (or Date) as "21 Dec 2026".
 */
export function formatDisplayDate(input: string | Date): string {
  if (typeof input === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      const monName = MONTHS_SHORT[m - 1] ?? 'Jan';
      return `${d} ${monName} ${y}`;
    }
  }
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return String(input);
  return `${dt.getUTCDate()} ${MONTHS_SHORT[dt.getUTCMonth()] ?? 'Jan'} ${dt.getUTCFullYear()}`;
}
