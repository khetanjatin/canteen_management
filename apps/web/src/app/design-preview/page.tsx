import Link from 'next/link';
import { designTokens, formatDisplayDate, formatInrMoney } from '@gla-canteen/shared/design/tokens';
import { ComponentShowcase } from '@/components/design-preview/component-showcase';

const COLOR_SWATCHES = [
  { name: 'web.pageBg', hex: designTokens.colors.web.pageBg, role: 'Tinted grey-teal page canvas' },
  { name: 'web.cardBg', hex: designTokens.colors.web.cardBg, role: 'Lifted white cards & tables' },
  { name: 'web.border', hex: designTokens.colors.web.border, role: '1px hairline card border' },
  {
    name: 'web.tableHeaderBg',
    hex: designTokens.colors.web.tableHeaderBg,
    role: 'Table header fill',
  },
  { name: 'sidebar.bg', hex: designTokens.colors.web.sidebar.bg, role: 'Deep teal sidebar' },
  {
    name: 'sidebar.indicator',
    hex: designTokens.colors.web.sidebar.indicator,
    role: 'Active nav bar',
  },
  { name: 'accent.solid', hex: designTokens.colors.accent.solid, role: 'Primary teal CTA' },
  { name: 'accent.hover', hex: designTokens.colors.accent.hover, role: 'Primary CTA hover' },
  { name: 'accent.soft', hex: designTokens.colors.accent.soft, role: 'Header & filter tint' },
] as const;

const SEMANTIC_ITEMS = [
  { key: 'open', label: 'Open / Success', pair: designTokens.colors.semantic.success },
  { key: 'verified', label: 'Verified / Emerald', pair: designTokens.colors.semantic.emerald },
  { key: 'locked', label: 'Locked / Amber', pair: designTokens.colors.semantic.locked },
  { key: 'sub', label: 'Sub / Info', pair: designTokens.colors.semantic.info },
  { key: 'main', label: 'Main / Purple', pair: designTokens.colors.semantic.purple },
  { key: 'late', label: 'Late / Orange', pair: designTokens.colors.semantic.orange },
  { key: 'absent', label: 'Absent / Danger', pair: designTokens.colors.semantic.danger },
  { key: 'leave', label: 'Leave / Indigo', pair: designTokens.colors.semantic.indigo },
] as const;

const TYPOGRAPHY_ROWS = [
  {
    key: 'display',
    className: 'text-display',
    sample: 'Daily Operations',
    meta: '28px / 36px • 600',
  },
  {
    key: 'heading',
    className: 'text-heading',
    sample: 'Canteen Inventory Summary',
    meta: '20px / 28px • 600',
  },
  {
    key: 'title',
    className: 'text-title',
    sample: 'Block A Counter Sale',
    meta: '16px / 24px • 600',
  },
  {
    key: 'bodyStrong',
    className: 'text-body-strong',
    sample: 'Ramesh Sharma (EMP-101)',
    meta: '14px / 20px • 600',
  },
  {
    key: 'body',
    className: 'text-body',
    sample: 'Closing balance reconciled with opening stock and day supplies.',
    meta: '14px / 20px • 400',
  },
  {
    key: 'small',
    className: 'text-small text-ink-secondary',
    sample: 'Last synced on 21 Dec 2026',
    meta: '12px / 16px • 400',
  },
  {
    key: 'caption',
    className: 'text-caption text-ink-secondary',
    sample: 'BUSINESS DAY CUTOFF 02:00 IST',
    meta: '11px / 16px • 500',
  },
] as const;

