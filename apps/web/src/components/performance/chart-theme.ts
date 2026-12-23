import { designTokens } from '@gla-canteen/shared/design/tokens';

export const CHART_CATEGORICAL_PALETTE = designTokens.colors.charts.categorical;

export const CHART_COLORS = {
  accent: CHART_CATEGORICAL_PALETTE[0],
  blue: CHART_CATEGORICAL_PALETTE[1],
  amber: CHART_CATEGORICAL_PALETTE[2],
  violet: CHART_CATEGORICAL_PALETTE[3],
  rose: CHART_CATEGORICAL_PALETTE[4],
  slate: CHART_CATEGORICAL_PALETTE[5],
  neutralDark: designTokens.colors.textSecondary,
  neutralMid: '#64748B',
  neutralSoft: '#CBD5E1',
  grid: designTokens.colors.charts.grid,
  warning: designTokens.colors.semantic.warning.solid,
  danger: designTokens.colors.semantic.danger.solid,
} as const;

export const CHART_AXIS_TICK = {
  fontSize: 11,
  fill: '#475569',
} as const;

export const CHART_GRID_PROPS = {
  strokeDasharray: '2 3',
  stroke: CHART_COLORS.grid,
  vertical: false,
} as const;

export const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #DCE5E5',
  borderRadius: '8px',
  boxShadow: '0 4px 16px rgba(24, 24, 27, 0.08)',
  fontSize: '12px',
  color: '#18181B',
} as const;

export const CHART_LEGEND_STYLE = {
  fontSize: '11px',
  color: '#52525B',
  paddingTop: '4px',
} as const;
