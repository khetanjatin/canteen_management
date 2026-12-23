'use client';

import { AlertCircle, CheckCircle2, Download, FileSpreadsheet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatCard,
} from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { FormField } from '@/components/ui/states';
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

export function ScorecardSection({
  data,
  filters,
  onApplyFilters,
}: {
  data: PerformanceModulePayload;
  filters: PerformanceFiltersState;
  onApplyFilters: (next: PerformanceFiltersState) => void;
}) {
  const staff = data.selectedStaffProfile;
  const th = data.thresholds;

  const exportParams = new URLSearchParams({
    staffId: filters.staffId,
    month: filters.month,
    months: String(filters.months),
    canteenId: filters.canteenId,
    designation: filters.designation,
  });

  const lateBreached =
    Boolean(staff) &&
    th.late_count_month.enabled &&
    th.late_count_month.threshold !== null &&
    (staff?.late_count ?? 0) >= th.late_count_month.threshold;

  const otBreached =
    Boolean(staff) &&
    th.overtime_spike.enabled &&
    th.overtime_spike.threshold !== null &&
    (staff?.overtime_minutes ?? 0) >= th.overtime_spike.threshold;

  const advBreached =
    Boolean(staff) &&
    th.advance_ratio.enabled &&
    th.advance_ratio.threshold !== null &&
    staff?.advance_ratio !== null &&
    (staff?.advance_ratio ?? 0) >= th.advance_ratio.threshold;

  const scopedStaffOptions = data.staffOptions.filter(
    (s) =>
      (filters.canteenId === 'all' || s.canteen_id === filters.canteenId) &&
      (filters.designation === 'all' || (s.designation ?? '') === filters.designation),
  );
  const dropdownStaff = scopedStaffOptions.some((s) => s.id === filters.staffId)
    ? scopedStaffOptions
    : data.staffOptions;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full max-w-md">
            <FormField label="Select Staff Member" htmlFor="perf-staff-select">
              <Select
                id="perf-staff-select"
                value={filters.staffId}
                onChange={(e) => onApplyFilters({ ...filters, staffId: e.target.value })}
              >
                {dropdownStaff.length === 0 ? (
                  <option value="">No staff available</option>
                ) : (
                  dropdownStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.employee_code} — {s.name} ({s.canteen_name})
                    </option>
                  ))
                )}
              </Select>
            </FormField>
          </div>

          {staff ? (
            <div className="flex flex-wrap gap-2">
              <a
                href={withBasePath(
                  `/api/performance/export/staff?${exportParams.toString()}&format=pdf`,
                )}
                download
                className="bg-brand text-white hover:bg-[#115E59] inline-flex h-9 items-center justify-center gap-1.5 rounded-ds px-3.5 text-body font-medium transition-colors duration-fast"
              >
                <Download className="size-4" aria-hidden="true" />
                <span>Export Staff PDF</span>
              </a>
              <a
                href={withBasePath(
                  `/api/performance/export/staff?${exportParams.toString()}&format=xlsx`,
                )}
                download
                className="bg-canvas text-ink-primary hover:bg-subtle inline-flex h-9 items-center justify-center gap-1.5 rounded-ds border border-hairline px-3.5 text-body font-medium transition-colors duration-fast"
              >
                <FileSpreadsheet className="size-4 text-brand-text" aria-hidden="true" />
                <span>Export Staff XLSX</span>
              </a>
            </div>
          ) : null}
        </CardHeader>
      </Card>

      {!staff ? (
        <Card>
          <CardContent className="py-10 text-center text-small text-ink-muted">
            Select a staff member to view scorecard metrics and {filters.months}-month trends.
          </CardContent>
        </Card>
      ) : (
        <>
          <Card
            className={
              staff.breached_rules.length > 0
                ? 'border-[#FECACA] bg-status-danger-soft/40'
                : 'border-[#BBF7D0] bg-status-success-soft/40'
            }
          >
            <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-small">
              <div className="flex items-center gap-2">
                {staff.breached_rules.length > 0 ? (
                  <AlertCircle className="size-4 text-status-danger-text" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4 text-status-success-text" aria-hidden="true" />
                )}
                <span className="text-ink-primary">
                  <strong>
                    {staff.employee_code} {staff.staff_name}
                  </strong>{' '}
                  · {staff.designation ?? 'Staff'} · {staff.canteen_name} · Focus:{' '}
                  {formatMonthLabel(filters.month)}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {staff.breached_rules.length > 0 ? (
                  staff.breached_rules.map((r) => (
                    <Badge key={r} variant="danger">
                      {r}
                    </Badge>
                  ))
                ) : (
                  <Badge variant="success">Within configured alert thresholds</Badge>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard
              label="Attendance %"
              value={staff.attendance_pct !== null ? `${staff.attendance_pct}%` : '—'}
              hint={`P:${staff.present_days} HD:${staff.half_days} L:${staff.leave_days}`}
            />
            <StatCard
              label="Punctuality %"
              value={staff.punctuality_pct !== null ? `${staff.punctuality_pct}%` : '—'}
              hint={`Grace: ${th.late_grace_minutes} min`}
            />
            <StatCard
              label="Late Check-ins"
              value={`${staff.late_count} (${staff.late_minutes}m)`}
              deltaTone={lateBreached ? 'negative' : 'neutral'}
              delta={lateBreached ? 'Breach' : undefined}
              hint={
                th.late_count_month.enabled
                  ? `Rule max: ${th.late_count_month.threshold}`
                  : 'Rule disabled'
              }
            />
            <StatCard
              label="Absences"
              value={`${staff.absent_days}d`}
              hint={
                th.absent_streak.enabled
                  ? `Streak limit: ${th.absent_streak.threshold}d`
                  : 'Streak rule off'
              }
            />
            <StatCard
              label="Overtime"
              value={`${staff.overtime_hours}h`}
              deltaTone={otBreached ? 'warning' : 'neutral'}
              delta={otBreached ? 'Spike' : undefined}
              hint={
                th.overtime_spike.enabled
                  ? `Limit: ${th.overtime_spike.threshold}m (${staff.overtime_minutes}m)`
                  : `${staff.overtime_minutes}m total`
              }
            />
            <StatCard
              label="Advances"
              value={formatInr(staff.outstanding_advance)}
              deltaTone={advBreached ? 'warning' : 'neutral'}
              delta={advBreached ? 'High ratio' : undefined}
              hint={
                staff.advance_ratio !== null
                  ? `${(staff.advance_ratio * 100).toFixed(0)}% of base${
                      th.advance_ratio.enabled && th.advance_ratio.threshold !== null
                        ? ` (cap ${(th.advance_ratio.threshold * 100).toFixed(0)}%)`
                        : ''
                    }`
                  : 'No base structure'
              }
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Attendance % &amp; Punctuality % ({filters.months} Months)</CardTitle>
                <CardDescription>
                  Monthly rates sourced directly from <code>staff_month_stats</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={data.selectedStaffTrend}
                    margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis
                      dataKey="monthLabel"
                      tick={CHART_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={CHART_AXIS_TICK}
                      unit="%"
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      formatter={(val) => (val === null || val === undefined ? 'N/A' : `${val}%`)}
                    />
                    <Legend wrapperStyle={CHART_LEGEND_STYLE} />
                    <Line
                      type="monotone"
                      dataKey="attendance_pct"
                      name="Attendance %"
                      stroke={CHART_COLORS.accent}
                      strokeWidth={1.75}
                      connectNulls
                      dot={{ r: 3, fill: CHART_COLORS.accent }}
                    />
                    <Line
                      type="monotone"
                      dataKey="punctuality_pct"
                      name="Punctuality %"
                      stroke={CHART_COLORS.neutralDark}
                      strokeWidth={1.75}
                      strokeDasharray="4 3"
                      connectNulls
                      dot={{ r: 3, fill: CHART_COLORS.neutralDark }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>
                  Late Check-ins, Absences &amp; Overtime ({filters.months} Months)
                </CardTitle>
                <CardDescription>
                  Threshold reference lines reflect active <code>alert_rules</code> settings.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.selectedStaffTrend}
                    margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis
                      dataKey="monthLabel"
                      tick={CHART_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={CHART_LEGEND_STYLE} />
                    <Bar
                      dataKey="late_count"
                      name="Late Count"
                      fill={CHART_COLORS.neutralMid}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="absent_days"
                      name="Absent Days"
                      fill={CHART_COLORS.danger}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="overtime_hours"
                      name="Overtime (hrs)"
                      fill={CHART_COLORS.accent}
                      radius={[4, 4, 0, 0]}
                    />
                    {th.late_count_month.enabled && th.late_count_month.threshold !== null ? (
                      <ReferenceLine
                        y={th.late_count_month.threshold}
                        stroke={CHART_COLORS.warning}
                        strokeDasharray="4 4"
                        label={{
                          value: `Late max (${th.late_count_month.threshold})`,
                          position: 'insideTopRight',
                          fill: '#92400E',
                          fontSize: 11,
                        }}
                      />
                    ) : null}
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
