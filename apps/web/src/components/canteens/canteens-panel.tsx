'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { History, Lock, Pencil, Plus, Unlock } from 'lucide-react';
import { UpsertCanteenSchema, type Canteen, type CanteenType } from '@gla-canteen/shared';
import { useAuth } from '@/components/auth/auth-provider';
import { DataTable } from '@/components/patterns/data-table';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyableId, RelativeTimestamp, Switch } from '@/components/ui/controls';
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
import { FormField, PageHeader } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type {
  CanteenLockHistoryEntry,
  CanteensFilterState,
  CanteensListResponse,
} from '@/lib/master-data/canteens';

interface CanteenFormState {
  id?: string;
  name: string;
  type: CanteenType;
  location: string;
  contact_number: string;
  track_stock: boolean;
  is_active: boolean;
}

const EMPTY_FORM: CanteenFormState = {
  name: '',
  type: 'sub',
  location: '',
  contact_number: '',
  track_stock: true,
  is_active: true,
};

function buildCanteensUrl(filters: CanteensFilterState, baseOnly = false): string {
  const params = new URLSearchParams();
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 10) params.set('pageSize', String(filters.pageSize));
  if (filters.q) params.set('q', filters.q);
  if (filters.type !== 'all') params.set('type', filters.type);
  if (filters.lockStatus !== 'all') params.set('lockStatus', filters.lockStatus);
  if (filters.trackStock !== 'all') params.set('trackStock', filters.trackStock);
  const qs = params.toString();
  const prefix = baseOnly ? '/canteens' : '/api/canteens';
  return qs ? `${prefix}?${qs}` : prefix;
}

