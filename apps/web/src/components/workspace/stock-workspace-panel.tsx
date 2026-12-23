'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, Info, Search, SlidersHorizontal } from 'lucide-react';
import { AdjustStockRpcSchema } from '@gla-canteen/shared';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { useAuth } from '@/components/auth/auth-provider';
import { DataTable } from '@/components/patterns/data-table';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, StatCard } from '@/components/ui/card';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField } from '@/components/ui/states';
import { UnderlineTabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { CanteenWorkspaceHeader } from '@/components/workspace/canteen-workspace-header';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type {
  StockCurrentRow,
  StockHistoryRow,
  StockSeverity,
  StockWorkspaceFilters,
  StockWorkspaceResponse,
} from '@/lib/workspace/stock';

function buildStockUrl(
  canteenId: string,
  filters: StockWorkspaceFilters,
  mode: 'per_canteen' | 'flat' | 'api',
): string {
  const params = new URLSearchParams();
  if (mode !== 'per_canteen') params.set('canteenId', canteenId);
  if (filters.tab !== 'current') params.set('tab', filters.tab);
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 15) params.set('pageSize', String(filters.pageSize));
  if (filters.q) params.set('q', filters.q);
  if (filters.categoryId !== 'all') params.set('categoryId', filters.categoryId);
  if (filters.severity !== 'all') params.set('severity', filters.severity);
  if (filters.historyMode !== 'day') params.set('historyMode', filters.historyMode);
  if (filters.day) params.set('day', filters.day);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);

  const prefix =
    mode === 'api'
      ? '/api/stock'
      : mode === 'per_canteen'
        ? `/canteens/${canteenId}/stock`
        : '/stock';
  const qs = params.toString();
  return qs ? `${prefix}?${qs}` : prefix;
}

function SeverityBadge({ severity }: { severity: StockSeverity }) {
  switch (severity) {
    case 'critical':
      return <StatusBadge status="critical" label="Critical" />;
    case 'low':
      return <StatusBadge status="low" label="Low" />;
    case 'meter':
      return <Badge variant="accent">Meter Count</Badge>;
    case 'ok':
    default:
      return <StatusBadge status="ok" label="Healthy" />;
  }
}

