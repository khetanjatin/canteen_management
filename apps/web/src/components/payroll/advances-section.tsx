'use client';

import { useMemo, useState, type FormEvent } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { CalendarClock, Plus, Search } from 'lucide-react';
import { CreateAdvanceSchema } from '@gla-canteen/shared';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { DataTable } from '@/components/patterns/data-table';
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
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import { formatInr, formatMonthLabel } from '@/lib/payroll/helpers';
import type {
  AdvanceOverviewRow,
  PayrollFiltersState,
  PayrollModulePayload,
} from '@/lib/payroll/server';

export function AdvancesSection({
  data,
  filters,
  loading,
  onApplyFilters,
  onRefresh,
}: {
  data: PayrollModulePayload;
  filters: PayrollFiltersState;
  loading: boolean;
  onApplyFilters: (next: PayrollFiltersState) => void;
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [searchInput, setSearchInput] = useState(filters.q);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [staffId, setStaffId] = useState(data.staffOptions[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [givenOn, setGivenOn] = useState(data.serverBusinessDate);
  const [recoveryPerMonth, setRecoveryPerMonth] = useState('');
  const [note, setNote] = useState('');

  const [scheduleTarget, setScheduleTarget] = useState<AdvanceOverviewRow | null>(null);

  const summary = data.advancesOverview.summary;
  const advances = data.advancesOverview.advances;

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    const parsed = CreateAdvanceSchema.safeParse({
      staff_id: staffId,
      amount: Number(amount),
      given_on: givenOn,
      recovery_per_month: Number(recoveryPerMonth),
      note: note.trim() || null,
    });
    if (!parsed.success) {
      toast.error('Validation error', parsed.error.issues[0]?.message);
      return;
    }

    setCreating(true);
    try {
      const response = await apiFetch('/api/payroll/advances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const resBody = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Could not record advance', resBody.error);
        return;
      }
      toast.success(
        'Advance recorded',
        'Monthly recovery will apply automatically in payroll runs.',
      );
      setCreateOpen(false);
      setAmount('');
      setRecoveryPerMonth('');
      setNote('');
      await onRefresh();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to save advance.');
      }
    } finally {
      setCreating(false);
    }
  }

  const columns = useMemo<ColumnDef<AdvanceOverviewRow, unknown>[]>(
    () => [
      {
        accessorKey: 'staff_name',
        header: 'Employee',
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-ink-primary">
              <span className="font-mono text-caption text-ink-muted">
                {row.original.employee_code}
              </span>{' '}
              &middot; {row.original.staff_name}
            </p>
            <p className="text-caption text-ink-muted">
              {row.original.canteen_name}
              {row.original.note ? ` · ${row.original.note}` : ''}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'given_on',
        header: 'Given On',
        cell: ({ row }) => (
          <span className="tabular-nums whitespace-nowrap">
            {formatDisplayDate(row.original.given_on) || row.original.given_on}
          </span>
        ),
      },
      {
        accessorKey: 'amount',
        header: 'Amount',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => formatInr(row.original.amount),
      },
      {
        accessorKey: 'recovery_per_month',
        header: 'Monthly EMI',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => formatInr(row.original.recovery_per_month),
      },
      {
        accessorKey: 'recovered_amount',
        header: 'Recovered',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="text-status-success-text">
            {formatInr(row.original.recovered_amount)}
          </span>
        ),
      },
      {
        accessorKey: 'outstanding_amount',
        header: 'Outstanding',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-semibold text-status-locked-text">
            {formatInr(row.original.outstanding_amount)}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: ({ row }) =>
          row.original.outstanding_amount > 0 ? (
            <Badge variant="warning">{row.original.remaining_installments} mo left</Badge>
          ) : (
            <StatusBadge status="paid" label="Settled" />
          ),
      },
      {
        id: 'schedule',
        header: 'Schedule',
        meta: { align: 'right' },
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            size="sm"
            variant="secondary"
            onClick={(e) => {
              e.stopPropagation();
              setScheduleTarget(row.original);
            }}
          >
            <CalendarClock className="size-3.5" aria-hidden="true" />
            <span>Schedule</span>
          </Button>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <StatCard label="Total Disbursed" value={formatInr(summary.total_given)} />
        <StatCard
          label="Total Recovered"
          value={formatInr(summary.total_recovered)}
          deltaTone="positive"
        />
        <StatCard
          label="Outstanding Balance"
          value={formatInr(summary.total_outstanding)}
          deltaTone={summary.total_outstanding > 0 ? 'warning' : 'neutral'}
        />
        <StatCard
          label="Active Advances"
          value={summary.active_count}
          hint={`of ${summary.count} total advances`}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Staff Advances & Recovery Schedule</CardTitle>
            <CardDescription>
              Balances and monthly recovery schedules are computed in Postgres from finalized
              payroll advance recoveries.
            </CardDescription>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Record Advance</span>
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
            onSubmit={(e) => {
              e.preventDefault();
              onApplyFilters({ ...filters, q: searchInput.trim() });
            }}
          >
            <div className="flex-1">
              <Input
                leadingIcon={<Search className="size-4" />}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by staff name, code, or note..."
              />
            </div>
            <div className="w-full sm:w-52">
              <Select
                value={filters.canteenId}
                onChange={(e) => onApplyFilters({ ...filters, canteenId: e.target.value })}
              >
                <option value="all">All Canteens</option>
                {data.canteens.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary" loading={loading}>
              Filter
            </Button>
          </form>

          <DataTable
            data={advances}
            columns={columns}
            getRowId={(r) => r.id}
            showSearch={false}
            loading={loading}
            onRowClick={setScheduleTarget}
            emptyTitle="No advances recorded"
            emptyDescription="No salary advances match your current filter."
          />
        </CardContent>
      </Card>

      {/* Create Advance Drawer */}
      <Drawer
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Record Salary Advance"
        description="Advances are deducted automatically in draft and finalized payroll runs up to the monthly cap."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-advance-form" loading={creating}>
              Save Advance
            </Button>
          </div>
        }
      >
        <form id="create-advance-form" onSubmit={handleCreate} className="space-y-4">
          <FormField label="Staff Member" htmlFor="adv-staff" required>
            <Select
              id="adv-staff"
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
              required
            >
              {data.staffOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.employee_code} — {s.name}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Advance Amount (INR)" htmlFor="adv-amount" required>
              <Input
                id="adv-amount"
                type="number"
                min="1"
                step="0.01"
                className="tabular-nums"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Recovery Per Month (INR)" htmlFor="adv-emi" required>
              <Input
                id="adv-emi"
                type="number"
                min="1"
                step="0.01"
                className="tabular-nums"
                value={recoveryPerMonth}
                onChange={(e) => setRecoveryPerMonth(e.target.value)}
                required
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Given On" htmlFor="adv-date" required>
              <DatePicker id="adv-date" value={givenOn} onChange={setGivenOn} />
            </FormField>
            <FormField label="Note / Reason" htmlFor="adv-note">
              <Input
                id="adv-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional e.g. Medical / Festival"
              />
            </FormField>
          </div>
        </form>
      </Drawer>

      {/* Recovery Schedule Drawer */}
      <Drawer
        open={Boolean(scheduleTarget)}
        onOpenChange={(open) => !open && setScheduleTarget(null)}
        title={
          scheduleTarget
            ? `Recovery · ${scheduleTarget.employee_code} ${scheduleTarget.staff_name}`
            : 'Recovery Schedule'
        }
        description={
          scheduleTarget
            ? `Given ${formatInr(scheduleTarget.amount)} on ${scheduleTarget.given_on} · EMI ${formatInr(scheduleTarget.recovery_per_month)}/mo · Outstanding ${formatInr(scheduleTarget.outstanding_amount)}`
            : undefined
        }
        widthClass="max-w-xl"
      >
        <div className="space-y-5">
          <div>
            <h4 className="text-caption mb-2 font-semibold uppercase text-ink-secondary">
              Posted Recoveries (Finalized Payroll Runs)
            </h4>
            {scheduleTarget?.recoveries.length ? (
              <div className="overflow-x-auto rounded-ds-md border border-hairline">
                <table className="w-full text-left text-small">
                  <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2 font-medium">Payroll Month</th>
                      <th className="px-3 py-2 font-medium">Run Status</th>
                      <th className="px-3 py-2 text-right font-medium">Recovered</th>
                      <th className="px-3 py-2 font-medium">Paid On</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {scheduleTarget.recoveries.map((rec) => (
                      <tr key={rec.payslip_id}>
                        <td className="px-3 py-2">{formatMonthLabel(rec.month)}</td>
                        <td className="px-3 py-2 capitalize">{rec.run_status}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-status-success-text">
                          {formatInr(rec.amount)}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {rec.paid_on ? formatDisplayDate(rec.paid_on) : 'Pending'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rounded-ds-md border border-hairline py-4 text-center text-small text-ink-muted">
                No finalized recoveries posted yet.
              </p>
            )}
          </div>

          <div>
            <h4 className="text-caption mb-2 font-semibold uppercase text-ink-secondary">
              Projected Recovery Schedule
            </h4>
            {scheduleTarget?.schedule.length ? (
              <div className="overflow-x-auto rounded-ds-md border border-hairline">
                <table className="w-full text-left text-small">
                  <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2 font-medium">#</th>
                      <th className="px-3 py-2 font-medium">Projected Month</th>
                      <th className="px-3 py-2 text-right font-medium">Deduction</th>
                      <th className="px-3 py-2 text-right font-medium">Balance After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {scheduleTarget.schedule.map((item) => (
                      <tr key={item.installment_no}>
                        <td className="px-3 py-2 tabular-nums text-ink-muted">
                          {item.installment_no}
                        </td>
                        <td className="px-3 py-2">{formatMonthLabel(item.month)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatInr(item.scheduled_amount)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-ink-secondary">
                          {formatInr(item.balance_after)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-small text-status-success-text">Advance is fully settled.</p>
            )}
          </div>
        </div>
      </Drawer>
    </div>
  );
}
