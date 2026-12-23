'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, Eye, Pencil, ReceiptIndianRupee, Search } from 'lucide-react';
import { formatDisplayDate, formatInrMoney } from '@gla-canteen/shared/design/tokens';
import { DataTable } from '@/components/patterns/data-table';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, StatCard } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField } from '@/components/ui/states';
import { UnderlineTabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { CanteenWorkspaceHeader } from '@/components/workspace/canteen-workspace-header';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type {
  SaleRecordView,
  SalesItemAggregateRow,
  SalesSortBy,
  SalesVerificationFilter,
  SalesWorkspaceFilters,
  SalesWorkspaceResponse,
  SortDirection,
} from '@/lib/workspace/sales';
import type { DateRangePeriod } from '@/lib/workspace/server-time';

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildSalesUrl(
  canteenId: string,
  filters: SalesWorkspaceFilters,
  mode: 'per_canteen' | 'flat' | 'api' | 'export_csv' | 'export_xlsx',
): string {
  const params = new URLSearchParams();
  if (mode !== 'per_canteen') params.set('canteenId', canteenId);
  params.set('period', filters.period);
  params.set('from', filters.from);
  params.set('to', filters.to);
  params.set('view', filters.view);
  params.set('verificationStatus', filters.verificationStatus);
  if (filters.q) params.set('q', filters.q);
  params.set('sortBy', filters.sortBy);
  params.set('sortDir', filters.sortDir);
  if (filters.page > 1 && mode !== 'export_csv' && mode !== 'export_xlsx') {
    params.set('page', String(filters.page));
  }
  if (filters.pageSize !== 15 && mode !== 'export_csv' && mode !== 'export_xlsx') {
    params.set('pageSize', String(filters.pageSize));
  }
  if (mode === 'export_csv') params.set('format', 'csv');
  if (mode === 'export_xlsx') params.set('format', 'xlsx');

  const prefix =
    mode === 'export_csv' || mode === 'export_xlsx'
      ? '/api/sales/export'
      : mode === 'api'
        ? '/api/sales'
        : mode === 'per_canteen'
          ? `/canteens/${canteenId}/sales`
          : '/sales';
  return `${prefix}?${params.toString()}`;
}

export function SalesWorkspacePanel({
  initialData,
  routeMode,
}: {
  initialData: SalesWorkspaceResponse;
  routeMode: 'per_canteen' | 'flat';
}) {
  const router = useRouter();
  const toast = useToast();

  const [data, setData] = useState<SalesWorkspaceResponse>(initialData);
  const [filters, setFilters] = useState<SalesWorkspaceFilters>(initialData.filters);
  const [searchInput, setSearchInput] = useState(initialData.filters.q);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<'csv' | 'xlsx' | null>(null);

  const [inspectSale, setInspectSale] = useState<SaleRecordView | null>(null);
  const [verifyDrawer, setVerifyDrawer] = useState<{
    sale: SaleRecordView;
    mode: 'verify' | 'update';
  } | null>(null);
  const [adjInput, setAdjInput] = useState('0');
  const [adjReason, setAdjReason] = useState('');
  const [verifying, setVerifying] = useState(false);

  async function refreshSales(nextFilters: SalesWorkspaceFilters) {
    setFilters(nextFilters);
    router.replace(buildSalesUrl(data.canteen.id, nextFilters, routeMode), { scroll: false });
    setLoading(true);
    try {
      const response = await apiFetch(buildSalesUrl(data.canteen.id, nextFilters, 'api'));
      const payload = (await response.json().catch(() => ({}))) as SalesWorkspaceResponse & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed loading sales', payload.error);
        return;
      }
      setData(payload);
      setFilters(payload.filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to refresh sales workspace.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleExport(format: 'csv' | 'xlsx') {
    setExporting(format);
    try {
      const response = await apiFetch(
        buildSalesUrl(data.canteen.id, filters, format === 'xlsx' ? 'export_xlsx' : 'export_csv'),
      );
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        toast.error('Export failed', errPayload.error ?? 'Could not export sales report.');
        return;
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sales-${data.canteen.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${filters.from}-to-${filters.to}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(
        `Exported ${format.toUpperCase()}`,
        'One row per sale item, totals once per sale.',
      );
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Export failed', 'Unable to download export.');
      }
    } finally {
      setExporting(null);
    }
  }

  async function handleSubmitVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verifyDrawer) return;

    const adjustment = Number(adjInput);
    if (!Number.isFinite(adjustment)) {
      toast.error('Invalid adjustment', 'Next-day adjustment must be a valid number.');
      return;
    }

    const { sale, mode } = verifyDrawer;
    const prevSnapshot = data;

    setData((prev) => ({
      ...prev,
      dateWiseSales: prev.dateWiseSales.map((s) =>
        s.id === sale.id
          ? {
              ...s,
              next_day_adjustment: adjustment,
              next_day_reason: adjReason.trim() || null,
              verified_by: 'pending-refresh',
            }
          : s,
      ),
    }));

    setVerifyDrawer(null);
    setVerifying(true);

    try {
      const endpoint =
        mode === 'verify'
          ? `/api/sales/${sale.id}/verify`
          : `/api/sales/${sale.id}/update-verification`;

      const response = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_adjustment: adjustment,
          p_reason: adjReason.trim() || null,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setData(prevSnapshot);
        toast.error('Verification failed', payload.error);
        return;
      }

      toast.success(
        mode === 'verify' ? 'Sale verified & canteen locked' : 'Verification updated',
        `Business date ${sale.business_date}`,
      );
      await refreshSales(filters);
    } catch (err) {
      setData(prevSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Verification failed', 'Network error.');
      }
    } finally {
      setVerifying(false);
    }
  }

  function openVerify(sale: SaleRecordView, mode: 'verify' | 'update') {
    setAdjInput(String(sale.next_day_adjustment));
    setAdjReason(sale.next_day_reason ?? '');
    setVerifyDrawer({ sale, mode });
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void refreshSales({ ...filters, q: searchInput.trim(), page: 1 });
  }

  const dateWiseColumns = useMemo<ColumnDef<SaleRecordView, unknown>[]>(
    () => [
      {
        accessorKey: 'business_date',
        header: 'Business Date',
        cell: ({ row }) => (
          <div>
            <p className="font-medium tabular-nums text-ink-primary">
              {formatDisplayDate(row.original.business_date) || row.original.business_date}
            </p>
            <p className="text-caption tabular-nums text-ink-muted">
              {row.original.items.length} item(s) · By {row.original.created_by_label}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'items_subtotal',
        header: 'Subtotal',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => formatInrMoney(row.original.items_subtotal),
      },
      {
        accessorKey: 'previous_day_adjustment',
        header: 'Prev Adj',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <div className="text-right">
            <span className="tabular-nums">
              {formatInrMoney(row.original.previous_day_adjustment)}
            </span>
            {row.original.previous_day_reason ? (
              <p className="text-caption max-w-[140px] truncate text-ink-muted">
                {row.original.previous_day_reason}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'total_amount',
        header: 'Total',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-semibold tabular-nums text-ink-primary">
            {formatInrMoney(row.original.total_amount)}
          </span>
        ),
      },
      {
        id: 'payments',
        header: 'Payments (Cash / Online / Other)',
        cell: ({ row }) => (
          <span className="text-small tabular-nums whitespace-nowrap text-ink-secondary">
            {formatInrMoney(row.original.cash_amount)} /{' '}
            {formatInrMoney(row.original.online_amount)} /{' '}
            {formatInrMoney(row.original.other_amount)}
          </span>
        ),
      },
      {
        accessorKey: 'next_day_adjustment',
        header: 'Next Adj',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <div className="text-right">
            <span className="tabular-nums">{formatInrMoney(row.original.next_day_adjustment)}</span>
            {row.original.next_day_reason ? (
              <p className="text-caption max-w-[140px] truncate text-ink-muted">
                {row.original.next_day_reason}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        id: 'verification',
        header: 'Verification',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <StatusBadge status={row.original.verified_by ? 'verified' : 'pending'} />
            {row.original.verified_by_label ? (
              <p className="text-caption text-ink-secondary">
                Verified by {row.original.verified_by_label}
                {row.original.verified_at ? ` · ${formatTimestamp(row.original.verified_at)}` : ''}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        id: 'actions',
        header: 'Actions',
        meta: { align: 'right' },
        enableSorting: false,
        cell: ({ row }) => {
          const sale = row.original;
          const isCurrentBusinessDate = sale.business_date === data.clock.businessDate;
          return (
            <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setInspectSale(sale)}
                title="View line items"
              >
                <Eye className="size-3.5" aria-hidden="true" />
                <span>Items</span>
              </Button>
              {!sale.verified_by ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={verifying}
                  onClick={() => openVerify(sale, 'verify')}
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  <span>Verify</span>
                </Button>
              ) : isCurrentBusinessDate ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={verifying}
                  onClick={() => openVerify(sale, 'update')}
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  <span>Edit Adj</span>
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [data.clock.businessDate, verifying],
  );

  const itemWiseColumns = useMemo<ColumnDef<SalesItemAggregateRow, unknown>[]>(
    () => [
      {
        accessorKey: 'item_name',
        header: 'Item',
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-ink-primary">{row.original.item_name}</p>
            {row.original.item_name_hindi ? (
              <p className="text-caption text-ink-muted">{row.original.item_name_hindi}</p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'category_name',
        header: 'Category & Mode',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="text-small text-ink-secondary">{row.original.category_name}</span>
            <Badge variant={row.original.stock_mode === 'meter' ? 'accent' : 'outline'}>
              {row.original.stock_mode}
            </Badge>
          </div>
        ),
      },
      {
        accessorKey: 'total_quantity',
        header: 'Total Qty Sold',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => `${row.original.total_quantity} ${row.original.unit_abbreviation}`,
      },
      {
        accessorKey: 'avg_unit_price',
        header: 'Avg Unit Price',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => formatInrMoney(row.original.avg_unit_price),
      },
      {
        accessorKey: 'total_revenue',
        header: 'Total Revenue',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-semibold text-ink-primary">
            {formatInrMoney(row.original.total_revenue)}
          </span>
        ),
      },
      {
        accessorKey: 'sale_days_count',
        header: 'Days Sold',
        meta: { align: 'right', numeric: true },
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <CanteenWorkspaceHeader
        canteen={data.canteen}
        canteens={data.canteens}
        clock={data.clock}
        activeSection="sales"
        baseRouteMode={routeMode}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={`Total Sales (${data.summary.saleCount} days)`}
          value={formatInrMoney(data.summary.totalSalesAmount)}
          hint={`Subtotal ${formatInrMoney(data.summary.itemsSubtotal)} · Verified ${data.summary.verifiedCount}/${data.summary.saleCount}`}
        />
        <StatCard
          label="Avg Daily (Active Sale Days)"
          value={formatInrMoney(data.summary.avgDailySalesActiveDays)}
          hint={`Over ${data.summary.activeSaleDays} day(s) with sales`}
        />
        <StatCard
          label="Avg Daily (Calendar Days)"
          value={formatInrMoney(data.summary.avgDailySalesCalendarDays)}
          hint={`Over ${data.summary.calendarDays} calendar day(s)`}
        />
        <StatCard
          label="Payment Split"
          value={`${formatInrMoney(data.summary.totalCash, 0)} / ${formatInrMoney(data.summary.totalOnline, 0)}`}
          hint={`Cash / Online · Other ${formatInrMoney(data.summary.totalOther)} · Prev Adj ${formatInrMoney(data.summary.totalPrevAdjustment)}`}
        />
      </div>

      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <UnderlineTabs
              value={filters.view}
              onChange={(next) => void refreshSales({ ...filters, view: next, page: 1 })}
              tabs={[
                { id: 'date_wise', label: 'Date-Wise Sales' },
                { id: 'item_wise', label: 'Item-Wise Sales' },
              ]}
            />
            <span className="text-caption tabular-nums text-ink-muted">
              Next-day adjustments total: {formatInrMoney(data.summary.totalNextAdjustment)}
            </span>
          </div>

          <form onSubmit={handleSearchSubmit} className="space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <Select
                aria-label="Period preset"
                value={filters.period}
                onChange={(e) =>
                  void refreshSales({
                    ...filters,
                    period: e.target.value as DateRangePeriod,
                    page: 1,
                  })
                }
              >
                <option value="today">Today ({data.clock.businessDate})</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last {data.clock.historyDefaultDays} Days</option>
                <option value="this_month">This Month</option>
                <option value="last_month">Last Month</option>
                <option value="custom">Custom Range</option>
              </Select>

              <DatePicker
                aria-label="From date"
                value={filters.from}
                onChange={(val) =>
                  void refreshSales({ ...filters, period: 'custom', from: val, page: 1 })
                }
              />

              <DatePicker
                aria-label="To date"
                value={filters.to}
                onChange={(val) =>
                  void refreshSales({ ...filters, period: 'custom', to: val, page: 1 })
                }
              />

              <Select
                aria-label="Filter by verification status"
                value={filters.verificationStatus}
                onChange={(e) =>
                  void refreshSales({
                    ...filters,
                    verificationStatus: e.target.value as SalesVerificationFilter,
                    page: 1,
                  })
                }
              >
                <option value="all">All verification states</option>
                <option value="verified">Verified only</option>
                <option value="unverified">Pending verification</option>
              </Select>
            </div>

            <div className="grid gap-2.5 md:grid-cols-4">
              <div className="md:col-span-2">
                <Input
                  leadingIcon={<Search className="size-4" />}
                  placeholder="Search item, description, or adjustment reason..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>

              <Select
                aria-label="Sort sales by"
                value={filters.sortBy}
                onChange={(e) =>
                  void refreshSales({
                    ...filters,
                    sortBy: e.target.value as SalesSortBy,
                    page: 1,
                  })
                }
              >
                <option value="date">Sort by Business Date</option>
                <option value="total_amount">Sort by Total Amount</option>
                <option value="cash_amount">Sort by Cash Amount</option>
                <option value="online_amount">Sort by Online Amount</option>
              </Select>

              <div className="flex gap-2">
                <Select
                  aria-label="Sort direction"
                  value={filters.sortDir}
                  onChange={(e) =>
                    void refreshSales({
                      ...filters,
                      sortDir: e.target.value as SortDirection,
                      page: 1,
                    })
                  }
                >
                  <option value="desc">Descending</option>
                  <option value="asc">Ascending</option>
                </Select>
                <Button type="submit" variant="secondary" loading={loading}>
                  Apply
                </Button>
              </div>
            </div>
          </form>

          {filters.view === 'date_wise' ? (
            <DataTable
              data={data.dateWiseSales}
              columns={dateWiseColumns}
              getRowId={(r) => r.id}
              showSearch={false}
              loading={loading}
              pagination={data.pagination}
              onPageChange={(nextPage) => void refreshSales({ ...filters, page: nextPage })}
              onRowClick={(row) => setInspectSale(row)}
              onExportCsv={() => void handleExport('csv')}
              onExportXlsx={() => void handleExport('xlsx')}
              toolbarLeft={
                <span className="text-caption text-ink-secondary">
                  {exporting
                    ? `Exporting ${exporting.toUpperCase()}...`
                    : 'Click any day to inspect line items'}
                </span>
              }
              emptyTitle="No sales recorded"
              emptyDescription={`No daily sales found from ${filters.from} to ${filters.to}.`}
            />
          ) : (
            <DataTable
              data={data.itemWiseSales}
              columns={itemWiseColumns}
              getRowId={(r) => r.item_id}
              showSearch={false}
              loading={loading}
              pagination={data.pagination}
              onPageChange={(nextPage) => void refreshSales({ ...filters, page: nextPage })}
              onExportCsv={() => void handleExport('csv')}
              onExportXlsx={() => void handleExport('xlsx')}
              emptyTitle="No sold items"
              emptyDescription="No sold items match your current filters."
            />
          )}
        </CardContent>
      </Card>

      {/* Sale Line Items Drawer */}
      <Drawer
        open={Boolean(inspectSale)}
        onOpenChange={(open) => !open && setInspectSale(null)}
        title={
          inspectSale
            ? `Daily Sale · ${formatDisplayDate(inspectSale.business_date) || inspectSale.business_date}`
            : 'Daily Sale'
        }
        description={inspectSale?.description || 'Itemized breakdown and closing payment split'}
        widthClass="max-w-2xl"
        footer={
          inspectSale ? (
            <div className="flex items-center justify-between gap-2">
              <Button variant="secondary" onClick={() => setInspectSale(null)}>
                Close
              </Button>
              {!inspectSale.verified_by ? (
                <Button
                  onClick={() => {
                    const target = inspectSale;
                    setInspectSale(null);
                    openVerify(target, 'verify');
                  }}
                >
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  <span>Verify & Lock Canteen</span>
                </Button>
              ) : inspectSale.business_date === data.clock.businessDate ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    const target = inspectSale;
                    setInspectSale(null);
                    openVerify(target, 'update');
                  }}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  <span>Edit Adjustment</span>
                </Button>
              ) : null}
            </div>
          ) : null
        }
      >
        {inspectSale ? (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-ds-md border border-hairline bg-surface p-3.5 sm:grid-cols-4">
              <div>
                <p className="text-caption text-ink-muted">Subtotal</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {formatInrMoney(inspectSale.items_subtotal)}
                </p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">Prev Adj</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {formatInrMoney(inspectSale.previous_day_adjustment)}
                </p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">Total</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {formatInrMoney(inspectSale.total_amount)}
                </p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">Status</p>
                <div className="mt-0.5">
                  <StatusBadge status={inspectSale.verified_by ? 'verified' : 'pending'} />
                </div>
              </div>
            </div>

            <div className="grid gap-2 rounded-ds-md border border-hairline bg-surface p-3 text-small sm:grid-cols-2">
              <div>
                <p className="text-caption text-ink-muted">Entered By</p>
                <p className="font-medium text-ink-primary">{inspectSale.created_by_label}</p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">Verified By</p>
                <p className="font-medium text-ink-primary">
                  {inspectSale.verified_by_label
                    ? `${inspectSale.verified_by_label}${inspectSale.verified_at ? ` · ${formatTimestamp(inspectSale.verified_at)}` : ''}`
                    : 'Pending verification'}
                </p>
              </div>
            </div>

            <div className="grid gap-2 rounded-ds-md border border-hairline p-3 text-small sm:grid-cols-3">
              <div>
                <span className="text-ink-muted">Cash: </span>
                <span className="font-medium tabular-nums">
                  {formatInrMoney(inspectSale.cash_amount)}
                </span>
              </div>
              <div>
                <span className="text-ink-muted">Online: </span>
                <span className="font-medium tabular-nums">
                  {formatInrMoney(inspectSale.online_amount)}
                </span>
              </div>
              <div>
                <span className="text-ink-muted">Other: </span>
                <span className="font-medium tabular-nums">
                  {formatInrMoney(inspectSale.other_amount)}
                </span>
              </div>
            </div>

            {inspectSale.items.length === 0 ? (
              <div className="flex items-center gap-2 rounded-ds-md border border-hairline py-6 justify-center text-small text-ink-muted">
                <ReceiptIndianRupee className="size-4" />
                <span>No line items recorded in this sale.</span>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-ds-md border border-hairline">
                <table className="w-full text-left text-small">
                  <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2 font-medium">Item</th>
                      <th className="px-3 py-2 font-medium">Category</th>
                      <th className="px-3 py-2 text-right font-medium">Qty</th>
                      <th className="px-3 py-2 text-right font-medium">Unit Price</th>
                      <th className="px-3 py-2 text-right font-medium">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {inspectSale.items.map((line) => (
                      <tr key={line.id}>
                        <td className="px-3 py-2 font-medium text-ink-primary">
                          {line.item_name}
                          {line.item_name_hindi ? (
                            <span className="ml-1.5 text-ink-muted">({line.item_name_hindi})</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-ink-secondary">
                          {line.category_name} ({line.stock_mode})
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {line.quantity} {line.unit_abbreviation}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatInrMoney(line.unit_price)}
                        </td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums text-ink-primary">
                          {formatInrMoney(line.total_price)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </Drawer>

      {/* Verify / Update Verification Drawer */}
      <Drawer
        open={Boolean(verifyDrawer)}
        onOpenChange={(open) => !open && setVerifyDrawer(null)}
        title={
          verifyDrawer?.mode === 'verify'
            ? `Verify Daily Sale · ${verifyDrawer.sale.business_date}`
            : `Update Verification · ${verifyDrawer?.sale.business_date}`
        }
        description={
          verifyDrawer?.mode === 'verify'
            ? 'Verifying records next-day carry-forward adjustment and automatically locks the canteen.'
            : 'Update next-day adjustment for today’s verified sale.'
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setVerifyDrawer(null)}>
              Cancel
            </Button>
            <Button type="submit" form="verify-sale-form" loading={verifying}>
              {verifyDrawer?.mode === 'verify' ? 'Verify & Lock Canteen' : 'Update Verification'}
            </Button>
          </div>
        }
      >
        <form id="verify-sale-form" onSubmit={handleSubmitVerification} className="space-y-4">
          <FormField
            label="Next-Day Adjustment (₹)"
            htmlFor="verify_next_adj"
            hint="Positive or negative amount carried into tomorrow’s daily sale."
            required
          >
            <Input
              id="verify_next_adj"
              type="number"
              step="0.01"
              className="tabular-nums"
              value={adjInput}
              onChange={(e) => setAdjInput(e.target.value)}
              required
            />
          </FormField>

          <FormField label="Adjustment Reason" htmlFor="verify_next_reason">
            <Input
              id="verify_next_reason"
              placeholder="e.g. Rounding carry-forward or cash short"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
            />
          </FormField>
        </form>
      </Drawer>
    </div>
  );
}
