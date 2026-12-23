'use client';

import { Flame } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatInr, formatMonthLabel } from '@/lib/payroll/helpers';
import type { PerformanceFiltersState, PerformanceModulePayload } from '@/lib/performance/server';
import {
  CHART_AXIS_TICK,
  CHART_COLORS,
  CHART_GRID_PROPS,
  CHART_LEGEND_STYLE,
  CHART_TOOLTIP_STYLE,
} from './chart-theme';

const HEATMAP_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function PatternsProductivitySection({
  data,
  filters,
}: {
  data: PerformanceModulePayload;
  filters: PerformanceFiltersState;
}) {
  const streakLimit =
    data.thresholds.absent_streak.enabled && data.thresholds.absent_streak.threshold !== null
      ? data.thresholds.absent_streak.threshold
      : null;

  function getHeatCellClass(count: number): string {
    if (count === 0) return 'bg-surface text-ink-muted';
    if (streakLimit !== null && count >= streakLimit) {
      return 'bg-status-danger-solid text-white font-semibold';
    }
    if (count >= 2) return 'bg-status-locked-soft text-status-locked-text font-medium';
    return 'bg-subtle text-ink-primary';
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Payroll Cost vs Sales &amp; Cost Ratio ({filters.months} Months)</CardTitle>
            <CardDescription>
              Monthly canteen payroll cost (gross + employer PF/ESI) compared against sales and cost
              ratio %.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={data.monthlyTrends}
                margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis
                  dataKey="monthLabel"
                  tick={CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis yAxisId="left" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  unit="%"
                  tick={CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(val, name) => {
                    const sName = String(name ?? '');
                    if (sName.includes('INR')) return formatInr(Number(val ?? 0));
                    return `${val ?? '—'}%`;
                  }}
                />
                <Legend wrapperStyle={CHART_LEGEND_STYLE} />
                <Bar
                  yAxisId="left"
                  dataKey="sales_total"
                  name="Sales (INR)"
                  fill={CHART_COLORS.accent}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  yAxisId="left"
                  dataKey="payroll_cost"
                  name="Payroll Cost (INR)"
                  fill={CHART_COLORS.neutralMid}
                  radius={[4, 4, 0, 0]}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="cost_vs_sales_pct"
                  name="Cost / Sales %"
                  stroke={CHART_COLORS.danger}
                  strokeWidth={1.75}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Overtime &amp; Staffed-Day Productivity ({filters.months} Months)</CardTitle>
            <CardDescription>
              Total canteen overtime hours and average sales per staffed day.
              {data.thresholds.overtime_spike.enabled &&
              data.thresholds.overtime_spike.threshold !== null
                ? ` Alert rule per-staff OT threshold: ${data.thresholds.overtime_spike.threshold} min.`
                : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data.monthlyTrends}
                margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis
                  dataKey="monthLabel"
                  tick={CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis yAxisId="left" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(val, name) =>
                    String(name ?? '').includes('INR')
                      ? formatInr(Number(val ?? 0))
                      : String(val ?? 0)
                  }
                />
                <Legend wrapperStyle={CHART_LEGEND_STYLE} />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="overtime_hours"
                  name="Overtime Hours"
                  stroke={CHART_COLORS.neutralDark}
                  strokeWidth={1.75}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="avg_sales_per_staffed_day"
                  name="Sales / Staffed Day (INR)"
                  stroke={CHART_COLORS.accent}
                  strokeWidth={1.75}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            Daily Sales per Staffed Day &mdash; {formatMonthLabel(filters.month)}
          </CardTitle>
          <CardDescription>
            Sourced from <code>canteen_day_productivity</code> (sales divided by present + half-day
            staff).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.dailyProductivitySeries.length === 0 ? (
            <p className="py-8 text-center text-small text-ink-muted">
              No sales productivity records found for {formatMonthLabel(filters.month)}.
            </p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.dailyProductivitySeries}
                  margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
                >
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis
                    dataKey="business_date"
                    tick={CHART_AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(val, name) =>
                      name === 'Sales / Staff' ? formatInr(Number(val ?? 0)) : String(val ?? 0)
                    }
                  />
                  <Legend wrapperStyle={CHART_LEGEND_STYLE} />
                  <Bar
                    dataKey="sales_per_staff"
                    name="Sales / Staff"
                    fill={CHART_COLORS.accent}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="staff_present"
                    name="Staff Present"
                    fill={CHART_COLORS.neutralSoft}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Absences &amp; Leaves by Weekday</CardTitle>
            <CardDescription>
              Cumulative patterns across the {filters.months}-month window.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.absencePatterns.weekdaySummary}
                margin={{ top: 10, right: 10, left: -16, bottom: 0 }}
              >
                <CartesianGrid {...CHART_GRID_PROPS} />
                <XAxis dataKey="label" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis
                  allowDecimals={false}
                  tick={CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={CHART_LEGEND_STYLE} />
                <Bar
                  dataKey="absent_count"
                  name="Absent"
                  fill={CHART_COLORS.danger}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="leave_count"
                  name="Leave"
                  fill={CHART_COLORS.warning}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="half_day_count"
                  name="Half Day"
                  fill={CHART_COLORS.accent}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Flame className="size-4 text-status-danger-text" aria-hidden="true" />
              <span>Consecutive Absent Streaks ({filters.months}-Month Window)</span>
            </CardTitle>
            <CardDescription>
              {streakLimit !== null
                ? `Flagging streaks >= ${streakLimit} days from alert_rules (absent_streak).`
                : 'absent_streak alert rule is currently disabled.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-72 overflow-y-auto rounded-ds-md border border-hairline">
              <table className="w-full text-left text-small">
                <thead className="bg-surface sticky top-0 border-b border-hairline text-caption uppercase text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2 font-medium">Employee</th>
                    <th className="px-3 py-2 font-medium">Canteen</th>
                    <th className="px-3 py-2 text-right font-medium">Current</th>
                    <th className="px-3 py-2 text-right font-medium">Max Streak</th>
                    <th className="px-3 py-2 font-medium">Latest Absent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {data.absencePatterns.streaks.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-ink-muted">
                        No consecutive absence streaks recorded in this window.
                      </td>
                    </tr>
                  ) : (
                    data.absencePatterns.streaks.map((s) => (
                      <tr key={s.staff_id}>
                        <td className="px-3 py-2 font-medium text-ink-primary">
                          {s.employee_code} — {s.staff_name}
                        </td>
                        <td className="px-3 py-2 text-caption text-ink-secondary">
                          {s.canteen_name}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {s.current_streak}d
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Badge
                            variant={s.breaches_threshold ? 'danger' : 'secondary'}
                            className="tabular-nums"
                          >
                            {s.max_streak}d
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-caption tabular-nums text-ink-secondary">
                          {s.latest_absent_date ?? '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Staff &times; Weekday Absence Heatmap</CardTitle>
          <CardDescription>
            Count of absent days per weekday across the selected {filters.months}-month window.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-ds-md border border-hairline">
            <table className="w-full text-left text-small">
              <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                <tr>
                  <th className="px-3 py-2 font-medium">Staff</th>
                  <th className="px-3 py-2 font-medium">Canteen</th>
                  {HEATMAP_WEEKDAYS.map((day) => (
                    <th key={day} className="px-2 py-2 text-center font-medium">
                      {day}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.absencePatterns.staffWeekdayMatrix.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-3 py-8 text-center text-ink-muted">
                      No staff records in scope.
                    </td>
                  </tr>
                ) : (
                  data.absencePatterns.staffWeekdayMatrix.map((row) => (
                    <tr key={row.staff_id}>
                      <td className="px-3 py-2 font-medium text-ink-primary">
                        {row.employee_code} — {row.staff_name}
                      </td>
                      <td className="px-3 py-2 text-caption text-ink-secondary">
                        {row.canteen_name}
                      </td>
                      {row.countsByWeekday.map((cnt, idx) => (
                        <td key={HEATMAP_WEEKDAYS[idx]} className="px-1.5 py-1.5 text-center">
                          <span
                            className={`inline-block min-w-8 rounded-ds px-2 py-0.5 font-mono text-caption tabular-nums ${getHeatCellClass(cnt)}`}
                          >
                            {cnt}
                          </span>
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                        {row.total_absent}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
