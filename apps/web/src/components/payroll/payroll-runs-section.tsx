'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { SavePayslipLineSchema, type LineKind, type PayslipLine } from '@gla-canteen/shared';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { useAuth } from '@/components/auth/auth-provider';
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
import { RelativeTimestamp } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/date-picker';
import {
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField, Stepper } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import { withBasePath } from '@/lib/paths';
import { formatInr, formatMonthLabel } from '@/lib/payroll/helpers';
import type {
  PayrollFiltersState,
  PayrollModulePayload,
  PayrollRunDetails,
  PayrollRunPayslipRow,
  PayslipDetailPayload,
} from '@/lib/payroll/server';

export function PayrollRunsSection({
  data,
  filters,
  loading,
  onApplyFilters,
  onRefresh,
  onDetailsUpdated,
}: {
  data: PayrollModulePayload;
  filters: PayrollFiltersState;
  loading: boolean;
  onApplyFilters: (next: PayrollFiltersState) => void;
  onRefresh: () => Promise<void>;
  onDetailsUpdated: (details: PayrollRunDetails) => void;
}) {
  const { profile } = useAuth();
  const toast = useToast();
  const isSuperAdmin = profile.role === 'super_admin';

  const [genMonthYm, setGenMonthYm] = useState(filters.month.slice(0, 7));
  const [genCanteenId, setGenCanteenId] = useState(filters.canteenId);
  const [generating, setGenerating] = useState(false);

  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  const [markPaidTarget, setMarkPaidTarget] = useState<
    { mode: 'single'; payslip: PayrollRunPayslipRow } | { mode: 'all' } | null
  >(null);
  const [paidOnDate, setPaidOnDate] = useState(data.serverBusinessDate);
  const [markingPaid, setMarkingPaid] = useState(false);

  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);

  const [linesTargetPayslipId, setLinesTargetPayslipId] = useState<string | null>(null);
  const [lineKind, setLineKind] = useState<LineKind>('earning');
  const [lineLabel, setLineLabel] = useState('');
  const [lineAmount, setLineAmount] = useState('');
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [savingLine, setSavingLine] = useState(false);

  const [detailPayload, setDetailPayload] = useState<PayslipDetailPayload | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  const details = data.selectedRunDetails;
  const linesTargetPayslip = details?.payslips.find((p) => p.id === linesTargetPayslipId) ?? null;

  async function handleGenerateRun(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4}-\d{2}$/.test(genMonthYm)) {
      toast.error('Invalid month', 'Select a valid month (YYYY-MM).');
      return;
    }

    setGenerating(true);
    try {
      const response = await apiFetch('/api/payroll/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_month: `${genMonthYm}-01`,
          p_canteen_id: genCanteenId === 'all' ? null : genCanteenId,
        }),
      });
      const resBody = (await response.json().catch(() => ({}))) as {
        error?: string;
        details?: PayrollRunDetails;
      };
      if (!response.ok) {
        toast.error('Payroll generation failed', resBody.error);
        return;
      }
      toast.success(
        'Draft payroll generated',
        `Loaded ${resBody.details?.summary.payslip_count ?? 0} payslip(s) for ${formatMonthLabel(`${genMonthYm}-01`)}.`,
      );
      if (resBody.details) {
        onDetailsUpdated(resBody.details);
      } else {
        await onRefresh();
      }
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not generate draft payroll run.');
      }
    } finally {
      setGenerating(false);
    }
  }

  async function handleFinalizeConfirmed() {
    if (!details) return;
    setFinalizing(true);
    try {
      const response = await apiFetch(`/api/payroll/runs/${details.run.id}/finalize`, {
        method: 'POST',
      });
      const resBody = (await response.json().catch(() => ({}))) as {
        error?: string;
        details?: PayrollRunDetails;
        finalizeResult?: { warnings?: unknown[] };
      };
      if (!response.ok) {
        toast.error('Cannot finalize payroll run', resBody.error);
        return;
      }
      const warnCount = resBody.finalizeResult?.warnings?.length ?? 0;
      toast.success(
        'Payroll run finalized',
        warnCount > 0
          ? `Frozen with ${warnCount} incomplete attendance warning(s).`
          : 'Payslips frozen and advance recoveries recorded.',
      );
      setFinalizeOpen(false);
      if (resBody.details) {
        onDetailsUpdated(resBody.details);
      } else {
        await onRefresh();
      }
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not finalize payroll run.');
      }
    } finally {
      setFinalizing(false);
    }
  }

  async function handleMarkPaidSubmit(e: FormEvent) {
    e.preventDefault();
    if (!markPaidTarget || !details) return;
    setMarkingPaid(true);
    try {
      const endpoint =
        markPaidTarget.mode === 'all'
          ? `/api/payroll/runs/${details.run.id}/mark-all-paid`
          : `/api/payroll/payslips/${markPaidTarget.payslip.id}/mark-paid`;
      const response = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paid_on: paidOnDate || null }),
      });
      const resBody = (await response.json().catch(() => ({}))) as {
        error?: string;
        details?: PayrollRunDetails;
      };
      if (!response.ok) {
        toast.error('Could not mark paid', resBody.error);
        return;
      }
      toast.success(
        markPaidTarget.mode === 'all' ? 'All unpaid payslips marked paid' : 'Payslip marked paid',
      );
      setMarkPaidTarget(null);
      if (resBody.details) {
        onDetailsUpdated(resBody.details);
      } else {
        await onRefresh();
      }
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to update payment status.');
      }
    } finally {
      setMarkingPaid(false);
    }
  }

  async function handleReopenSubmit(e: FormEvent) {
    e.preventDefault();
    if (!details) return;
    if (!reopenReason.trim()) {
      toast.error('Reason required', 'Provide a reason for reopening this finalized payroll run.');
      return;
    }

    setReopening(true);
    try {
      const response = await apiFetch(`/api/payroll/runs/${details.run.id}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reopenReason.trim() }),
      });
      const resBody = (await response.json().catch(() => ({}))) as {
        error?: string;
        details?: PayrollRunDetails;
      };
      if (!response.ok) {
        toast.error('Could not reopen payroll run', resBody.error);
        return;
      }
      toast.success('Payroll run reopened to draft', 'Audit entry recorded.');
      setReopenOpen(false);
      setReopenReason('');
      if (resBody.details) {
        onDetailsUpdated(resBody.details);
      } else {
        await onRefresh();
      }
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to reopen payroll run.');
      }
    } finally {
      setReopening(false);
    }
  }

  function openLinesEditor(payslip: PayrollRunPayslipRow) {
    setLinesTargetPayslipId(payslip.id);
    setEditingLineId(null);
    setLineKind('earning');
    setLineLabel('');
    setLineAmount('');
  }

  function startEditLine(line: PayslipLine) {
    setEditingLineId(line.id);
    setLineKind(line.kind);
    setLineLabel(line.label);
    setLineAmount(String(line.amount));
  }

  async function handleSaveLine(e: FormEvent) {
    e.preventDefault();
    if (!linesTargetPayslip) return;
    const parsed = SavePayslipLineSchema.safeParse({
      line_id: editingLineId ?? undefined,
      kind: lineKind,
      label: lineLabel,
      amount: Number(lineAmount),
    });
    if (!parsed.success) {
      toast.error('Validation error', parsed.error.issues[0]?.message);
      return;
    }

    setSavingLine(true);
    try {
      const response = await apiFetch(`/api/payroll/payslips/${linesTargetPayslip.id}/lines`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const resBody = (await response.json().catch(() => ({}))) as {
        error?: string;
        details?: PayrollRunDetails;
      };
      if (!response.ok) {
        toast.error('Could not save payslip line', resBody.error);
        return;
      }
      toast.success('Payslip line saved', 'Draft totals and statutory deductions refreshed.');
      setEditingLineId(null);
      setLineLabel('');
      setLineAmount('');
      if (resBody.details) {
        onDetailsUpdated(resBody.details);
      }
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to save payslip line.');
      }
    } finally {
      setSavingLine(false);
    }
  }

  async function handleDeleteLine(lineId: string) {
    if (!linesTargetPayslip) return;
    setSavingLine(true);
    try {
      const response = await apiFetch(
        `/api/payroll/payslips/${linesTargetPayslip.id}/lines?lineId=${encodeURIComponent(lineId)}`,
        { method: 'DELETE' },
      );
      const resBody = (await response.json().catch(() => ({}))) as {
        error?: string;
        details?: PayrollRunDetails;
      };
      if (!response.ok) {
        toast.error('Could not delete line', resBody.error);
        return;
      }
      toast.success('Payslip line deleted');
      if (editingLineId === lineId) {
        setEditingLineId(null);
        setLineLabel('');
        setLineAmount('');
      }
      if (resBody.details) {
        onDetailsUpdated(resBody.details);
      }
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to remove payslip line.');
      }
    } finally {
      setSavingLine(false);
    }
  }

  async function openPayslipDetail(payslipId: string) {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailPayload(null);
    try {
      const response = await apiFetch(`/api/payroll/payslips/${payslipId}`);
      const resBody = (await response.json().catch(() => ({}))) as {
        error?: string;
        detail?: PayslipDetailPayload;
      };
      if (!response.ok || !resBody.detail) {
        toast.error('Failed loading payslip detail', resBody.error);
        setDetailOpen(false);
        return;
      }
      setDetailPayload(resBody.detail);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to load payslip detail.');
      }
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  }

  const payslipColumns = useMemo<ColumnDef<PayrollRunPayslipRow, unknown>[]>(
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
              {row.original.designation ? ` · ${row.original.designation}` : ''}
            </p>
          </div>
        ),
      },
      {
        id: 'days',
        header: 'Days / OT',
        cell: ({ row }) => (
          <div className="text-caption tabular-nums">
            <p className="text-ink-primary">
              P:{row.original.present_days} / PL:{row.original.paid_leave_days} / U:
              {row.original.unpaid_days}
            </p>
            <p className="text-ink-muted">
              OT {row.original.overtime_hours}h
              {row.original.missing_days > 0 ? (
                <span className="ml-1.5 font-semibold text-status-locked-text">
                  ({row.original.missing_days} unmarked)
                </span>
              ) : null}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'base_pay',
        header: 'Base + OT',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <div className="text-right tabular-nums">
            <p>{formatInr(row.original.base_pay)}</p>
            <p className="text-caption text-ink-muted">+{formatInr(row.original.overtime_pay)}</p>
          </div>
        ),
      },
      {
        accessorKey: 'bonus',
        header: 'Bonus',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <div className="text-right tabular-nums">
            <p>{formatInr(row.original.bonus)}</p>
            {row.original.lines.length > 0 ? (
              <p className="text-caption text-ink-muted">{row.original.lines.length} line(s)</p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'gross_pay',
        header: 'Gross',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-medium text-ink-primary">{formatInr(row.original.gross_pay)}</span>
        ),
      },
      {
        id: 'statutory',
        header: 'PF / ESI',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <div className="text-right text-caption tabular-nums">
            <p>PF {formatInr(row.original.pf_employee)}</p>
            <p className="text-ink-muted">ESI {formatInr(row.original.esi_employee)}</p>
          </div>
        ),
      },
      {
        id: 'deductions',
        header: 'Adv / Ded',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <div className="text-right text-caption tabular-nums">
            <p>Adv {formatInr(row.original.advance_recovery)}</p>
            <p className="text-ink-muted">Ded {formatInr(row.original.other_deductions)}</p>
          </div>
        ),
      },
      {
        accessorKey: 'net_pay',
        header: 'Net Pay',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-semibold text-status-success-text">
            {formatInr(row.original.net_pay)}
          </span>
        ),
      },
      {
        accessorKey: 'paid_on',
        header: 'Paid',
        cell: ({ row }) =>
          row.original.paid_on ? (
            <StatusBadge
              status="paid"
              label={formatDisplayDate(row.original.paid_on) || row.original.paid_on}
            />
          ) : (
            <StatusBadge status="pending" label="Unpaid" />
          ),
      },
      {
        id: 'actions',
        header: 'Actions',
        meta: { align: 'right' },
        enableSorting: false,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              {details?.run.status === 'draft' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openLinesEditor(p)}
                  title="Edit Bonus / Deduction Lines"
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  <span>Lines</span>
                </Button>
              ) : null}
              {details?.run.status === 'finalized' && !p.paid_on ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setPaidOnDate(data.serverBusinessDate);
                    setMarkPaidTarget({ mode: 'single', payslip: p });
                  }}
                >
                  Mark Paid
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void openPayslipDetail(p.id)}
                title="View Payslip & PDF"
              >
                <FileText className="size-4" aria-hidden="true" />
              </Button>
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.serverBusinessDate, details?.run.status],
  );

  const runStepIndex = details
    ? details.run.status === 'paid'
      ? 2
      : details.run.status === 'finalized'
        ? 1
        : 0
    : 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Generate or Open Monthly Payroll Run</CardTitle>
          <CardDescription>
            Pay, statutory deductions, and advance recoveries are computed transactionally in
            Postgres from attendance, salary structures, and statutory rules.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <form
            onSubmit={handleGenerateRun}
            className="flex flex-wrap items-end gap-3 lg:col-span-7"
          >
            <FormField label="Payroll Month" htmlFor="payroll-gen-month">
              <Input
                id="payroll-gen-month"
                type="month"
                value={genMonthYm}
                onChange={(e) => setGenMonthYm(e.target.value)}
                className="w-44 tabular-nums"
                required
              />
            </FormField>
            <div className="min-w-48 flex-1">
              <FormField label="Scope" htmlFor="payroll-gen-canteen">
                <Select
                  id="payroll-gen-canteen"
                  value={genCanteenId}
                  onChange={(e) => setGenCanteenId(e.target.value)}
                >
                  <option value="all">All Canteens (Unified Run)</option>
                  {data.canteens.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <Button type="submit" loading={generating}>
              <Play className="size-4" aria-hidden="true" />
              <span>{generating ? 'Generating...' : 'Generate / Refresh Draft'}</span>
            </Button>
          </form>

          <div className="flex flex-col justify-end lg:col-span-5">
            <FormField
              label={`Existing Payroll Runs (${data.runs.length})`}
              htmlFor="payroll-run-select"
            >
              <Select
                id="payroll-run-select"
                disabled={loading || data.runs.length === 0}
                value={filters.runId}
                onChange={(e) => onApplyFilters({ ...filters, runId: e.target.value })}
              >
                {data.runs.length === 0 ? (
                  <option value="">No payroll runs generated yet</option>
                ) : (
                  data.runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {formatMonthLabel(r.month)} — {r.canteen_name} ({r.status.toUpperCase()})
                    </option>
                  ))
                )}
              </Select>
            </FormField>
          </div>
        </CardContent>
      </Card>

      {!details ? (
        <Card>
          <CardContent className="py-12 text-center text-small text-ink-muted">
            Select a month and scope above and click <strong>Generate / Refresh Draft</strong> to
            create your first payroll run.
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Active Run Stepper & Actions */}
          <Card>
            <CardHeader className="space-y-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-heading">
                      {formatMonthLabel(details.run.month)} &mdash; {details.run.canteen_name}
                    </CardTitle>
                    <StatusBadge
                      status={
                        details.run.status === 'paid'
                          ? 'paid'
                          : details.run.status === 'finalized'
                            ? 'finalized'
                            : 'draft'
                      }
                    />
                    <Badge variant="outline">
                      Unmarked Attendance: {details.attendance_mode.toUpperCase()}
                    </Badge>
                  </div>
                  <CardDescription>
                    {details.run.finalized_at ? (
                      <>
                        Finalized <RelativeTimestamp iso={details.run.finalized_at} />
                      </>
                    ) : (
                      'Draft run — bonus/deduction lines can be edited and attendance regenerated cleanly.'
                    )}
                  </CardDescription>
                </div>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={withBasePath(`/api/payroll/runs/${details.run.id}/export`)}
                    download
                    className="bg-canvas text-ink-primary hover:bg-subtle inline-flex h-9 items-center justify-center gap-1.5 rounded-ds border border-hairline px-3 text-body font-medium transition-colors duration-fast"
                  >
                    <FileSpreadsheet className="size-4 text-brand-text" aria-hidden="true" />
                    <span>Export Accountant XLSX</span>
                  </a>

                  {details.run.status === 'draft' ? (
                    <Button onClick={() => setFinalizeOpen(true)}>
                      <Lock className="size-4" aria-hidden="true" />
                      <span>Finalize Run</span>
                    </Button>
                  ) : null}

                  {details.run.status === 'finalized' && details.summary.unpaid_count > 0 ? (
                    <Button
                      onClick={() => {
                        setPaidOnDate(data.serverBusinessDate);
                        setMarkPaidTarget({ mode: 'all' });
                      }}
                    >
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      <span>Mark All Paid ({details.summary.unpaid_count})</span>
                    </Button>
                  ) : null}

                  {isSuperAdmin && details.run.status !== 'draft' ? (
                    <Button
                      variant="danger"
                      onClick={() => {
                        setReopenReason('');
                        setReopenOpen(true);
                      }}
                    >
                      <RotateCcw className="size-4" aria-hidden="true" />
                      <span>Reopen Run</span>
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="border-t border-hairline pt-3">
                <Stepper
                  currentStepIndex={runStepIndex}
                  steps={[
                    { id: 'draft', label: 'Draft', description: 'Editable lines & adjustments' },
                    { id: 'finalized', label: 'Finalized', description: 'Snapshots frozen' },
                    { id: 'paid', label: 'Paid', description: 'All payslips disbursed' },
                  ]}
                />
              </div>
            </CardHeader>
          </Card>

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard
              label="Employees"
              value={details.summary.payslip_count}
              hint={`${details.summary.paid_count} paid · ${details.summary.unpaid_count} unpaid`}
            />
            <StatCard
              label="Base + Overtime"
              value={formatInr(details.summary.total_base_pay)}
              hint={`+${formatInr(details.summary.total_overtime_pay)} OT`}
            />
            <StatCard label="Gross Pay" value={formatInr(details.summary.total_gross_pay)} />
            <StatCard
              label="Statutory (Emp)"
              value={`PF ${formatInr(details.summary.total_pf_employee)}`}
              hint={`ESI ${formatInr(details.summary.total_esi_employee)}`}
            />
            <StatCard
              label="Advances + Ded"
              value={formatInr(details.summary.total_advance_recovery)}
              hint={`+${formatInr(details.summary.total_other_deductions)} other`}
            />
            <StatCard
              label="Net Payable"
              value={formatInr(details.summary.total_net_pay)}
              deltaTone="positive"
              delta="Ready"
            />
          </div>

          {details.warnings.length > 0 ? (
            <Card className="border-[#FDE68A] bg-status-locked-soft/60">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-title text-status-locked-text">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                    <span>Incomplete Attendance Warnings ({details.warnings.length} staff)</span>
                  </CardTitle>
                  <div className="flex gap-3 text-caption">
                    <Link
                      href={withBasePath(
                        `/staff?tab=attendance&attMonth=${details.run.month.slice(0, 7)}`,
                      )}
                      className="font-medium text-status-locked-text underline"
                    >
                      Open Attendance Grid
                    </Link>
                    {isSuperAdmin ? (
                      <Link
                        href={withBasePath('/settings')}
                        className="font-medium text-status-locked-text underline"
                      >
                        Change Block/Warn Setting
                      </Link>
                    ) : null}
                  </div>
                </div>
                <CardDescription className="text-status-locked-text">
                  {details.attendance_mode === 'block'
                    ? 'Current setting (block) prevents finalizing until all active days below have attendance marked.'
                    : 'Current setting (warn) allows finalizing with warnings recorded.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1.5">
                  {details.warnings.map((w) => (
                    <Badge key={w.staff_id} variant="outline" className="bg-canvas">
                      {w.employee_code} {w.name}: {w.marked_days}/{w.expected_days} marked (
                      {w.missing_days} missing)
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Employee Payslip Review</CardTitle>
              <CardDescription>
                Click any employee row to inspect full breakdown & download server-rendered PDF.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                data={details.payslips}
                columns={payslipColumns}
                getRowId={(r) => r.id}
                onRowClick={(row) => void openPayslipDetail(row.id)}
                emptyTitle="No payslips in run"
                emptyDescription="No staff with effective salary structures fell in scope for this month."
              />
            </CardContent>
          </Card>
        </>
      )}

      {/* Edit Bonus / Deduction Lines Drawer */}
      <Drawer
        open={Boolean(linesTargetPayslip)}
        onOpenChange={(open) => !open && setLinesTargetPayslipId(null)}
        title={
          linesTargetPayslip
            ? `Lines · ${linesTargetPayslip.employee_code} ${linesTargetPayslip.staff_name}`
            : 'Bonus & Deduction Lines'
        }
        description="Adding or removing lines saves directly to Postgres and recalculates Bonus, ESI, and Net Pay."
        widthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-ds-md border border-hairline">
            <table className="w-full text-left text-small">
              <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                <tr>
                  <th className="px-3 py-2 font-medium">Kind</th>
                  <th className="px-3 py-2 font-medium">Label</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {linesTargetPayslip?.lines.length ? (
                  linesTargetPayslip.lines.map((line) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2">
                        <Badge variant={line.kind === 'earning' ? 'success' : 'danger'}>
                          {line.kind}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-ink-primary">{line.label}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {formatInr(line.amount)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={savingLine}
                            onClick={() => startEditLine(line)}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={savingLine}
                            onClick={() => void handleDeleteLine(line.id)}
                          >
                            <Trash2
                              className="size-3.5 text-status-danger-text"
                              aria-hidden="true"
                            />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-ink-muted">
                      No itemized lines on this draft payslip yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleSaveLine}
            className="bg-surface space-y-3 rounded-ds-md border border-hairline p-3.5"
          >
            <p className="text-caption font-semibold uppercase text-ink-secondary">
              {editingLineId ? 'Edit Existing Line' : 'Add Earning / Deduction Line'}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField label="Kind" htmlFor="line-kind">
                <Select
                  id="line-kind"
                  value={lineKind}
                  onChange={(e) =>
                    setLineKind(e.target.value === 'deduction' ? 'deduction' : 'earning')
                  }
                >
                  <option value="earning">Earning (Bonus)</option>
                  <option value="deduction">Deduction</option>
                </Select>
              </FormField>
              <FormField label="Label" htmlFor="line-label" required>
                <Input
                  id="line-label"
                  value={lineLabel}
                  onChange={(e) => setLineLabel(e.target.value)}
                  placeholder="e.g. Festival Bonus"
                  required
                />
              </FormField>
              <FormField label="Amount (INR)" htmlFor="line-amt" required>
                <Input
                  id="line-amt"
                  type="number"
                  min="0"
                  step="0.01"
                  className="tabular-nums"
                  value={lineAmount}
                  onChange={(e) => setLineAmount(e.target.value)}
                  required
                />
              </FormField>
            </div>
            <div className="flex justify-end gap-2">
              {editingLineId ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setEditingLineId(null);
                    setLineLabel('');
                    setLineAmount('');
                  }}
                >
                  Cancel Edit
                </Button>
              ) : null}
              <Button type="submit" size="sm" loading={savingLine}>
                <Plus className="size-3.5" aria-hidden="true" />
                <span>
                  {savingLine ? 'Recalculating...' : editingLineId ? 'Update Line' : 'Add Line'}
                </span>
              </Button>
            </div>
          </form>
        </div>
      </Drawer>

      {/* Finalize ConfirmDialog */}
      <ConfirmDialog
        open={finalizeOpen}
        onOpenChange={setFinalizeOpen}
        title="Finalize Payroll Run"
        description={
          details
            ? `Finalizing freezes all payslip snapshots, writes advance recoveries, and locks attendance edits for ${formatMonthLabel(details.run.month)}.${
                details.warnings.length > 0
                  ? ` Warning: ${details.warnings.length} staff have unmarked days (mode: ${details.attendance_mode}).`
                  : ''
              }`
            : ''
        }
        confirmLabel="Confirm Finalize"
        loading={finalizing}
        onConfirm={() => void handleFinalizeConfirmed()}
      />

      {/* Mark Paid Dialog */}
      <Dialog
        open={Boolean(markPaidTarget)}
        onOpenChange={(open) => !open && setMarkPaidTarget(null)}
      >
        <DialogContent onClose={() => setMarkPaidTarget(null)}>
          <form onSubmit={handleMarkPaidSubmit}>
            <DialogHeader>
              <DialogTitle>
                {markPaidTarget?.mode === 'all'
                  ? 'Mark All Unpaid Payslips as Paid'
                  : `Mark Paid — ${markPaidTarget?.payslip.staff_name}`}
              </DialogTitle>
              <DialogDescription>
                When all payslips in a finalized run are marked paid, the run automatically updates
                to PAID.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <FormField label="Paid On Date" htmlFor="paid-on-date" required>
                <DatePicker id="paid-on-date" value={paidOnDate} onChange={setPaidOnDate} />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setMarkPaidTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={markingPaid}>
                {markingPaid ? 'Updating...' : 'Confirm Paid'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reopen Run Dialog */}
      <Dialog open={reopenOpen} onOpenChange={setReopenOpen}>
        <DialogContent onClose={() => setReopenOpen(false)}>
          <form onSubmit={handleReopenSubmit}>
            <DialogHeader>
              <DialogTitle>Reopen Finalized Payroll Run</DialogTitle>
              <DialogDescription>
                Reverts this run to draft, clears paid dates, and deletes advance recoveries for
                this run. Permanently logged to audit_log.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <FormField label="Reason for Reopening" htmlFor="reopen-reason" required>
                <Input
                  id="reopen-reason"
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  placeholder="e.g. Correcting missed overtime hours for EMP-102"
                  required
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setReopenOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" loading={reopening}>
                {reopening ? 'Reopening...' : 'Reopen Payroll Run'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Payslip Detail & Server-Rendered PDF Drawer */}
      <Drawer
        open={detailOpen}
        onOpenChange={setDetailOpen}
        title={
          detailPayload
            ? `Payslip · ${detailPayload.staff.employee_code} ${detailPayload.staff.name}`
            : 'Payslip Detail'
        }
        description={
          detailPayload
            ? `${formatMonthLabel(detailPayload.run.month)} · ${detailPayload.canteen.name} · ${detailPayload.run.status.toUpperCase()}`
            : 'Loading SQL snapshot...'
        }
        widthClass="max-w-2xl"
        footer={
          detailPayload ? (
            <div className="flex justify-between gap-2">
              <Button variant="secondary" onClick={() => setDetailOpen(false)}>
                Close
              </Button>
              <a
                href={withBasePath(`/api/payroll/payslips/${detailPayload.payslip.id}/pdf`)}
                download
                className="bg-brand text-white hover:bg-[#115E59] inline-flex h-9 items-center justify-center gap-1.5 rounded-ds px-3.5 text-body font-medium transition-colors duration-fast"
              >
                <Download className="size-4" aria-hidden="true" />
                <span>Download PDF</span>
              </a>
            </div>
          ) : null
        }
      >
        {detailLoading || !detailPayload ? (
          <p className="py-12 text-center text-small text-ink-muted">Loading payslip...</p>
        ) : (
          <div className="space-y-4">
            <div className="bg-surface grid grid-cols-2 gap-3 rounded-ds-md border border-hairline p-3.5 text-caption sm:grid-cols-4">
              <div>
                <p className="text-ink-muted">Present Days</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {detailPayload.payslip.present_days}
                </p>
              </div>
              <div>
                <p className="text-ink-muted">Paid Leave</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {detailPayload.payslip.paid_leave_days}
                </p>
              </div>
              <div>
                <p className="text-ink-muted">Unpaid Days</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {detailPayload.payslip.unpaid_days}
                </p>
              </div>
              <div>
                <p className="text-ink-muted">Overtime</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {detailPayload.payslip.overtime_hours} hrs
                </p>
              </div>
              <p className="col-span-2 text-ink-secondary sm:col-span-4">
                Breakdown: Present {detailPayload.attendance_breakdown.present}, Half Day{' '}
                {detailPayload.attendance_breakdown.half_day}, Paid Leave{' '}
                {detailPayload.attendance_breakdown.paid_leave}, Unpaid Leave{' '}
                {detailPayload.attendance_breakdown.unpaid_leave}, Week Off{' '}
                {detailPayload.attendance_breakdown.week_off}, Holiday{' '}
                {detailPayload.attendance_breakdown.holiday}, Absent{' '}
                {detailPayload.attendance_breakdown.absent}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-ds-md border border-hairline p-3.5">
                <h4 className="text-caption mb-2 font-semibold uppercase text-ink-secondary">
                  Earnings
                </h4>
                <dl className="space-y-1.5 text-small">
                  <div className="flex justify-between">
                    <dt className="text-ink-secondary">Base Pay</dt>
                    <dd className="font-mono tabular-nums">
                      {formatInr(detailPayload.payslip.base_pay)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ink-secondary">Overtime Pay</dt>
                    <dd className="font-mono tabular-nums">
                      {formatInr(detailPayload.payslip.overtime_pay)}
                    </dd>
                  </div>
                  {detailPayload.lines
                    .filter((l) => l.kind === 'earning')
                    .map((l) => (
                      <div key={l.id} className="flex justify-between text-status-success-text">
                        <dt>{l.label}</dt>
                        <dd className="font-mono tabular-nums">{formatInr(l.amount)}</dd>
                      </div>
                    ))}
                  <div className="flex justify-between border-t border-hairline pt-1.5 font-semibold text-ink-primary">
                    <dt>Gross Pay</dt>
                    <dd className="font-mono tabular-nums">
                      {formatInr(detailPayload.payslip.gross_pay)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-ds-md border border-hairline p-3.5">
                <h4 className="text-caption mb-2 font-semibold uppercase text-ink-secondary">
                  Deductions
                </h4>
                <dl className="space-y-1.5 text-small">
                  <div className="flex justify-between">
                    <dt className="text-ink-secondary">PF (Employee)</dt>
                    <dd className="font-mono tabular-nums">
                      {formatInr(detailPayload.payslip.pf_employee)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ink-secondary">ESI (Employee)</dt>
                    <dd className="font-mono tabular-nums">
                      {formatInr(detailPayload.payslip.esi_employee)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ink-secondary">Advance Recovery</dt>
                    <dd className="font-mono tabular-nums">
                      {formatInr(detailPayload.payslip.advance_recovery)}
                    </dd>
                  </div>
                  {detailPayload.lines
                    .filter((l) => l.kind === 'deduction')
                    .map((l) => (
                      <div key={l.id} className="flex justify-between text-status-danger-text">
                        <dt>{l.label}</dt>
                        <dd className="font-mono tabular-nums">{formatInr(l.amount)}</dd>
                      </div>
                    ))}
                  <div className="flex justify-between border-t border-hairline pt-1.5 font-semibold text-ink-primary">
                    <dt>Total Deductions</dt>
                    <dd className="font-mono tabular-nums">
                      {formatInr(detailPayload.payslip.total_deductions)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="bg-status-success-soft flex flex-wrap items-center justify-between gap-2 rounded-ds-md border border-[#BBF7D0] px-4 py-3">
              <div>
                <p className="text-caption font-semibold uppercase text-status-success-text">
                  Net Payable
                </p>
                <p className="text-caption text-status-success-text">
                  Employer Statutory: PF {formatInr(detailPayload.payslip.pf_employer)} · ESI{' '}
                  {formatInr(detailPayload.payslip.esi_employer)}
                </p>
              </div>
              <p className="text-display font-mono tabular-nums text-status-success-text">
                {formatInr(detailPayload.payslip.net_pay)}
              </p>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
