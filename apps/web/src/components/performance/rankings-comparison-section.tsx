'use client';

import { ArrowDownRight, ArrowUpRight, Download, FileSpreadsheet, Trophy } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { withBasePath } from '@/lib/paths';
import { formatInr, formatMonthLabel } from '@/lib/payroll/helpers';
import type { PerformanceFiltersState, PerformanceModulePayload } from '@/lib/performance/server';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  CHART_LEGEND_STYLE,
  CHART_TOOLTIP_STYLE,
} from './chart-theme';

export function RankingsComparisonSection({
  data,
  filters,
  onSelectStaff,
}: {
  data: PerformanceModulePayload;
  filters: PerformanceFiltersState;
  onSelectStaff: (staffId: string) => void;
}) {
  const exportParams = new URLSearchParams({
    canteenId: filters.canteenId,
    month: filters.month,
    months: String(filters.months),
    designation: filters.designation,
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>
              Canteen Comparison &amp; Staff Rankings &mdash; {formatMonthLabel(filters.month)}
            </CardTitle>
            <CardDescription>
              Combines <code>staff_month_stats</code>, payroll cost snapshots, and{' '}
              <code>canteen_day_productivity</code> across filtered canteens and designations.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={withBasePath(
                `/api/performance/export/canteen?${exportParams.toString()}&format=pdf`,
              )}
              download
              className="bg-brand text-white hover:bg-[#115E59] inline-flex h-9 items-center justify-center gap-1.5 rounded-ds px-3.5 text-body font-medium transition-colors duration-fast"
            >
              <Download className="size-4" aria-hidden="true" />
              <span>Export Canteen PDF</span>
            </a>
            <a
              href={withBasePath(
                `/api/performance/export/canteen?${exportParams.toString()}&format=xlsx`,
              )}
              download
              className="bg-canvas text-ink-primary hover:bg-subtle inline-flex h-9 items-center justify-center gap-1.5 rounded-ds border border-hairline px-3.5 text-body font-medium transition-colors duration-fast"
            >
              <FileSpreadsheet className="size-4 text-brand-text" aria-hidden="true" />
              <span>Export Canteen XLSX</span>
            </a>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto rounded-ds-md border border-hairline">
            <table className="w-full text-left text-small">
              <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Canteen</th>
                  <th className="px-3 py-2.5 text-right font-medium">Staff</th>
                  <th className="px-3 py-2.5 text-right font-medium">Avg Att %</th>
                  <th className="px-3 py-2.5 text-right font-medium">Avg Punc %</th>
                  <th className="px-3 py-2.5 text-right font-medium">OT Hrs</th>
                  <th className="px-3 py-2.5 text-right font-medium">Payroll Cost</th>
                  <th className="px-3 py-2.5 text-right font-medium">Sales</th>
                  <th className="px-3 py-2.5 text-right font-medium">Cost / Sales</th>
                  <th className="px-3 py-2.5 text-right font-medium">Sales / Staffed Day</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.canteenComparison.map((c) => (
                  <tr key={c.canteen_id}>
                    <td className="px-3 py-2.5 font-medium text-ink-primary">
                      {c.canteen_name}{' '}
                      <Badge variant="outline" className="ml-1 uppercase">
                        {c.type}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{c.staff_count}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {c.avg_attendance_pct !== null ? `${c.avg_attendance_pct}%` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {c.avg_punctuality_pct !== null ? `${c.avg_punctuality_pct}%` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {c.total_overtime_hours}h
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatInr(c.payroll_cost)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatInr(c.sales_total)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {c.cost_vs_sales_pct !== null ? `${c.cost_vs_sales_pct}%` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-medium tabular-nums">
                      {c.avg_sales_per_staffed_day !== null
                        ? formatInr(c.avg_sales_per_staffed_day)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="h-72 rounded-ds-md border border-hairline p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.canteenComparison}
                margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
              >
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis
                  dataKey="canteen_name"
                  tick={CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  unit="%"
                  tick={CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={CHART_LEGEND_STYLE} />
                <Bar
                  dataKey="avg_attendance_pct"
                  name="Avg Attendance %"
                  fill={CHART_COLORS.accent}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="avg_punctuality_pct"
                  name="Avg Punctuality %"
                  fill={CHART_COLORS.neutralDark}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="cost_vs_sales_pct"
                  name="Payroll Cost / Sales %"
                  fill={CHART_COLORS.neutralSoft}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="size-4 text-brand-text" aria-hidden="true" />
              <span>Top Performers</span>
            </CardTitle>
            <CardDescription>Highest attendance + punctuality composite score.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.rankings.topPerformers.length === 0 ? (
              <p className="text-small text-ink-muted">No attendance stats for this month yet.</p>
            ) : (
              data.rankings.topPerformers.map((r, idx) => (
                <button
                  key={r.staff_id}
                  type="button"
                  onClick={() => onSelectStaff(r.staff_id)}
                  className="hover:bg-surface flex w-full items-center justify-between rounded-ds-md border border-hairline px-3 py-2 text-left text-small transition-colors duration-fast"
                >
                  <div>
                    <p className="font-medium text-ink-primary">
                      #{idx + 1} {r.staff_name}{' '}
                      <span className="font-mono text-caption text-ink-muted">
                        ({r.employee_code})
                      </span>
                    </p>
                    <p className="text-caption text-ink-muted">
                      {r.canteen_name} · {r.designation ?? 'Staff'}
                    </p>
                  </div>
                  <div className="text-right font-mono text-caption tabular-nums">
                    <p className="font-semibold text-status-success-text">
                      {r.attendance_pct ?? 0}% att
                    </p>
                    <p className="text-ink-muted">{r.punctuality_pct ?? 0}% punc</p>
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowDownRight className="size-4 text-status-danger-text" aria-hidden="true" />
              <span>Bottom / Needs Attention</span>
            </CardTitle>
            <CardDescription>Lowest attendance/punctuality or highest breaches.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.rankings.bottomPerformers.length === 0 ? (
              <p className="text-small text-ink-muted">No attendance stats for this month yet.</p>
            ) : (
              data.rankings.bottomPerformers.map((r) => (
                <button
                  key={r.staff_id}
                  type="button"
                  onClick={() => onSelectStaff(r.staff_id)}
                  className="hover:bg-surface flex w-full items-center justify-between rounded-ds-md border border-hairline px-3 py-2 text-left text-small transition-colors duration-fast"
                >
                  <div>
                    <p className="font-medium text-ink-primary">
                      {r.staff_name}{' '}
                      <span className="font-mono text-caption text-ink-muted">
                        ({r.employee_code})
                      </span>
                    </p>
                    <p className="text-caption text-ink-muted">
                      {r.absent_days} absent · {r.late_count} late
                    </p>
                  </div>
                  <div className="text-right font-mono text-caption tabular-nums">
                    <p className="font-semibold text-status-danger-text">
                      {r.attendance_pct ?? 0}% att
                    </p>
                    <p className="text-ink-muted">score {r.composite_score}</p>
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowUpRight className="size-4 text-status-info-text" aria-hidden="true" />
              <span>Most Improved (vs Prior)</span>
            </CardTitle>
            <CardDescription>Largest positive attendance % delta over last month.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.rankings.mostImproved.length === 0 ? (
              <p className="text-small text-ink-muted">Requires two consecutive months of stats.</p>
            ) : (
              data.rankings.mostImproved.map((r) => {
                const delta = r.attendance_delta ?? 0;
                return (
                  <button
                    key={r.staff_id}
                    type="button"
                    onClick={() => onSelectStaff(r.staff_id)}
                    className="hover:bg-surface flex w-full items-center justify-between rounded-ds-md border border-hairline px-3 py-2 text-left text-small transition-colors duration-fast"
                  >
                    <div>
                      <p className="font-medium text-ink-primary">
                        {r.staff_name}{' '}
                        <span className="font-mono text-caption text-ink-muted">
                          ({r.employee_code})
                        </span>
                      </p>
                      <p className="text-caption text-ink-muted">
                        Prev {r.prev_attendance_pct ?? '-'}% → Now {r.attendance_pct ?? '-'}%
                      </p>
                    </div>
                    <Badge variant={delta >= 0 ? 'success' : 'danger'} className="tabular-nums">
                      {delta >= 0 ? `+${delta}%` : `${delta}%`}
                    </Badge>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
