'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/ui/states';
import { UnderlineTabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type { StaffSectionTab } from '@/lib/staff/helpers';
import type { StaffFiltersState, StaffModulePayload } from '@/lib/staff/server';
import { AttendanceGridSection } from './attendance-grid-section';
import { LeaveManagementSection } from './leave-management-section';
import { HolidaysSection, ShiftsSection } from './shifts-holidays-section';
import { StaffDirectorySection } from './staff-directory-section';

function buildStaffUrl(filters: StaffFiltersState, isApi = false): string {
  const params = new URLSearchParams();
  params.set('tab', filters.tab);
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 12) params.set('pageSize', String(filters.pageSize));
  if (filters.q) params.set('q', filters.q);
  if (filters.canteenId !== 'all') params.set('canteenId', filters.canteenId);
  if (filters.status !== 'all') params.set('status', filters.status);
  params.set('leaveYear', String(filters.leaveYear));
  if (filters.attCanteenId) params.set('attCanteenId', filters.attCanteenId);
  params.set('attMonth', filters.attMonth);
  params.set('holidayYear', String(filters.holidayYear));

  return `${isApi ? '/api/staff' : '/staff'}?${params.toString()}`;
}

export function StaffPanel({ initialData }: { initialData: StaffModulePayload }) {
  const router = useRouter();
  const toast = useToast();

  const [data, setData] = useState<StaffModulePayload>(initialData);
  const [filters, setFilters] = useState<StaffFiltersState>(initialData.filters);
  const [loading, setLoading] = useState(false);

  async function applyFilters(nextFilters: StaffFiltersState) {
    setFilters(nextFilters);
    router.replace(buildStaffUrl(nextFilters, false), { scroll: false });
    setLoading(true);
    try {
      const response = await apiFetch(buildStaffUrl(nextFilters, true));
      const payload = (await response.json().catch(() => ({}))) as StaffModulePayload & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed loading staff module', payload.error);
        return;
      }
      setData(payload);
      setFilters(payload.filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not refresh staff workspace.');
      }
    } finally {
      setLoading(false);
    }
  }

  function switchTab(nextTab: StaffSectionTab) {
    void applyFilters({ ...filters, tab: nextTab });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff & Attendance"
        description="Employee profiles, canteen transfers, shifts, holiday-aware attendance grid, and leave balances."
      />

      <UnderlineTabs
        value={filters.tab}
        onChange={switchTab}
        tabs={[
          { id: 'directory', label: 'Staff & Transfers', count: data.staffPage.pagination.total },
          { id: 'attendance', label: 'Attendance Grid' },
          { id: 'leaves', label: 'Leave & Balances' },
          { id: 'shifts', label: 'Shifts', count: data.shifts.length },
          { id: 'holidays', label: 'Holidays', count: data.holidays.length },
        ]}
      />

      {filters.tab === 'directory' ? (
        <StaffDirectorySection
          data={data}
          filters={filters}
          loading={loading}
          onApplyFilters={applyFilters}
        />
      ) : null}

      {filters.tab === 'attendance' ? (
        <AttendanceGridSection
          data={data}
          filters={filters}
          loading={loading}
          onApplyFilters={applyFilters}
        />
      ) : null}

      {filters.tab === 'leaves' ? (
        <LeaveManagementSection data={data} filters={filters} onApplyFilters={applyFilters} />
      ) : null}

      {filters.tab === 'shifts' ? (
        <ShiftsSection data={data} filters={filters} onApplyFilters={applyFilters} />
      ) : null}

      {filters.tab === 'holidays' ? (
        <HolidaysSection data={data} filters={filters} onApplyFilters={applyFilters} />
      ) : null}
    </div>
  );
}
