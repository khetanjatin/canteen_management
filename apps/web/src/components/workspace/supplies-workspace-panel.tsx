'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CheckCircle2,
  Eye,
  IndianRupee,
  Search,
  Truck,
} from 'lucide-react';
import { formatDisplayDate, formatInrMoney } from '@gla-canteen/shared/design/tokens';
import { DataTable } from '@/components/patterns/data-table';
import { Badge } from '@/components/ui/badge';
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
import { useToast } from '@/components/ui/toast';
import { CanteenWorkspaceHeader } from '@/components/workspace/canteen-workspace-header';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type { DateRangePeriod } from '@/lib/workspace/server-time';
import type {
  SortDirection,
  SuppliesDirection,
  SuppliesSortBy,
  SuppliesWorkspaceFilters,
  SuppliesWorkspaceResponse,
  SupplyLineDetail,
  SupplySummaryRow,
} from '@/lib/workspace/supplies';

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

function buildSuppliesUrl(
  canteenId: string,
  filters: SuppliesWorkspaceFilters,
  mode: 'per_canteen' | 'flat' | 'api',
): string {
  const params = new URLSearchParams();
  if (mode !== 'per_canteen') params.set('canteenId', canteenId);
  params.set('period', filters.period);
  params.set('from', filters.from);
  params.set('to', filters.to);
  params.set('direction', filters.direction);
  if (filters.itemId !== 'all') params.set('itemId', filters.itemId);
  if (filters.q) params.set('q', filters.q);
  params.set('sortBy', filters.sortBy);
  params.set('sortDir', filters.sortDir);
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 10) params.set('pageSize', String(filters.pageSize));
  if (filters.drillItemId) params.set('drillItemId', filters.drillItemId);
  if (filters.drillMonth) params.set('drillMonth', filters.drillMonth);

  const prefix =
    mode === 'api'
      ? '/api/supplies'
      : mode === 'per_canteen'
        ? `/canteens/${canteenId}/supplies`
        : '/supplies';
  return `${prefix}?${params.toString()}`;
}

