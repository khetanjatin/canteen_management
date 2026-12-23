'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Boxes,
  CheckCircle2,
  IndianRupee,
  LayoutDashboard,
  RefreshCw,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { formatDisplayDate, formatInrMoney } from '@gla-canteen/shared/design/tokens';
import { useAuth } from '@/components/auth/auth-provider';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatCard,
} from '@/components/ui/card';
import { EmptyState, PageHeader } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type { HomeDashboardPayload } from '@/lib/dashboard/home';
import { formatMonthLabel } from '@/lib/payroll/helpers';
import { getVisibleNavRoutes } from '@/lib/rbac';

export function HomeDashboard({ initialData }: { initialData: HomeDashboardPayload }) {
  const { profile } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<HomeDashboardPayload>(initialData);
  const [refreshing, setRefreshing] = useState(false);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const response = await apiFetch('/api/dashboard');
      const body = (await response.json().catch(() => ({}))) as HomeDashboardPayload & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Refresh failed', body.error);
        return;
      }
      setData(body);
      toast.success('Dashboard updated');
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not refresh live dashboard metrics.');
      }
    } finally {
      setRefreshing(false);
    }
  }

  const s = data.summary;
  const visibleModules = getVisibleNavRoutes(profile.role).filter(
    (route) => route.href !== '/' && route.href !== '/account',
  );
  const salesSparkline = data.canteens.map((c) => c.today_sales);
  const stockAlertsCount = s.criticalStockCount + s.lowStockCount;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Overview"
        icon={<LayoutDashboard className="size-4" aria-hidden="true" />}
        description={`Signed in as ${profile.name} (@${profile.username})`}
        meta={
          <span className="bg-canvas text-ink-secondary inline-flex items-center gap-1.5 rounded-ds-full border border-web-border px-2.5 py-0.5 text-caption tabular-nums">
            <ShieldCheck className="text-brand-text size-3.5" aria-hidden="true" />
            <span>
              {formatDisplayDate(data.todayBusinessDate)} • {data.timezone} (cutoff {data.cutoff}h)
            </span>
          </span>
        }
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={refreshing}
            onClick={handleRefresh}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        }
      />

      {/* Executive KPI Row */}
      <section
        aria-label="Key metrics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6"
      >
        <StatCard
          label="Today's Sales"
          tone="amber"
          icon={<IndianRupee className="size-4" aria-hidden="true" />}
          value={formatInrMoney(s.todaySalesTotal)}
          delta={`${s.salesDeltaAmount >= 0 ? '+' : ''}${formatInrMoney(s.salesDeltaAmount)}${s.salesDeltaPct !== null ? ` (${s.salesDeltaPct}%)` : ''}`}
          deltaTone={s.salesDeltaAmount >= 0 ? 'positive' : 'negative'}
          sparkline={salesSparkline}
        />
        <StatCard
          label="Unverified Sales"
          tone={s.totalUnverifiedSalesCount > 0 ? 'red' : 'green'}
          icon={<ShieldCheck className="size-4" aria-hidden="true" />}
          value={s.totalUnverifiedSalesCount}
          delta={`${s.lockedCanteensCount}/${s.totalCanteens} locked`}
          deltaTone={s.totalUnverifiedSalesCount > 0 ? 'warning' : 'neutral'}
        />
        <StatCard
          label="Low-Stock Alerts"
          tone={stockAlertsCount > 0 ? 'red' : 'green'}
          icon={<Boxes className="size-4" aria-hidden="true" />}
          value={stockAlertsCount}
          delta={
            s.criticalStockCount > 0 ? `${s.criticalStockCount} critical` : `${s.lowStockCount} low`
          }
          deltaTone={
            s.criticalStockCount > 0 ? 'negative' : s.lowStockCount > 0 ? 'warning' : 'positive'
          }
          hint={`≤ ${data.thresholds.lowStockThreshold}`}
        />
        <StatCard
          label="Today Attendance"
          tone="teal"
          icon={<Users className="size-4" aria-hidden="true" />}
          value={s.todayAttendancePct !== null ? `${s.todayAttendancePct}%` : '—'}
          hint={`${s.todayAttendanceMarked}/${s.todayAttendanceExpected} staff`}
          deltaTone={
            s.todayAttendancePct !== null && s.todayAttendancePct < 80 ? 'warning' : 'positive'
          }
        />
        <StatCard
          label="Pending Payroll"
          tone="amber"
          icon={<Wallet className="size-4" aria-hidden="true" />}
          value={formatInrMoney(s.unpaidPayrollTotal)}
          hint={`${s.pendingPayrollRunsCount} run • ${s.unpaidPayslipsCount} unpaid`}
        />
        <StatCard
          label="Active Alerts"
          tone={s.activeAlertsCount > 0 ? 'red' : 'green'}
          icon={<Bell className="size-4" aria-hidden="true" />}
          value={s.activeAlertsCount}
          delta={s.activeAlertsCount > 0 ? 'Needs review' : 'Clear'}
          deltaTone={s.activeAlertsCount > 0 ? 'warning' : 'positive'}
        />
      </section>

      {/* Live Canteen Grid */}
      <section aria-label="Canteen status grid" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-title text-ink-primary">Live Canteen Status</h2>
          <Link
            href="/canteens"
            className="text-small font-medium text-brand-text transition-colors hover:underline"
          >
            Manage Canteens &amp; Locks
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.canteens.map((c) => (
            <Card key={c.id} className="transition-colors duration-fast hover:bg-surface/40">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="truncate">{c.name}</CardTitle>
                    <CardDescription className="mt-1 flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={c.type === 'main' ? 'main' : 'sub'} label={c.type} />
                      <span>{c.location}</span>
                      {c.track_stock ? <StatusBadge status="tracked" /> : null}
                    </CardDescription>
                  </div>
                  <StatusBadge status={c.is_locked ? 'locked' : 'open'} />
                </div>
                {c.is_locked && c.lock_reason ? (
                  <p className="mt-1 text-caption text-status-locked-text">
                    Reason: {c.lock_reason}
                  </p>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-3.5 text-body">
                <div className="bg-surface flex items-center justify-between rounded-ds border border-hairline px-3 py-2">
                  <div>
                    <div className="text-caption text-ink-secondary">
                      Sales (Today vs Yesterday)
                    </div>
                    <div className="text-body-strong tabular-nums text-ink-primary">
                      {formatInrMoney(c.today_sales)}{' '}
                      <span className="text-small font-normal text-ink-muted">
                        / {formatInrMoney(c.yesterday_sales)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`text-small font-medium tabular-nums ${
                        c.sales_delta >= 0 ? 'text-status-success-text' : 'text-status-danger-text'
                      }`}
                    >
                      {c.sales_delta >= 0 ? '+' : ''}
                      {formatInrMoney(c.sales_delta)}
                    </div>
                    <div className="mt-0.5 text-caption">
                      {c.unverified_sales_count > 0 ? (
                        <Link
                          href={`/canteens/${c.id}/sales`}
                          className="font-medium text-status-warning-text hover:underline"
                        >
                          {c.unverified_sales_count} unverified
                        </Link>
                      ) : (
                        <span className="text-status-success-text">All verified</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-small">
                    <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                      <Users className="size-3.5 text-ink-muted" aria-hidden="true" />
                      <span>Attendance</span>
                    </span>
                    <Link
                      href={`/staff?tab=attendance&attCanteenId=${c.id}`}
                      className="font-medium tabular-nums text-ink-primary hover:underline"
                    >
                      {c.attendance_marked_count}/{c.staff_expected_count}
                      {c.attendance_completion_pct !== null
                        ? ` (${c.attendance_completion_pct}%)`
                        : ''}
                    </Link>
                  </div>
                  <div className="bg-subtle h-1.5 w-full overflow-hidden rounded-ds-full">
                    <div
                      className="bg-brand h-full transition-all duration-normal ease-calm"
                      style={{ width: `${c.attendance_completion_pct ?? 0}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-hairline pt-2.5 text-small">
                  {c.track_stock ? (
                    <Link
                      href={`/canteens/${c.id}/stock`}
                      className="inline-flex items-center gap-1.5 hover:underline"
                    >
                      <Boxes className="size-3.5 text-ink-muted" aria-hidden="true" />
                      {c.critical_stock_count > 0 ? (
                        <span className="font-medium text-status-danger-text">
                          {c.critical_stock_count} critical, {c.low_stock_count} low
                        </span>
                      ) : c.low_stock_count > 0 ? (
                        <span className="font-medium text-status-warning-text">
                          {c.low_stock_count} low stock
                        </span>
                      ) : (
                        <span className="text-status-success-text">Stock healthy</span>
                      )}
                    </Link>
                  ) : (
                    <span className="text-ink-muted">Stock untracked</span>
                  )}

                  <div className="flex items-center gap-3 font-medium text-ink-secondary">
                    <Link href={`/canteens/${c.id}/supplies`} className="hover:text-ink-primary">
                      Supplies
                    </Link>
                    <Link href={`/canteens/${c.id}/sales`} className="hover:text-ink-primary">
                      Sales
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Attention Queues */}
      <section aria-label="Attention required" className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Boxes className="size-4 text-status-warning-text" aria-hidden="true" />
                <span>Low-Stock Attention</span>
              </CardTitle>
              <Link href="/stock" className="text-small text-brand-text hover:underline">
                Open Stock
              </Link>
            </div>
            <CardDescription>
              At or below {data.thresholds.lowStockThreshold} units (critical ≤{' '}
              {data.thresholds.criticalStockThreshold}).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.lowStockItems.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="size-4 text-status-success-text" />}
                title="All stock healthy"
                description="Every tracked item is above low-stock thresholds."
                className="border-0 py-6"
              />
            ) : (
              data.lowStockItems.slice(0, 6).map((item) => (
                <Link
                  key={`${item.canteen_id}:${item.item_id}`}
                  href={`/canteens/${item.canteen_id}/stock`}
                  className="flex items-center justify-between rounded-ds border border-hairline px-3 py-2 text-body transition-colors duration-fast hover:bg-surface"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink-primary">{item.item_name}</div>
                    <div className="text-caption text-ink-secondary">{item.canteen_name}</div>
                  </div>
                  <StatusBadge
                    status={item.severity === 'critical' ? 'critical' : 'low'}
                    label={`${item.quantity} ${item.unit_abbr}`}
                  />
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Wallet className="size-4 text-status-info-text" aria-hidden="true" />
                <span>Pending Payroll</span>
              </CardTitle>
              <Link href="/payroll" className="text-small text-brand-text hover:underline">
                Open Payroll
              </Link>
            </div>
            <CardDescription>Drafts and finalized runs with unpaid payslips.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.pendingPayrollRuns.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="size-4 text-status-success-text" />}
                title="Payroll up to date"
                description="No draft or unpaid finalized runs."
                className="border-0 py-6"
              />
            ) : (
              data.pendingPayrollRuns.map((run) => (
                <Link
                  key={run.id}
                  href={`/payroll?tab=runs&runId=${run.id}`}
                  className="flex items-center justify-between rounded-ds border border-hairline px-3 py-2 text-body transition-colors duration-fast hover:bg-surface"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink-primary">
                      {formatMonthLabel(run.month)} — {run.canteen_name}
                    </div>
                    <div className="text-caption tabular-nums text-ink-secondary">
                      {run.unpaid_count}/{run.payslip_count} unpaid •{' '}
                      {formatInrMoney(run.unpaid_net_pay)}
                    </div>
                  </div>
                  <StatusBadge status={run.status} />
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Bell className="size-4 text-status-danger-text" aria-hidden="true" />
                <span>Active Alerts</span>
              </CardTitle>
              <Link href="/alerts" className="text-small text-brand-text hover:underline">
                Alerts Inbox
              </Link>
            </div>
            <CardDescription>Unresolved alerts awaiting triage.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.activeAlerts.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="size-4 text-status-success-text" />}
                title="Inbox clear"
                description="No active unresolved operational alerts."
                className="border-0 py-6"
              />
            ) : (
              data.activeAlerts.slice(0, 6).map((alert) => (
                <Link
                  key={alert.id}
                  href="/alerts"
                  className="block rounded-ds border border-hairline px-3 py-2 transition-colors duration-fast hover:bg-surface"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <Badge variant={alert.severity === 'critical' ? 'danger' : 'warning'}>
                      <AlertTriangle className="size-3" aria-hidden="true" />
                      <span>{alert.rule_key}</span>
                    </Badge>
                    <span className="text-caption text-ink-muted">
                      {alert.canteen_name ?? 'Org-wide'}
                    </span>
                  </div>
                  <p className="text-small font-medium text-ink-primary">{alert.message}</p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      {/* Quick Module Directory */}
      <section aria-label="Workspace modules" className="space-y-2.5">
        <h2 className="text-caption font-medium uppercase tracking-wider text-ink-muted">
          All Modules
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {visibleModules.map((item) => (
            <Link key={item.href} href={item.href}>
              <Card className="h-full transition-colors duration-fast hover:border-ink-muted hover:bg-surface/60">
                <CardHeader className="border-b-0 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-body-strong">{item.label}</CardTitle>
                    <ArrowRight className="size-4 text-ink-muted" aria-hidden="true" />
                  </div>
                  <CardDescription className="line-clamp-2 text-caption">
                    {item.summary}
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
