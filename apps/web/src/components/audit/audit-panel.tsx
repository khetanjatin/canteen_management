'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, RotateCcw } from 'lucide-react';
import { DataTable } from '@/components/patterns/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox, CopyableId, RelativeTimestamp } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/date-picker';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { PageHeader } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import { formatAuditValue, type DiffChangeType } from '@/lib/audit/diff';
import type { AuditFiltersState, AuditLogRowView, AuditModulePayload } from '@/lib/audit/server';

function buildAuditUrl(filters: AuditFiltersState, isApi = false): string {
  const params = new URLSearchParams();
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 20) params.set('pageSize', String(filters.pageSize));
  if (filters.tableName !== 'all') params.set('tableName', filters.tableName);
  if (filters.actorId !== 'all') params.set('actorId', filters.actorId);
  if (filters.action !== 'all') params.set('action', filters.action);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.q) params.set('q', filters.q);
  const qs = params.toString();
  const base = isApi ? '/api/audit' : '/audit';
  return qs ? `${base}?${qs}` : base;
}

const CHANGE_BADGES: Record<DiffChangeType, { label: string; rowClass: string }> = {
  added: { label: 'ADDED', rowClass: 'bg-status-success-soft/60' },
  removed: { label: 'REMOVED', rowClass: 'bg-status-danger-soft/60' },
  changed: { label: 'CHANGED', rowClass: 'bg-status-warning-soft/60' },
  unchanged: { label: 'UNCHANGED', rowClass: 'bg-canvas text-ink-muted' },
};

