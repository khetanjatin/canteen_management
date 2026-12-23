'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarRange } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { FormField, PageHeader } from '@/components/ui/states';
import { UnderlineTabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type { PerformanceTab } from '@/lib/performance/analytics';
import type { PerformanceFiltersState, PerformanceModulePayload } from '@/lib/performance/server';
import { AlertsCenterSection } from './alerts-center-section';
import { PatternsProductivitySection } from './patterns-productivity-section';
import { RankingsComparisonSection } from './rankings-comparison-section';
import { ScorecardSection } from './scorecard-section';

function buildPerformanceUrl(
  filters: PerformanceFiltersState,
  baseRoute: '/performance' | '/alerts',
  isApi = false,
): string {
  const params = new URLSearchParams();
  params.set('tab', filters.tab);
  params.set('month', filters.month);
  params.set('months', String(filters.months));
  if (filters.canteenId !== 'all') params.set('canteenId', filters.canteenId);
  if (filters.designation !== 'all') params.set('designation', filters.designation);
  if (filters.staffId) params.set('staffId', filters.staffId);
  params.set('alertStatus', filters.alertStatus);

  return `${isApi ? '/api/performance' : baseRoute}?${params.toString()}`;
}

export function PerformancePanel({
  initialData,
  basePathRoute = '/performance',
  alertsOnly = false,
}: {
  initialData: PerformanceModulePayload;
  basePathRoute?: '/performance' | '/alerts';
  alertsOnly?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();

  const [data, setData] = useState<PerformanceModulePayload>(initialData);
  const [filters, setFilters] = useState<PerformanceFiltersState>(initialData.filters);
  const [loading, setLoading] = useState(false);

  async function applyFilters(nextFilters: PerformanceFiltersState) {
    setFilters(nextFilters);
    router.replace(buildPerformanceUrl(nextFilters, basePathRoute, false), { scroll: false });
    setLoading(true);
    try {
      const response = await apiFetch(buildPerformanceUrl(nextFilters, basePathRoute, true));
      const payload = (await response.json().catch(() => ({}))) as PerformanceModulePayload & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed loading performance metrics', payload.error);
        return;
      }
      setData(payload);
      setFilters(payload.filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not refresh performance dashboard.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function refreshCurrent() {
    await applyFilters(filters);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={alertsOnly ? 'Alerts Center' : 'Performance & Analytics'}
        description={
          alertsOnly
            ? 'Operational alerts triggered by configured threshold rules, with snooze and resolve actions.'
            : 'Staff scorecards, canteen efficiency comparisons, absence heatmaps, and alert rules.'
        }
      />

      {!alertsOnly ? (
        <>
          <UnderlineTabs
            value={filters.tab}
            onChange={(nextTab: PerformanceTab) => void applyFilters({ ...filters, tab: nextTab })}
            tabs={[
              { id: 'scorecard', label: 'Staff Scorecard' },
              { id: 'rankings', label: 'Rankings & Canteens' },
              { id: 'patterns', label: 'Absences & Productivity' },
              {
                id: 'alerts',
                label: 'Alerts Center',
                count: data.alertCounts.active > 0 ? data.alertCounts.active : undefined,
              },
            ]}
          />

          <Card>
            <CardContent className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField label="Focus Month" htmlFor="perf-filter-month">
                <Input
                  id="perf-filter-month"
                  type="month"
                  className="tabular-nums"
                  disabled={loading}
                  value={filters.month.slice(0, 7)}
                  onChange={(e) => {
                    if (/^\d{4}-\d{2}$/.test(e.target.value)) {
                      void applyFilters({ ...filters, month: `${e.target.value}-01` });
                    }
                  }}
                />
              </FormField>

              <FormField label="Canteen Scope" htmlFor="perf-filter-canteen">
                <Select
                  id="perf-filter-canteen"
                  disabled={loading}
                  value={filters.canteenId}
                  onChange={(e) => applyFilters({ ...filters, canteenId: e.target.value })}
                >
                  <option value="all">All Canteens</option>
                  {data.canteens.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Designation" htmlFor="perf-filter-desig">
                <Select
                  id="perf-filter-desig"
                  disabled={loading}
                  value={filters.designation}
                  onChange={(e) => applyFilters({ ...filters, designation: e.target.value })}
                >
                  <option value="all">All Designations</option>
                  {data.designations.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Trend Horizon">
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={filters.months === 6 ? 'primary' : 'secondary'}
                    className="flex-1"
                    disabled={loading}
                    onClick={() => applyFilters({ ...filters, months: 6 })}
                  >
                    <CalendarRange className="size-3.5" aria-hidden="true" />
                    <span>6 Months</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={filters.months === 12 ? 'primary' : 'secondary'}
                    className="flex-1"
                    disabled={loading}
                    onClick={() => applyFilters({ ...filters, months: 12 })}
                  >
                    <CalendarRange className="size-3.5" aria-hidden="true" />
                    <span>12 Months</span>
                  </Button>
                </div>
              </FormField>
            </CardContent>
          </Card>
        </>
      ) : null}

      {(alertsOnly || filters.tab === 'alerts') && (
        <AlertsCenterSection
          data={data}
          filters={filters}
          onApplyFilters={applyFilters}
          onRefresh={refreshCurrent}
        />
      )}

      {!alertsOnly && filters.tab === 'scorecard' && (
        <ScorecardSection data={data} filters={filters} onApplyFilters={applyFilters} />
      )}

      {!alertsOnly && filters.tab === 'rankings' && (
        <RankingsComparisonSection
          data={data}
          filters={filters}
          onSelectStaff={(staffId) => applyFilters({ ...filters, tab: 'scorecard', staffId })}
        />
      )}

      {!alertsOnly && filters.tab === 'patterns' && (
        <PatternsProductivitySection data={data} filters={filters} />
      )}
    </div>
  );
}