export default function DesignPreviewPage() {
  return (
    <main className="min-h-screen bg-web-canvas p-6 font-sans text-ink-primary">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-ds-md border border-[#CBE5DF] bg-brand-soft px-4 py-3.5">
          <div className="space-y-1">
            <p className="text-caption uppercase tracking-wider text-brand-text font-semibold">
              GLA Canteen v2 • Shared Design System
            </p>
            <h1 className="text-heading text-ink-primary">Design Tokens Preview</h1>
            <p className="text-body text-ink-secondary">
              Tinted grey-teal canvas with lifted white cards from{' '}
              <code className="rounded-ds bg-canvas px-1.5 py-0.5 text-small border border-web-border">
                packages/shared/src/design/tokens.ts
              </code>
              .
            </p>
          </div>
          <Link
            href="/"
            className="rounded-ds-md border border-brand/45 bg-canvas px-3 py-2 text-body-strong text-brand-text transition-colors duration-fast ease-calm hover:bg-brand-soft"
          >
            Back to App
          </Link>
        </header>

        {/* 1. Surface & Ink Palette */}
        <section className="space-y-3 rounded-ds-md border border-web-border bg-canvas p-4">
          <h2 className="text-title">Web Surfaces, Deep-Teal Sidebar &amp; Brand Accent</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {COLOR_SWATCHES.map((sw) => (
              <div
                key={sw.name}
                className="flex items-center gap-3 rounded-ds-md border border-hairline bg-canvas p-3"
              >
                <div
                  className="h-9 w-9 shrink-0 rounded-ds border border-hairline"
                  style={{ backgroundColor: sw.hex }}
                />
                <div className="min-w-0">
                  <p className="truncate text-body-strong">{sw.name}</p>
                  <p className="text-small tabular-nums text-ink-secondary">{sw.hex}</p>
                  <p className="truncate text-caption text-ink-secondary">{sw.role}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Semantic & Operational Badges */}
        <section className="space-y-3 rounded-ds-md border border-web-border bg-canvas p-4">
          <h2 className="text-title">Semantic Status &amp; Categorical Chart Palette</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            {SEMANTIC_ITEMS.map((item) => (
              <div
                key={item.key}
                className="space-y-2 rounded-ds-md border border-hairline bg-canvas p-3"
              >
                <span
                  className="inline-flex items-center rounded-ds-full px-2.5 py-0.5 text-caption"
                  style={{ backgroundColor: item.pair.soft, color: item.pair.text }}
                >
                  {item.label}
                </span>
                <div className="space-y-0.5 text-small tabular-nums text-ink-secondary">
                  <p>solid: {item.pair.solid}</p>
                  <p>soft: {item.pair.soft}</p>
                  <p>text: {item.pair.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Inter Typography & Formatting */}
        <section className="space-y-3 rounded-ds-md border border-hairline bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-title">Inter Typography Scale (400 / 500 / 600)</h2>
            <span className="rounded-ds-full bg-brand-soft px-2.5 py-0.5 text-caption text-brand-text">
              tabular-nums enabled for money & metrics
            </span>
          </div>
          <div className="divide-y divide-hairline rounded-ds-md border border-hairline bg-canvas">
            {TYPOGRAPHY_ROWS.map((row) => (
              <div
                key={row.key}
                className="flex flex-wrap items-baseline justify-between gap-3 p-3"
              >
                <p className={row.className}>{row.sample}</p>
                <span className="text-small tabular-nums text-ink-secondary">
                  {row.key} • {row.meta}
                </span>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div>
                <p className="text-caption text-ink-secondary">MONEY & DATE STANDARDS</p>
                <p className="text-heading tabular-nums text-ink-primary">
                  {formatInrMoney(124500)} • {formatDisplayDate('2026-12-21')}
                </p>
              </div>
              <span className="text-small text-ink-secondary">en-IN grouping • DD MMM YYYY</span>
            </div>
          </div>
        </section>

        {/* 4. Spacing, Radii, Borders, Shadow & Motion */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-ds-md border border-hairline bg-surface p-4">
            <h2 className="text-title">4px Spacing & Radii</h2>
            <div className="space-y-2 rounded-ds-md border border-hairline bg-canvas p-3">
              {Object.entries(designTokens.spacing.scale).map(([token, px]) => (
                <div key={token} className="flex items-center gap-3 text-small tabular-nums">
                  <span className="w-16 text-ink-secondary">
                    sp-{token} ({px}px)
                  </span>
                  <div
                    className="h-2 rounded-ds-full bg-brand"
                    style={{ width: Math.max(px, 2) }}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(designTokens.radii).map(([k, r]) => (
                <div
                  key={k}
                  className="border border-hairline bg-canvas px-3 py-1.5 text-small tabular-nums"
                  style={{ borderRadius: r }}
                >
                  {k}: {r}px
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-ds-md border border-hairline bg-surface p-4">
            <h2 className="text-title">Borders, Raised Shadow & Motion</h2>
            <div className="space-y-3">
              <div className="rounded-ds-md border border-hairline bg-canvas p-3 shadow-none">
                <p className="text-body-strong">Default Card (shadow: none)</p>
                <p className="text-small text-ink-secondary">
                  1px #E4E4E7 hairline border, no drop shadow. Page padding: 24px web / 16px mobile.
                </p>
              </div>
              <div className="rounded-ds-lg border border-hairline bg-canvas p-3 shadow-raised transition-transform duration-normal ease-calm hover:-translate-y-0.5">
                <p className="text-body-strong">Raised Popover / Sheet Surface</p>
                <p className="text-small text-ink-secondary">
                  Soft elevation reserved strictly for overlays • Motion{' '}
                  {designTokens.motion.durations.fast}/{designTokens.motion.durations.normal}/
                  {designTokens.motion.durations.slow}ms ({designTokens.motion.easing}), no bounce.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Standard Data View States */}
        <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="space-y-2 rounded-ds-md border border-hairline bg-canvas p-4">
            <span className="inline-flex rounded-ds-full bg-status-info-soft px-2 py-0.5 text-caption text-status-info-text">
              LOADING STATE
            </span>
            <div className="h-4 w-3/4 animate-pulse rounded-ds bg-subtle" />
            <div className="h-3 w-1/2 animate-pulse rounded-ds bg-subtle" />
          </div>
          <div className="space-y-1 rounded-ds-md border border-hairline bg-canvas p-4">
            <span className="inline-flex rounded-ds-full bg-subtle px-2 py-0.5 text-caption text-ink-secondary">
              EMPTY STATE
            </span>
            <p className="text-body-strong">No records for 21 Dec 2026</p>
            <p className="text-small text-ink-secondary">Adjust filters or add a new entry.</p>
          </div>
          <div className="space-y-1 rounded-ds-md border border-hairline bg-status-danger-soft p-4">
            <span className="inline-flex rounded-ds-full bg-canvas px-2 py-0.5 text-caption text-status-danger-text">
              ERROR STATE
            </span>
            <p className="text-body-strong text-status-danger-text">Canteen is locked for edits</p>
            <p className="text-small text-status-danger-text">Retry or unlock to continue.</p>
          </div>
        </section>

        {/* 6. Interactive Component & Pattern Showcase */}
        <ComponentShowcase />
      </div>
    </main>
  );
}