export function AuditPanel({ initialData }: { initialData: AuditModulePayload }) {
  const router = useRouter();
  const toast = useToast();

  const [data, setData] = useState<AuditModulePayload>(initialData);
  const [filters, setFilters] = useState<AuditFiltersState>(initialData.filters);
  const [searchInput, setSearchInput] = useState(initialData.filters.q);
  const [loading, setLoading] = useState(false);

  const [selectedRow, setSelectedRow] = useState<AuditLogRowView | null>(null);
  const [showChangedOnly, setShowChangedOnly] = useState(true);

  async function applyFilters(next: AuditFiltersState) {
    setFilters(next);
    router.replace(buildAuditUrl(next, false), { scroll: false });
    setLoading(true);
    try {
      const response = await apiFetch(buildAuditUrl(next, true));
      const payload = (await response.json().catch(() => ({}))) as AuditModulePayload & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed loading audit log', payload.error);
        return;
      }
      setData(payload);
      setFilters(payload.filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not load audit log.');
      }
    } finally {
      setLoading(false);
    }
  }

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    void applyFilters({ ...filters, page: 1, q: searchInput.trim() });
  }

  const diffRows = selectedRow
    ? showChangedOnly
      ? selectedRow.diff_fields.filter((d) => d.changeType !== 'unchanged')
      : selectedRow.diff_fields
    : [];

  const columns: ColumnDef<AuditLogRowView, unknown>[] = [
    {
      accessorKey: 'at',
      header: 'Timestamp',
      cell: ({ row }) => <RelativeTimestamp iso={row.original.at} />,
    },
    {
      accessorKey: 'table_name',
      header: 'Table & Row',
      cell: ({ row }) => (
        <div className="space-y-0.5">
          <div className="font-mono text-small font-semibold text-ink-primary">
            {row.original.table_name}
          </div>
          {row.original.row_id ? <CopyableId value={row.original.row_id} /> : null}
        </div>
      ),
    },
    {
      accessorKey: 'action',
      header: 'Action',
      cell: ({ row }) => (
        <Badge
          variant={
            row.original.action === 'DELETE' || row.original.action === 'LOCK'
              ? 'danger'
              : row.original.action === 'INSERT'
                ? 'accent'
                : 'secondary'
          }
        >
          {row.original.action}
        </Badge>
      ),
    },
    {
      accessorKey: 'actor_label',
      header: 'Actor',
      cell: ({ row }) => (
        <span className="text-small text-ink-primary">{row.original.actor_label}</span>
      ),
    },
    {
      id: 'diff_summary',
      header: 'Diff Summary',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.diff_summary.length === 0 ? (
          <span className="text-caption text-ink-muted">No field changes</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {row.original.diff_summary.map((s) => (
              <code
                key={s}
                className="bg-subtle text-ink-primary max-w-xs truncate rounded px-1.5 py-0.5 font-mono text-caption"
              >
                {s}
              </code>
            ))}
          </div>
        ),
    },
    {
      id: 'inspect',
      header: 'Inspect',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            setShowChangedOnly(true);
            setSelectedRow(row.original);
          }}
        >
          <Eye className="size-3.5" aria-hidden="true" />
          <span>Diff</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        description="Read-only tamper-evident audit stream across operations, security, payroll, and settings."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchInput('');
              void applyFilters({
                page: 1,
                pageSize: 20,
                tableName: 'all',
                actorId: 'all',
                action: 'all',
                from: '',
                to: '',
                q: '',
              });
            }}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>Reset Filters</span>
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-5">
          <form onSubmit={handleSearchSubmit} className="grid gap-3 md:grid-cols-6">
            <div>
              <label
                htmlFor="audit-table"
                className="mb-1 block text-caption font-medium text-ink-secondary"
              >
                Table
              </label>
              <Select
                id="audit-table"
                value={filters.tableName}
                onChange={(e) =>
                  void applyFilters({ ...filters, page: 1, tableName: e.target.value })
                }
              >
                <option value="all">All Tables</option>
                {data.tables.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label
                htmlFor="audit-actor"
                className="mb-1 block text-caption font-medium text-ink-secondary"
              >
                Actor
              </label>
              <Select
                id="audit-actor"
                value={filters.actorId}
                onChange={(e) =>
                  void applyFilters({ ...filters, page: 1, actorId: e.target.value })
                }
              >
                <option value="all">All Actors</option>
                <option value="system">System / Service</option>
                {data.actors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} (@{a.username})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label
                htmlFor="audit-action"
                className="mb-1 block text-caption font-medium text-ink-secondary"
              >
                Action
              </label>
              <Select
                id="audit-action"
                value={filters.action}
                onChange={(e) => void applyFilters({ ...filters, page: 1, action: e.target.value })}
              >
                <option value="all">All Actions</option>
                {data.actions.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label
                htmlFor="audit-from"
                className="mb-1 block text-caption font-medium text-ink-secondary"
              >
                From Date
              </label>
              <DatePicker
                id="audit-from"
                value={filters.from}
                onChange={(v) => void applyFilters({ ...filters, page: 1, from: v })}
              />
            </div>
            <div>
              <label
                htmlFor="audit-to"
                className="mb-1 block text-caption font-medium text-ink-secondary"
              >
                To Date
              </label>
              <DatePicker
                id="audit-to"
                value={filters.to}
                onChange={(v) => void applyFilters({ ...filters, page: 1, to: v })}
              />
            </div>
            <div className="flex items-end">
              <Button
                type="submit"
                variant="secondary"
                size="md"
                className="w-full"
                loading={loading}
              >
                Apply
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <DataTable
        data={data.rows}
        columns={columns}
        getRowId={(r) => String(r.id)}
        loading={loading}
        emptyTitle="No audit entries"
        emptyDescription="No audit entries match the current filters."
        searchPlaceholder="Search Row UUID / key…"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        onRowClick={(row) => {
          setShowChangedOnly(true);
          setSelectedRow(row);
        }}
        pagination={data.pagination}
        onPageChange={(page) => void applyFilters({ ...filters, page })}
      />

      {/* Diff Inspector Drawer */}
      <Drawer
        open={Boolean(selectedRow)}
        onOpenChange={(open) => !open && setSelectedRow(null)}
        title={`Audit Diff — ${selectedRow?.table_name ?? ''}`}
        description={selectedRow ? `${selectedRow.action} • ${selectedRow.actor_label}` : undefined}
        widthClass="max-w-2xl"
      >
        {selectedRow ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-ds border border-hairline bg-surface p-3">
              <div className="flex items-center gap-2">
                <span className="text-caption text-ink-muted">Row ID</span>
                {selectedRow.row_id ? <CopyableId value={selectedRow.row_id} short={false} /> : '—'}
              </div>
              <RelativeTimestamp iso={selectedRow.at} />
            </div>

            <div className="flex items-center justify-between">
              <Checkbox
                checked={showChangedOnly}
                onCheckedChange={setShowChangedOnly}
                label="Show changed / added / removed fields only"
              />
              <span className="text-caption tabular-nums text-ink-muted">
                {diffRows.length} field(s)
              </span>
            </div>

            {diffRows.length === 0 ? (
              <p className="rounded-ds border border-hairline py-6 text-center text-small text-ink-muted">
                No differing fields. Uncheck filter to inspect full record snapshot.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-ds-md border border-hairline">
                <table className="w-full text-left text-small">
                  <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2 font-medium">Field</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Old Value</th>
                      <th className="px-3 py-2 font-medium">New Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {diffRows.map((f) => {
                      const meta = CHANGE_BADGES[f.changeType];
                      return (
                        <tr key={f.key} className={meta.rowClass}>
                          <td className="px-3 py-2 font-mono font-semibold text-ink-primary">
                            {f.key}
                          </td>
                          <td className="px-3 py-2 font-mono text-caption font-semibold">
                            {meta.label}
                          </td>
                          <td className="max-w-52 px-3 py-2 font-mono break-all whitespace-pre-wrap text-status-danger-text">
                            {formatAuditValue(f.oldValue)}
                          </td>
                          <td className="max-w-52 px-3 py-2 font-mono break-all whitespace-pre-wrap text-status-success-text">
                            {formatAuditValue(f.newValue)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