export function StockWorkspacePanel({
  initialData,
  routeMode,
}: {
  initialData: StockWorkspaceResponse;
  routeMode: 'per_canteen' | 'flat';
}) {
  const { profile } = useAuth();
  const router = useRouter();
  const toast = useToast();

  const [data, setData] = useState<StockWorkspaceResponse>(initialData);
  const [filters, setFilters] = useState<StockWorkspaceFilters>(initialData.filters);
  const [searchInput, setSearchInput] = useState(initialData.filters.q);
  const [loading, setLoading] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<StockCurrentRow | null>(null);
  const [newQtyInput, setNewQtyInput] = useState('');
  const [adjustDesc, setAdjustDesc] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);

  const canAdjustHere =
    data.canteen.track_stock && (!data.canteen.is_locked || profile.role === 'super_admin');

  async function refreshStock(nextFilters: StockWorkspaceFilters) {
    setFilters(nextFilters);
    router.replace(buildStockUrl(data.canteen.id, nextFilters, routeMode), { scroll: false });
    setLoading(true);
    try {
      const response = await apiFetch(buildStockUrl(data.canteen.id, nextFilters, 'api'));
      const payload = (await response.json().catch(() => ({}))) as StockWorkspaceResponse & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed loading stock', payload.error);
        return;
      }
      setData(payload);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to refresh stock ledger.');
      }
    } finally {
      setLoading(false);
    }
  }

  function openAdjustDrawer(row: StockCurrentRow) {
    setAdjustTarget(row);
    setNewQtyInput(String(row.quantity));
    setAdjustDesc('');
    setAdjustError(null);
  }

  async function handleConfirmAdjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adjustTarget) return;
    setAdjustError(null);

    const numericQty = Number(newQtyInput);
    const parsed = AdjustStockRpcSchema.safeParse({
      p_canteen_id: data.canteen.id,
      p_item_id: adjustTarget.item_id,
      p_new_quantity: numericQty,
      p_description: adjustDesc,
    });

    if (!parsed.success) {
      setAdjustError(parsed.error.issues[0]?.message ?? 'Invalid adjustment values.');
      return;
    }

    if (adjustTarget.stock_mode === 'standard' && numericQty < 0) {
      setAdjustError('Standard items cannot have negative stock.');
      return;
    }

    const target = adjustTarget;
    const prevSnapshot = data;

    setData((prev) => ({
      ...prev,
      currentItems: prev.currentItems.map((row) =>
        row.item_id === target.item_id ? { ...row, quantity: numericQty } : row,
      ),
    }));

    setAdjusting(true);
    setAdjustTarget(null);

    try {
      const response = await apiFetch('/api/stock/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        adjustment?: { delta: number };
        error?: string;
      };
      if (!response.ok) {
        setData(prevSnapshot);
        toast.error('Stock adjustment failed', payload.error);
        return;
      }

      const delta = Number(payload.adjustment?.delta ?? 0);
      toast.success(
        'Stock adjusted',
        `${target.item_name}: ${delta >= 0 ? `+${delta}` : delta} ${target.unit_abbreviation}`,
      );
      await refreshStock(filters);
    } catch (err) {
      setData(prevSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Stock adjustment failed', 'Network error.');
      }
    } finally {
      setAdjusting(false);
    }
  }

  const parsedNewQty = Number(newQtyInput);
  const previewDelta =
    adjustTarget && Number.isFinite(parsedNewQty) ? parsedNewQty - adjustTarget.quantity : 0;

  const currentColumns = useMemo<ColumnDef<StockCurrentRow, unknown>[]>(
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
        header: 'Category',
        cell: ({ row }) => (
          <span className="text-small text-ink-secondary">{row.original.category_name}</span>
        ),
      },
      {
        accessorKey: 'quantity',
        header: 'Quantity',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-ink-primary">
            {row.original.quantity} {row.original.unit_abbreviation}
          </span>
        ),
      },
      {
        accessorKey: 'severity',
        header: 'Status',
        cell: ({ row }) => <SeverityBadge severity={row.original.severity} />,
      },
      {
        id: 'actions',
        header: 'Adjust',
        meta: { align: 'right' },
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!canAdjustHere || adjusting}
            onClick={(e) => {
              e.stopPropagation();
              openAdjustDrawer(row.original);
            }}
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span>Adjust</span>
          </Button>
        ),
      },
    ],
    [adjusting, canAdjustHere],
  );

  const historyColumns = useMemo<ColumnDef<StockHistoryRow, unknown>[]>(
    () => [
      {
        accessorKey: 'business_date',
        header: 'Business Date',
        cell: ({ row }) => (
          <span className="tabular-nums whitespace-nowrap text-ink-primary">
            {formatDisplayDate(row.original.business_date) || row.original.business_date}
          </span>
        ),
      },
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
        accessorKey: 'opening_stock',
        header: 'Opening',
        meta: { align: 'right', numeric: true },
      },
      {
        accessorKey: 'received_stock',
        header: 'Received',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span
            className={
              row.original.received_stock > 0
                ? 'font-medium tabular-nums text-status-success-text'
                : 'tabular-nums'
            }
          >
            {row.original.received_stock > 0
              ? `+${row.original.received_stock}`
              : row.original.received_stock}
          </span>
        ),
      },
      {
        accessorKey: 'sold_stock',
        header: 'Sold',
        meta: { align: 'right', numeric: true },
      },
      {
        accessorKey: 'adjusted_stock',
        header: 'Adjusted',
        meta: { align: 'right', numeric: true },
      },
      {
        accessorKey: 'closing_stock',
        header: 'Closing',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <div className="inline-flex items-center justify-end gap-2">
            <span className="font-semibold tabular-nums text-ink-primary">
              {row.original.closing_stock} {row.original.unit_abbreviation}
            </span>
            <SeverityBadge severity={row.original.closing_severity} />
          </div>
        ),
      },
      {
        accessorKey: 'adjustment_description',
        header: 'Adjustment Note',
        cell: ({ row }) => (
          <span className="text-small text-ink-muted">
            {row.original.adjustment_description || '—'}
          </span>
        ),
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
        activeSection="stock"
        baseRouteMode={routeMode}
      />

      {!data.canteen.track_stock ? (
        <Card>
          <CardContent className="flex items-start gap-3 py-6 text-body">
            <Info className="size-5 shrink-0 text-brand-text" aria-hidden="true" />
            <div>
              <p className="font-medium text-ink-primary">
                Stock tracking is disabled for {data.canteen.name}
              </p>
              <p className="mt-1 text-small text-ink-secondary">
                Main / untracked canteens do not maintain stock balances or daily stock history
                rows. Select a sub canteen above to inspect stock or perform adjustments.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Tracked Items" value={data.summary.trackedItemsCount} />
            <StatCard
              label={`Critical (<= ${data.clock.criticalStockThreshold})`}
              value={data.summary.criticalCount}
              deltaTone={data.summary.criticalCount > 0 ? 'negative' : 'neutral'}
              delta={data.summary.criticalCount > 0 ? 'Needs restock' : 'None'}
            />
            <StatCard
              label={`Low (<= ${data.clock.lowStockThreshold})`}
              value={data.summary.lowCount}
              deltaTone={data.summary.lowCount > 0 ? 'warning' : 'neutral'}
              delta={data.summary.lowCount > 0 ? 'Monitor' : 'Healthy'}
            />
            <StatCard label="Meter Items" value={data.summary.meterCount} />
          </div>

          {data.canteen.is_locked && profile.role !== 'super_admin' ? (
            <div className="bg-status-locked-soft text-status-locked-text flex items-center gap-2 rounded-ds-md border border-[#FDE68A] px-4 py-2.5 text-small">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span>
                This canteen is currently locked ({data.canteen.lock_reason ?? 'Locked'}). Stock
                adjustments are restricted to super admins until unlocked.
              </span>
            </div>
          ) : null}

          <Card>
            <CardContent className="space-y-4 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <UnderlineTabs
                  value={filters.tab}
                  onChange={(next) => void refreshStock({ ...filters, tab: next, page: 1 })}
                  tabs={[
                    { id: 'current', label: 'Current Stock' },
                    { id: 'history', label: 'Daily Stock History' },
                  ]}
                />
                <span className="text-caption text-ink-muted">
                  Critical &le; {data.clock.criticalStockThreshold} · Low &le;{' '}
                  {data.clock.lowStockThreshold}
                </span>
              </div>

              {filters.tab === 'current' ? (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void refreshStock({ ...filters, q: searchInput.trim(), page: 1 });
                    }}
                    className="grid gap-2.5 md:grid-cols-4"
                  >
                    <div className="md:col-span-2">
                      <Input
                        leadingIcon={<Search className="size-4" />}
                        placeholder="Search item name or Hindi name..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                      />
                    </div>

                    <Select
                      aria-label="Filter by category"
                      value={filters.categoryId}
                      onChange={(e) =>
                        void refreshStock({ ...filters, categoryId: e.target.value, page: 1 })
                      }
                    >
                      <option value="all">All categories</option>
                      {data.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.stock_mode})
                        </option>
                      ))}
                    </Select>

                    <div className="flex gap-2">
                      <Select
                        aria-label="Filter by stock threshold status"
                        value={filters.severity}
                        onChange={(e) =>
                          void refreshStock({
                            ...filters,
                            severity: e.target.value as StockWorkspaceFilters['severity'],
                            page: 1,
                          })
                        }
                      >
                        <option value="all">All levels</option>
                        <option value="critical">Critical</option>
                        <option value="low">Low</option>
                        <option value="ok">Healthy</option>
                      </Select>
                      <Button type="submit" variant="secondary" loading={loading}>
                        Apply
                      </Button>
                    </div>
                  </form>

                  <DataTable
                    data={data.currentItems}
                    columns={currentColumns}
                    getRowId={(r) => r.item_id}
                    showSearch={false}
                    loading={loading}
                    pagination={data.currentPagination}
                    onPageChange={(nextPage) => void refreshStock({ ...filters, page: nextPage })}
                    onRowClick={(row) => {
                      if (canAdjustHere) openAdjustDrawer(row);
                    }}
                    emptyTitle="No matching stock items"
                    emptyDescription="Adjust your search query or threshold filters."
                  />
                </>
              ) : (
                <>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void refreshStock({ ...filters, q: searchInput.trim(), page: 1 });
                    }}
                    className="grid gap-2.5 md:grid-cols-6"
                  >
                    <Select
                      aria-label="History filter mode"
                      value={filters.historyMode}
                      onChange={(e) =>
                        void refreshStock({
                          ...filters,
                          historyMode: e.target.value === 'range' ? 'range' : 'day',
                          page: 1,
                        })
                      }
                    >
                      <option value="day">Single Day</option>
                      <option value="range">Date Range</option>
                    </Select>

                    {filters.historyMode === 'day' ? (
                      <DatePicker
                        aria-label="Business date"
                        value={filters.day}
                        onChange={(val) => void refreshStock({ ...filters, day: val, page: 1 })}
                      />
                    ) : (
                      <>
                        <DatePicker
                          aria-label="From business date"
                          value={filters.from}
                          onChange={(val) => void refreshStock({ ...filters, from: val, page: 1 })}
                        />
                        <DatePicker
                          aria-label="To business date"
                          value={filters.to}
                          onChange={(val) => void refreshStock({ ...filters, to: val, page: 1 })}
                        />
                      </>
                    )}

                    <div className="md:col-span-2">
                      <Input
                        leadingIcon={<Search className="size-4" />}
                        placeholder="Filter item name..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                      />
                    </div>

                    <Button type="submit" variant="secondary" loading={loading}>
                      Apply
                    </Button>
                  </form>

                  <DataTable
                    data={data.historyRows}
                    columns={historyColumns}
                    getRowId={(r) => `${r.business_date}:${r.item_id}`}
                    showSearch={false}
                    loading={loading}
                    pagination={data.historyPagination}
                    onPageChange={(nextPage) => void refreshStock({ ...filters, page: nextPage })}
                    emptyTitle="No stock history rows"
                    emptyDescription="No movements were recorded for the selected date range."
                  />
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Manual Adjust Stock Drawer */}
      <Drawer
        open={Boolean(adjustTarget)}
        onOpenChange={(open) => !open && setAdjustTarget(null)}
        title={adjustTarget ? `Adjust Stock · ${adjustTarget.item_name}` : 'Adjust Stock'}
        description={`Posts an atomic adjustment movement for business date ${data.clock.businessDate}.`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAdjustTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="adjust-stock-form" loading={adjusting}>
              Confirm Adjustment
            </Button>
          </div>
        }
      >
        {adjustTarget ? (
          <form id="adjust-stock-form" onSubmit={handleConfirmAdjust} className="space-y-4">
            <div className="bg-surface grid grid-cols-2 gap-3 rounded-ds-md border border-hairline p-3.5 text-small">
              <div>
                <p className="text-caption text-ink-muted">Current Quantity</p>
                <p className="mt-0.5 text-body-strong tabular-nums text-ink-primary">
                  {adjustTarget.quantity} {adjustTarget.unit_abbreviation}
                </p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">Computed Delta</p>
                <p className="mt-0.5 text-body-strong tabular-nums text-ink-primary">
                  {previewDelta >= 0 ? `+${previewDelta}` : previewDelta}{' '}
                  {adjustTarget.unit_abbreviation}
                </p>
              </div>
            </div>

            <FormField
              label={`New Quantity (${adjustTarget.unit_abbreviation})`}
              htmlFor="adjust_new_qty"
              required
            >
              <Input
                id="adjust_new_qty"
                type="number"
                step="0.001"
                min={adjustTarget.stock_mode === 'standard' ? 0 : undefined}
                className="tabular-nums"
                value={newQtyInput}
                onChange={(e) => setNewQtyInput(e.target.value)}
                required
              />
            </FormField>

            <FormField label="Reason / Description" htmlFor="adjust_desc" required>
              <Input
                id="adjust_desc"
                placeholder="e.g. Physical recount variance or spoilage write-off"
                value={adjustDesc}
                onChange={(e) => setAdjustDesc(e.target.value)}
                required
              />
            </FormField>

            {adjustError ? (
              <p className="text-small text-status-danger-text">{adjustError}</p>
            ) : null}
          </form>
        ) : null}
      </Drawer>
    </div>
  );
}