export function CanteensPanel({ initialData }: { initialData: CanteensListResponse }) {
  const { profile } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const isSuperAdmin = profile.role === 'super_admin';

  const [listData, setListData] = useState<CanteensListResponse>(initialData);
  const [searchInput, setSearchInput] = useState(initialData.filters.q);
  const [filters, setFilters] = useState<CanteensFilterState>(initialData.filters);
  const [loadingList, setLoadingList] = useState(false);

  // Create/Edit Drawer
  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<CanteenFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Detail/History Drawer
  const [historyTarget, setHistoryTarget] = useState<Canteen | null>(null);
  const [historyRows, setHistoryRows] = useState<CanteenLockHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Lock & Unlock Dialogs
  const [lockTarget, setLockTarget] = useState<Canteen | null>(null);
  const [lockReason, setLockReason] = useState('');
  const [locking, setLocking] = useState(false);
  const [unlockTarget, setUnlockTarget] = useState<Canteen | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  async function fetchCanteens(nextFilters: CanteensFilterState) {
    setFilters(nextFilters);
    router.replace(buildCanteensUrl(nextFilters, true), { scroll: false });
    setLoadingList(true);
    try {
      const response = await apiFetch(buildCanteensUrl(nextFilters));
      const payload = (await response.json().catch(() => ({}))) as CanteensListResponse & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed to load canteens', payload.error);
        return;
      }
      setListData(payload);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not refresh canteens list.');
      }
    } finally {
      setLoadingList(false);
    }
  }

  async function handleSaveCanteen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const parsed = UpsertCanteenSchema.safeParse(formState);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid canteen input.');
      return;
    }

    const previousSnapshot = listData;
    const isEditing = Boolean(parsed.data.id);

    if (isEditing && parsed.data.id) {
      setListData((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === parsed.data.id ? { ...item, ...parsed.data } : item,
        ),
      }));
    } else {
      const optimisticRow: Canteen = {
        id: `optimistic-${Date.now()}`,
        name: parsed.data.name,
        type: parsed.data.type,
        location: parsed.data.location,
        contact_number: parsed.data.contact_number,
        track_stock: parsed.data.track_stock,
        is_active: parsed.data.is_active,
        is_locked: false,
        locked_at: null,
        locked_by: null,
        lock_reason: null,
        legacy_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      setListData((prev) => ({
        ...prev,
        items: [optimisticRow, ...prev.items].slice(0, prev.filters.pageSize),
        pagination: { ...prev.pagination, total: prev.pagination.total + 1 },
      }));
    }

    setSavingForm(true);
    setFormOpen(false);
    try {
      const endpoint = isEditing ? `/api/canteens/${parsed.data.id}` : '/api/canteens';
      const response = await apiFetch(endpoint, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        item?: Canteen;
        error?: string;
      };
      if (!response.ok || !payload.item) {
        setListData(previousSnapshot);
        toast.error('Could not save canteen', payload.error ?? 'Unexpected server error.');
        return;
      }
      toast.success(isEditing ? 'Canteen updated' : 'Canteen created', payload.item.name);
      await fetchCanteens(filters);
    } catch (err) {
      setListData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Could not save canteen', 'Network request failed.');
      }
    } finally {
      setSavingForm(false);
    }
  }

  async function handleToggleTrackStock(canteen: Canteen) {
    if (!isSuperAdmin) return;
    const nextTrackStock = !canteen.track_stock;
    const previousSnapshot = listData;

    setListData((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === canteen.id ? { ...item, track_stock: nextTrackStock } : item,
      ),
    }));

    try {
      const response = await apiFetch(`/api/canteens/${canteen.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: canteen.id,
          name: canteen.name,
          type: canteen.type,
          location: canteen.location,
          contact_number: canteen.contact_number,
          track_stock: nextTrackStock,
          is_active: canteen.is_active,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        item?: Canteen;
        error?: string;
      };
      if (!response.ok || !payload.item) {
        setListData(previousSnapshot);
        toast.error('Failed to update stock tracking', payload.error);
        return;
      }
      toast.success(
        nextTrackStock ? 'Stock tracking enabled' : 'Stock tracking disabled',
        canteen.name,
      );
    } catch (err) {
      setListData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Failed to update stock tracking', 'Network error.');
      }
    }
  }

  async function handleConfirmLock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lockTarget) return;
    const reason = lockReason.trim();
    if (!reason) {
      toast.error('Reason required', 'Enter a reason before locking this canteen.');
      return;
    }
    const target = lockTarget;
    const previousSnapshot = listData;

    setListData((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === target.id
          ? { ...item, is_locked: true, lock_reason: reason, locked_at: new Date().toISOString() }
          : item,
      ),
    }));
    setLockTarget(null);
    setLocking(true);
    try {
      const response = await apiFetch(`/api/canteens/${target.id}/lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        item?: Canteen;
        error?: string;
      };
      if (!response.ok || !payload.item) {
        setListData(previousSnapshot);
        toast.error('Failed to lock canteen', payload.error);
        return;
      }
      setListData((prev) => ({
        ...prev,
        items: prev.items.map((item) => (item.id === target.id ? payload.item! : item)),
      }));
      toast.success('Canteen locked', `${target.name} is now locked.`);
    } catch (err) {
      setListData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Failed to lock canteen', 'Network error.');
      }
    } finally {
      setLocking(false);
    }
  }

  async function handleConfirmUnlock() {
    if (!unlockTarget) return;
    const target = unlockTarget;
    const previousSnapshot = listData;

    setListData((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === target.id
          ? { ...item, is_locked: false, lock_reason: null, locked_at: null }
          : item,
      ),
    }));
    setUnlockTarget(null);
    setUnlocking(true);
    try {
      const response = await apiFetch(`/api/canteens/${target.id}/unlock`, { method: 'POST' });
      const payload = (await response.json().catch(() => ({}))) as {
        item?: Canteen;
        error?: string;
      };
      if (!response.ok || !payload.item) {
        setListData(previousSnapshot);
        toast.error('Failed to unlock canteen', payload.error);
        return;
      }
      setListData((prev) => ({
        ...prev,
        items: prev.items.map((item) => (item.id === target.id ? payload.item! : item)),
      }));
      toast.success('Canteen unlocked', `${target.name} is open for writes.`);
    } catch (err) {
      setListData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Failed to unlock canteen', 'Network error.');
      }
    } finally {
      setUnlocking(false);
    }
  }

  async function openHistoryDrawer(canteen: Canteen) {
    setHistoryTarget(canteen);
    setHistoryRows([]);
    setLoadingHistory(true);
    try {
      const response = await apiFetch(`/api/canteens/${canteen.id}/lock-history`);
      const payload = (await response.json().catch(() => ({}))) as {
        history?: CanteenLockHistoryEntry[];
        error?: string;
      };
      if (!response.ok) {
        toast.error('Could not load lock history', payload.error);
        return;
      }
      setHistoryRows(payload.history ?? []);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Could not load lock history', 'Network error.');
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  const columns: ColumnDef<Canteen, unknown>[] = [
    {
      accessorKey: 'name',
      header: 'Canteen',
      cell: ({ row }) => {
        const c = row.original;
        return (
          <div>
            <div className="flex items-center gap-2">
              <span className="font-medium text-ink-primary">{c.name}</span>
              <CopyableId value={c.id} />
              {!c.is_active ? <Badge variant="secondary">Inactive</Badge> : null}
            </div>
            <div
              className="mt-0.5 flex flex-wrap items-center gap-2.5 text-caption text-ink-secondary"
              onClick={(e) => e.stopPropagation()}
            >
              <Link
                href={`/canteens/${c.id}/stock`}
                className="hover:text-brand-text hover:underline"
              >
                Stock
              </Link>
              <Link
                href={`/canteens/${c.id}/supplies`}
                className="hover:text-brand-text hover:underline"
              >
                Supplies
              </Link>
              <Link
                href={`/canteens/${c.id}/sales`}
                className="hover:text-brand-text hover:underline"
              >
                Sales
              </Link>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'type',
      header: 'Type',
      cell: ({ row }) => (
        <Badge variant={row.original.type === 'main' ? 'accent' : 'secondary'}>
          {row.original.type.toUpperCase()}
        </Badge>
      ),
    },
    {
      accessorKey: 'location',
      header: 'Location & Contact',
      cell: ({ row }) => (
        <div>
          <div className="text-body text-ink-primary">{row.original.location}</div>
          <div className="text-caption tabular-nums text-ink-muted">
            {row.original.contact_number}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'track_stock',
      header: 'Stock Ledger',
      cell: ({ row }) => {
        const c = row.original;
        return (
          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            {isSuperAdmin ? (
              <Switch
                aria-label={`Toggle stock tracking for ${c.name}`}
                checked={c.track_stock}
                onCheckedChange={() => void handleToggleTrackStock(c)}
              />
            ) : null}
            <span className="text-small text-ink-secondary">
              {c.track_stock ? 'Tracked' : 'Untracked'}
            </span>
          </div>
        );
      },
    },
    {
      accessorKey: 'is_locked',
      header: 'Lock Status',
      cell: ({ row }) => {
        const c = row.original;
        return (
          <div className="space-y-0.5">
            <StatusBadge status={c.is_locked ? 'locked' : 'open'} />
            {c.is_locked && c.lock_reason ? (
              <div className="max-w-44 truncate text-caption text-ink-muted">{c.lock_reason}</div>
            ) : null}
          </div>
        );
      },
    },
    {
      id: 'actions',
      header: 'Actions',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const canteen = row.original;
        return (
          <div
            className="inline-flex flex-wrap justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void openHistoryDrawer(canteen)}
            >
              <History className="size-3.5" aria-hidden="true" />
              <span>History</span>
            </Button>
            {!canteen.is_locked ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={locking}
                onClick={() => {
                  setLockReason('');
                  setLockTarget(canteen);
                }}
              >
                <Lock className="size-3.5" aria-hidden="true" />
                <span>Lock</span>
              </Button>
            ) : isSuperAdmin ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={unlocking}
                onClick={() => setUnlockTarget(canteen)}
              >
                <Unlock className="size-3.5" aria-hidden="true" />
                <span>Unlock</span>
              </Button>
            ) : null}
            {isSuperAdmin ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFormState({
                    id: canteen.id,
                    name: canteen.name,
                    type: canteen.type,
                    location: canteen.location,
                    contact_number: canteen.contact_number,
                    track_stock: canteen.track_stock,
                    is_active: canteen.is_active,
                  });
                  setFormError(null);
                  setFormOpen(true);
                }}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                <span>Edit</span>
              </Button>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Canteens"
        description="Manage main/sub locations, stock tracking mode, operational locks, and audit history."
        actions={
          isSuperAdmin ? (
            <Button
              type="button"
              size="sm"
              disabled={savingForm}
              onClick={() => {
                setFormState(EMPTY_FORM);
                setFormError(null);
                setFormOpen(true);
              }}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>New Canteen</span>
            </Button>
          ) : undefined
        }
      />

      <DataTable
        data={listData.items}
        columns={columns}
        getRowId={(r) => r.id}
        loading={loadingList}
        emptyTitle="No canteens found"
        emptyDescription="Adjust filters or create a canteen."
        searchPlaceholder="Search name, location, or phone…"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        onRowClick={(c) => void openHistoryDrawer(c)}
        pagination={listData.pagination}
        onPageChange={(nextPage) => void fetchCanteens({ ...filters, page: nextPage })}
        toolbarLeft={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-32">
              <Select
                aria-label="Filter by canteen type"
                value={filters.type}
                onChange={(e) =>
                  void fetchCanteens({
                    ...filters,
                    type: e.target.value as CanteensFilterState['type'],
                    page: 1,
                  })
                }
              >
                <option value="all">All types</option>
                <option value="main">Main</option>
                <option value="sub">Sub</option>
              </Select>
            </div>
            <div className="w-36">
              <Select
                aria-label="Filter by lock status"
                value={filters.lockStatus}
                onChange={(e) =>
                  void fetchCanteens({
                    ...filters,
                    lockStatus: e.target.value as CanteensFilterState['lockStatus'],
                    page: 1,
                  })
                }
              >
                <option value="all">All locks</option>
                <option value="open">Open only</option>
                <option value="locked">Locked only</option>
              </Select>
            </div>
            <div className="w-36">
              <Select
                aria-label="Filter by stock tracking"
                value={filters.trackStock}
                onChange={(e) =>
                  void fetchCanteens({
                    ...filters,
                    trackStock: e.target.value as CanteensFilterState['trackStock'],
                    page: 1,
                  })
                }
              >
                <option value="all">All tracking</option>
                <option value="tracked">Tracked</option>
                <option value="untracked">Untracked</option>
              </Select>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void fetchCanteens({ ...filters, q: searchInput.trim(), page: 1 })}
            >
              Search
            </Button>
          </div>
        }
      />

      {/* Create / Edit Drawer */}
      <Drawer
        open={formOpen}
        onOpenChange={setFormOpen}
        title={formState.id ? 'Edit Canteen' : 'Create Canteen'}
        description="Configure canteen metadata and stock tracking behaviour."
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="canteen-drawer-form" size="sm" loading={savingForm}>
              {formState.id ? 'Save Changes' : 'Create Canteen'}
            </Button>
          </>
        }
      >
        <form id="canteen-drawer-form" onSubmit={handleSaveCanteen} className="space-y-4">
          <FormField label="Name" htmlFor="canteen_name" required>
            <Input
              id="canteen_name"
              value={formState.name}
              onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
              required
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Type" htmlFor="canteen_type">
              <Select
                id="canteen_type"
                value={formState.type}
                onChange={(e) => {
                  const nextType = e.target.value as CanteenType;
                  setFormState((prev) => ({
                    ...prev,
                    type: nextType,
                    track_stock: nextType === 'main' ? false : prev.track_stock,
                  }));
                }}
              >
                <option value="sub">Sub Canteen</option>
                <option value="main">Main Canteen</option>
              </Select>
            </FormField>

            <FormField label="Contact Number" htmlFor="canteen_contact" required>
              <Input
                id="canteen_contact"
                className="tabular-nums"
                value={formState.contact_number}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, contact_number: e.target.value }))
                }
                required
              />
            </FormField>
          </div>

          <FormField label="Location" htmlFor="canteen_location" required>
            <Input
              id="canteen_location"
              value={formState.location}
              onChange={(e) => setFormState((prev) => ({ ...prev, location: e.target.value }))}
              required
            />
          </FormField>

          <div className="flex items-center justify-between rounded-ds border border-hairline p-3">
            <div>
              <div className="text-body-strong text-ink-primary">Track Stock Ledger</div>
              <div className="text-caption text-ink-secondary">
                Sub canteens track opening, supplies, sales, and closing stock.
              </div>
            </div>
            <Switch
              checked={formState.track_stock}
              onCheckedChange={(v) => setFormState((prev) => ({ ...prev, track_stock: v }))}
            />
          </div>

          <div className="flex items-center justify-between rounded-ds border border-hairline p-3">
            <span className="text-body-strong text-ink-primary">Active</span>
            <Switch
              checked={formState.is_active}
              onCheckedChange={(v) => setFormState((prev) => ({ ...prev, is_active: v }))}
            />
          </div>

          {formError ? <p className="text-small text-status-danger-text">{formError}</p> : null}
        </form>
      </Drawer>

      {/* Lock Dialog */}
      <Dialog open={Boolean(lockTarget)} onOpenChange={(open) => !open && setLockTarget(null)}>
        <DialogContent onClose={() => setLockTarget(null)}>
          <DialogHeader>
            <DialogTitle>Lock Canteen</DialogTitle>
            <DialogDescription>
              Locking <strong>{lockTarget?.name}</strong> blocks manager writes until unlocked.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmLock}>
            <DialogBody>
              <FormField label="Lock Reason" htmlFor="lock_reason_input" required>
                <Input
                  id="lock_reason_input"
                  placeholder="e.g. End-of-day stock audit"
                  value={lockReason}
                  onChange={(e) => setLockReason(e.target.value)}
                  required
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setLockTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" size="sm" loading={locking}>
                Lock Canteen
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unlock Confirmation */}
      <ConfirmDialog
        open={Boolean(unlockTarget)}
        onOpenChange={(open) => !open && setUnlockTarget(null)}
        title="Unlock Canteen"
        description={`Reopen ${unlockTarget?.name ?? 'canteen'} for sales, supplies, and attendance writes? Current reason: ${unlockTarget?.lock_reason ?? 'Manual lock'}`}
        confirmLabel="Confirm Unlock"
        loading={unlocking}
        onConfirm={handleConfirmUnlock}
      />

      {/* Lock History Drawer */}
      <Drawer
        open={Boolean(historyTarget)}
        onOpenChange={(open) => !open && setHistoryTarget(null)}
        title={`Canteen History — ${historyTarget?.name ?? ''}`}
        description="Audit log of manual locks, super admin unlocks, and scheduled auto-unlocks."
        widthClass="max-w-xl"
      >
        {loadingHistory ? (
          <p className="text-small text-ink-muted">Loading lock history…</p>
        ) : historyRows.length === 0 ? (
          <p className="text-small text-ink-muted">No lock or unlock events recorded yet.</p>
        ) : (
          <div className="divide-y divide-hairline">
            {historyRows.map((entry) => (
              <div key={entry.id} className="space-y-1 py-3">
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge
                    status={entry.action === 'LOCK' ? 'locked' : 'open'}
                    label={entry.action}
                  />
                  <RelativeTimestamp iso={entry.at} />
                </div>
                <p className="text-small text-ink-primary">
                  {entry.actor_username
                    ? `${entry.actor_name ?? ''} (@${entry.actor_username})`
                    : 'System'}
                </p>
                {entry.reason ? (
                  <p className="text-caption text-ink-secondary">{entry.reason}</p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </div>
  );
}