export function SuppliesWorkspacePanel({
  initialData,
  routeMode,
}: {
  initialData: SuppliesWorkspaceResponse;
  routeMode: 'per_canteen' | 'flat';
}) {
  const router = useRouter();
  const toast = useToast();

  const [data, setData] = useState<SuppliesWorkspaceResponse>(initialData);
  const [filters, setFilters] = useState<SuppliesWorkspaceFilters>(initialData.filters);
  const [searchInput, setSearchInput] = useState(initialData.filters.q);
  const [inspectSupply, setInspectSupply] = useState<SupplySummaryRow | null>(null);
  const [loading, setLoading] = useState(false);

  async function refreshSupplies(nextFilters: SuppliesWorkspaceFilters) {
    setFilters(nextFilters);
    router.replace(buildSuppliesUrl(data.canteen.id, nextFilters, routeMode), { scroll: false });
    setLoading(true);
    try {
      const response = await apiFetch(buildSuppliesUrl(data.canteen.id, nextFilters, 'api'));
      const payload = (await response.json().catch(() => ({}))) as SuppliesWorkspaceResponse & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed loading supplies', payload.error);
        return;
      }
      setData(payload);
      setFilters(payload.filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to refresh supplies ledger.');
      }
    } finally {
      setLoading(false);
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void refreshSupplies({ ...filters, q: searchInput.trim(), page: 1 });
  }

  const columns = useMemo<ColumnDef<SupplySummaryRow, unknown>[]>(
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
        id: 'route',
        header: 'Transfer Route',
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={row.original.direction_label === 'Inbound' ? 'accent' : 'outline'}>
              {row.original.direction_label}
            </Badge>
            <span className="text-small text-ink-primary">
              {row.original.from_canteen_name} &rarr; {row.original.to_canteen_name}
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'item_count',
        header: 'Lines',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span>
            {row.original.item_count}
            {row.original.correction_count > 0 ? (
              <span className="ml-1 text-caption text-ink-muted">
                ({row.original.correction_count} corr)
              </span>
            ) : null}
          </span>
        ),
      },
      {
        accessorKey: 'net_quantity',
        header: 'Net Qty',
        meta: { align: 'right', numeric: true },
      },
      {
        accessorKey: 'total_amount',
        header: 'Total Value',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => (
          <span className="font-medium text-ink-primary">
            {formatInrMoney(row.original.total_amount)}
          </span>
        ),
      },
      {
        accessorKey: 'created_by_label',
        header: 'Batch Created By',
        cell: ({ row }) => (
          <div className="space-y-0.5 text-small">
            <p className="font-medium text-ink-primary">{row.original.created_by_label}</p>
            <p className="text-caption text-ink-muted">
              {formatTimestamp(row.original.created_at)}
            </p>
          </div>
        ),
      },
      {
        id: 'actions',
        header: 'Details',
        meta: { align: 'right' },
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              setInspectSupply(row.original);
            }}
          >
            <Eye className="size-3.5" aria-hidden="true" />
            <span>Lines</span>
          </Button>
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
        activeSection="supplies"
        baseRouteMode={routeMode}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Supply Batches"
          tone="teal"
          icon={<Truck className="size-4" aria-hidden="true" />}
          value={data.summary.supplyCount}
        />
        <StatCard
          label="Net Quantity"
          tone="blue"
          icon={<Boxes className="size-4" aria-hidden="true" />}
          value={data.summary.totalNetQuantity}
        />
        <StatCard
          label="Total Supply Value"
          tone="amber"
          icon={<IndianRupee className="size-4" aria-hidden="true" />}
          value={formatInrMoney(data.summary.totalValue)}
        />
        <StatCard
          label="Corrections / Reversals"
          tone={data.summary.correctionEntries > 0 ? 'red' : 'green'}
          icon={
            data.summary.correctionEntries > 0 ? (
              <AlertTriangle className="size-4" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-4" aria-hidden="true" />
            )
          }
          value={data.summary.correctionEntries}
          deltaTone={data.summary.correctionEntries > 0 ? 'warning' : 'positive'}
          delta={data.summary.correctionEntries > 0 ? 'Append-only reversals' : 'Clean'}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Supplies Ledger</CardTitle>
          <CardDescription>
            Each supply submission appears as its own batch with the creator&apos;s name. Click any
            batch row to inspect its line items.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSearchSubmit} className="space-y-2.5">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <Select
                aria-label="Period preset"
                value={filters.period}
                onChange={(e) =>
                  void refreshSupplies({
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
                  void refreshSupplies({ ...filters, period: 'custom', from: val, page: 1 })
                }
              />

              <DatePicker
                aria-label="To date"
                value={filters.to}
                onChange={(val) =>
                  void refreshSupplies({ ...filters, period: 'custom', to: val, page: 1 })
                }
              />

              <Select
                aria-label="Supply direction"
                value={filters.direction}
                onChange={(e) =>
                  void refreshSupplies({
                    ...filters,
                    direction: e.target.value as SuppliesDirection,
                    page: 1,
                  })
                }
              >
                <option value="inbound">Inbound to {data.canteen.name}</option>
                <option value="outbound">Outbound from {data.canteen.name}</option>
                <option value="all">Both Inbound & Outbound</option>
              </Select>

              <Select
                aria-label="Filter by item"
                value={filters.itemId}
                onChange={(e) =>
                  void refreshSupplies({
                    ...filters,
                    itemId: e.target.value,
                    drillItemId: e.target.value !== 'all' ? e.target.value : filters.drillItemId,
                    page: 1,
                  })
                }
              >
                <option value="all">All items</option>
                {data.itemsCatalog.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid gap-2.5 md:grid-cols-4">
              <div className="md:col-span-2">
                <Input
                  leadingIcon={<Search className="size-4" />}
                  placeholder="Search canteen, creator, or item..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>

              <Select
                aria-label="Sort supplies by"
                value={filters.sortBy}
                onChange={(e) =>
                  void refreshSupplies({
                    ...filters,
                    sortBy: e.target.value as SuppliesSortBy,
                    page: 1,
                  })
                }
              >
                <option value="date">Sort by Business Date</option>
                <option value="total_amount">Sort by Total Value</option>
                <option value="net_quantity">Sort by Net Quantity</option>
                <option value="item_count">Sort by Line Count</option>
              </Select>

              <div className="flex gap-2">
                <Select
                  aria-label="Sort direction"
                  value={filters.sortDir}
                  onChange={(e) =>
                    void refreshSupplies({
                      ...filters,
                      sortDir: e.target.value as SortDirection,
                      page: 1,
                    })
                  }
                >
                  <option value="desc">Descending</option>
                  <option value="asc">Ascending</option>
                </Select>
                <Button type="submit" variant="primary" loading={loading}>
                  Apply
                </Button>
              </div>
            </div>
          </form>

          <DataTable
            data={data.supplies}
            columns={columns}
            getRowId={(r) => r.id}
            showSearch={false}
            loading={loading}
            pagination={data.pagination}
            onPageChange={(nextPage) => void refreshSupplies({ ...filters, page: nextPage })}
            onRowClick={(row) => setInspectSupply(row)}
            emptyTitle="No supply records"
            emptyDescription={`No supply transfers found between ${filters.from} and ${filters.to}.`}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle>Item Drill-Down by Month</CardTitle>
              <CardDescription>
                Inspect monthly supplied quantities, negative corrections, and daily transfers for a
                single item at {data.canteen.name}.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="w-56">
                <Select
                  aria-label="Drill-down item"
                  value={data.drillDown.item?.id ?? ''}
                  onChange={(e) =>
                    void refreshSupplies({ ...filters, drillItemId: e.target.value })
                  }
                >
                  {data.itemsCatalog.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              </div>

              <Input
                type="month"
                aria-label="Drill-down month"
                className="w-40 tabular-nums"
                value={data.drillDown.month}
                onChange={(e) => void refreshSupplies({ ...filters, drillMonth: e.target.value })}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-caption mb-2 font-semibold uppercase tracking-wider text-ink-secondary">
              Monthly Totals
            </h3>
            {data.drillDown.monthly.length === 0 ? (
              <p className="rounded-ds-md border border-hairline py-6 text-center text-small text-ink-muted">
                No supply history for the selected item and direction.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-ds-md border border-hairline">
                <table className="w-full text-left text-small">
                  <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2 font-medium">Month</th>
                      <th className="px-3 py-2 text-right font-medium">Supplied</th>
                      <th className="px-3 py-2 text-right font-medium">Corrections</th>
                      <th className="px-3 py-2 text-right font-medium">Net Qty</th>
                      <th className="px-3 py-2 text-right font-medium">Total Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {data.drillDown.monthly.map((m) => (
                      <tr
                        key={m.month}
                        className={`cursor-pointer transition-colors duration-fast hover:bg-subtle ${
                          m.month === data.drillDown.month ? 'bg-brand-soft/40 font-medium' : ''
                        }`}
                        onClick={() => void refreshSupplies({ ...filters, drillMonth: m.month })}
                      >
                        <td className="px-3 py-2 tabular-nums">{m.month}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.supplied_qty}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.correction_qty}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.net_qty}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatInrMoney(m.total_value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <h3 className="text-caption mb-2 font-semibold uppercase tracking-wider text-ink-secondary">
              Entries in {data.drillDown.month}
            </h3>
            {data.drillDown.monthLines.length === 0 ? (
              <p className="rounded-ds-md border border-hairline py-6 text-center text-small text-ink-muted">
                No supply entries for {data.drillDown.month}.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-ds-md border border-hairline">
                <table className="w-full text-left text-small">
                  <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium">Route</th>
                      <th className="px-3 py-2 text-right font-medium">Qty</th>
                      <th className="px-3 py-2 text-right font-medium">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {data.drillDown.monthLines.map((line) => (
                      <tr key={line.id}>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                          {formatDisplayDate(line.business_date) || line.business_date}
                        </td>
                        <td className="px-3 py-2 text-ink-secondary">
                          {line.from_canteen_name} &rarr; {line.to_canteen_name}
                        </td>
                        <td
                          className={`px-3 py-2 text-right tabular-nums ${line.is_reversal ? 'text-status-danger-text' : ''}`}
                        >
                          {line.quantity}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatInrMoney(line.line_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Supply Line Items Drawer */}
      <Drawer
        open={Boolean(inspectSupply)}
        onOpenChange={(open) => !open && setInspectSupply(null)}
        title={
          inspectSupply
            ? `Supply · ${formatDisplayDate(inspectSupply.business_date) || inspectSupply.business_date}`
            : 'Supply Lines'
        }
        description={
          inspectSupply
            ? `${inspectSupply.from_canteen_name} → ${inspectSupply.to_canteen_name} · Created by ${inspectSupply.created_by_label}`
            : undefined
        }
        widthClass="max-w-2xl"
      >
        {inspectSupply ? (
          <div className="space-y-4">
            <div className="bg-surface grid grid-cols-2 gap-3 rounded-ds-md border border-hairline p-3.5 text-small sm:grid-cols-4">
              <div>
                <p className="text-caption text-ink-muted">Line Items</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {inspectSupply.item_count}
                </p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">Net Quantity</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {inspectSupply.net_quantity}
                </p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">Total Value</p>
                <p className="text-body-strong tabular-nums text-ink-primary">
                  {formatInrMoney(inspectSupply.total_amount)}
                </p>
              </div>
              <div>
                <p className="text-caption text-ink-muted">Batch Created By</p>
                <p className="font-medium text-ink-primary">{inspectSupply.created_by_label}</p>
                <p className="text-caption text-ink-muted">
                  {formatTimestamp(inspectSupply.created_at)}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-ds-md border border-hairline">
              <table className="w-full text-left text-small">
                <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2 font-medium">Item</th>
                    <th className="px-3 py-2 text-right font-medium">Qty</th>
                    <th className="px-3 py-2 text-right font-medium">Price</th>
                    <th className="px-3 py-2 text-right font-medium">Total</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 text-right font-medium">Monthly</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {inspectSupply.lines.map((line: SupplyLineDetail) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2 font-medium text-ink-primary">
                        {line.item_name}
                        {line.item_name_hindi ? (
                          <span className="ml-1.5 text-ink-muted">({line.item_name_hindi})</span>
                        ) : null}
                      </td>
                      <td
                        className={`px-3 py-2 text-right tabular-nums ${line.quantity < 0 ? 'text-status-danger-text' : ''}`}
                      >
                        {line.quantity} {line.unit_abbreviation}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatInrMoney(line.unit_price)}
                      </td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">
                        {formatInrMoney(line.line_total)}
                      </td>
                      <td className="px-3 py-2">
                        {line.reversed_item_id ? (
                          <Badge variant="outline">Reversal</Badge>
                        ) : line.quantity < 0 ? (
                          <Badge variant="danger">Correction (-)</Badge>
                        ) : (
                          <Badge variant="secondary">Supply</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            const month = inspectSupply.business_date.slice(0, 7);
                            setInspectSupply(null);
                            void refreshSupplies({
                              ...filters,
                              drillItemId: line.item_id,
                              drillMonth: month,
                            });
                          }}
                        >
                          <BarChart3 className="size-3.5" aria-hidden="true" />
                          <span>Drill</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
