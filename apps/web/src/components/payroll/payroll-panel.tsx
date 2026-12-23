'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/ui/states';
import { UnderlineTabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type { PayrollSectionTab } from '@/lib/payroll/helpers';
import type {
  PayrollFiltersState,
  PayrollModulePayload,
  PayrollRunDetails,
} from '@/lib/payroll/server';
import { AdvancesSection } from './advances-section';
import { PayrollRunsSection } from './payroll-runs-section';
import { SalaryStructuresSection } from './salary-structures-section';
import { StatutoryRulesSection } from './statutory-rules-section';

function buildPayrollUrl(filters: PayrollFiltersState, isApi = false): string {
  const params = new URLSearchParams();
  params.set('tab', filters.tab);
  params.set('month', filters.month);
  if (filters.canteenId !== 'all') params.set('canteenId', filters.canteenId);
  if (filters.runId) params.set('runId', filters.runId);
  if (filters.q) params.set('q', filters.q);

  return `${isApi ? '/api/payroll' : '/payroll'}?${params.toString()}`;
}

export function PayrollPanel({ initialData }: { initialData: PayrollModulePayload }) {
  const router = useRouter();
  const toast = useToast();

  const [data, setData] = useState<PayrollModulePayload>(initialData);
  const [filters, setFilters] = useState<PayrollFiltersState>(initialData.filters);
  const [loading, setLoading] = useState(false);

  async function applyFilters(nextFilters: PayrollFiltersState) {
    setFilters(nextFilters);
    router.replace(buildPayrollUrl(nextFilters, false), { scroll: false });
    setLoading(true);
    try {
      const response = await apiFetch(buildPayrollUrl(nextFilters, true));
      const payload = (await response.json().catch(() => ({}))) as PayrollModulePayload & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed loading payroll data', payload.error);
        return;
      }
      setData(payload);
      setFilters(payload.filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not refresh payroll workspace.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function refreshCurrent() {
    await applyFilters(filters);
  }

  function handleRunDetailsUpdated(details: PayrollRunDetails) {
    const nextFilters: PayrollFiltersState = {
      ...filters,
      runId: details.run.id,
      month: details.run.month,
    };
    setFilters(nextFilters);
    router.replace(buildPayrollUrl(nextFilters, false), { scroll: false });
    setData((prev) => {
      const existingIndex = prev.runs.findIndex((r) => r.id === details.run.id);
      const nextRunEntry = {
        id: details.run.id,
        month: details.run.month,
        canteen_id: details.run.canteen_id,
        canteen_name: details.run.canteen_name,
        status: details.run.status,
        created_by: details.run.created_by,
        finalized_at: details.run.finalized_at,
      };
      const nextRuns =
        existingIndex >= 0
          ? prev.runs.map((r, i) => (i === existingIndex ? nextRunEntry : r))
          : [nextRunEntry, ...prev.runs];

      return {
        ...prev,
        filters: nextFilters,
        runs: nextRuns,
        selectedRunDetails: details,
      };
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll & Statutory Compliance"
        description="Server-computed monthly runs, effective-dated salary revisions, employee advances, and PF/ESI statutory rules."
      />

      <UnderlineTabs
        value={filters.tab}
        onChange={(nextTab: PayrollSectionTab) => void applyFilters({ ...filters, tab: nextTab })}
        tabs={[
          { id: 'runs', label: 'Payroll Runs', count: data.runs.length },
          { id: 'structures', label: 'Salary Structures', count: data.salaryGroups.length },
          {
            id: 'advances',
            label: 'Advances & Recovery',
            count: data.advancesOverview.advances.length,
          },
          { id: 'statutory', label: 'Statutory Rules', count: data.statutoryRules.length },
        ]}
      />

      {filters.tab === 'runs' && (
        <PayrollRunsSection
          data={data}
          filters={filters}
          loading={loading}
          onApplyFilters={applyFilters}
          onRefresh={refreshCurrent}
          onDetailsUpdated={handleRunDetailsUpdated}
        />
      )}

      {filters.tab === 'structures' && (
        <SalaryStructuresSection
          data={data}
          filters={filters}
          loading={loading}
          onApplyFilters={applyFilters}
          onRefresh={refreshCurrent}
        />
      )}

      {filters.tab === 'advances' && (
        <AdvancesSection
          data={data}
          filters={filters}
          loading={loading}
          onApplyFilters={applyFilters}
          onRefresh={refreshCurrent}
        />
      )}

      {filters.tab === 'statutory' && (
        <StatutoryRulesSection data={data} onRefresh={refreshCurrent} />
      )}
    </div>
  );
}
