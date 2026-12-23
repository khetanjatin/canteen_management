import { describe, expect, it } from 'vitest';
import {
  canteenTailwindPreset,
  designTokens,
  formatDisplayDate,
  formatInrMoney,
  mobileTheme,
} from './tokens.js';

describe('shared design tokens', () => {
  it('defines exact brand, surface, semantic, and locked palette values', () => {
    expect(designTokens.colors.background).toBe('#FFFFFF');
    expect(designTokens.colors.surface).toBe('#FAFAFA');
    expect(designTokens.colors.subtle).toBe('#F4F4F5');
    expect(designTokens.colors.border).toBe('#E4E4E7');
    expect(designTokens.colors.textPrimary).toBe('#18181B');
    expect(designTokens.colors.textSecondary).toBe('#52525B');
    expect(designTokens.colors.textMuted).toBe('#A1A1AA');
    expect(designTokens.colors.accent.solid).toBe('#0F766E');

    for (const key of ['success', 'warning', 'danger', 'info', 'locked'] as const) {
      expect(designTokens.colors.semantic[key]).toHaveProperty('solid');
      expect(designTokens.colors.semantic[key]).toHaveProperty('soft');
      expect(designTokens.colors.semantic[key]).toHaveProperty('text');
    }
  });

  it('exports both a Tailwind preset and a typed mobile theme from the same source', () => {
    expect(canteenTailwindPreset.theme.extend.colors.canvas).toBe('#FFFFFF');
    expect(canteenTailwindPreset.theme.extend.colors.brand.DEFAULT).toBe('#0F766E');
    expect(canteenTailwindPreset.theme.extend.boxShadow.raised).toBe(
      designTokens.shadows.raised.web,
    );

    expect(mobileTheme.colors.background).toBe('#FFFFFF');
    expect(mobileTheme.colors.locked.text).toBe('#92400E');
    expect(designTokens.colors.web.pageBg).toBe('#F3F7F7');
    expect(designTokens.colors.web.sidebar.bg).toBe('#0F3D3A');
    expect(designTokens.colors.charts.categorical).toHaveLength(6);
    expect(canteenTailwindPreset.theme.extend.colors['web-canvas']).toBe('#F3F7F7');
    expect(mobileTheme.typography.display.fontSize).toBe(28);
    expect(mobileTheme.typography.display.fontFamily).toBe('Inter_600SemiBold');
    expect(mobileTheme.typography.tabularNums).toEqual(['tabular-nums']);
    expect(mobileTheme.pagePadding).toBe(16);
  });

  it('formats Indian Rupee grouping and DD MMM YYYY dates accurately', () => {
    expect(formatInrMoney(124500)).toBe('₹1,24,500.00');
    expect(formatInrMoney(-1500.5)).toBe('-₹1,500.50');
    expect(formatDisplayDate('2026-12-21')).toBe('21 Dec 2026');
    expect(formatDisplayDate('2026-01-05T10:30:00Z')).toBe('5 Jan 2026');
  });
});
