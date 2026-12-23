'use client';

import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Bell, Check, Package, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { formatInrMoney } from '@gla-canteen/shared/design/tokens';
import { DataTable } from '@/components/patterns/data-table';
import { Badge, StatusBadge, type OperationalStatus } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatCard,
} from '@/components/ui/card';
import {
  Avatar,
  Checkbox,
  CopyableId,
  Kbd,
  RelativeTimestamp,
  Skeleton,
  Switch,
} from '@/components/ui/controls';
import { DatePicker, DateRangePicker } from '@/components/ui/date-picker';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Drawer, Popover, Tooltip } from '@/components/ui/overlay';
import { Combobox, Select } from '@/components/ui/select';
import {
  Breadcrumbs,
  EmptyState,
  ErrorState,
  FormField,
  PageHeader,
  SettingRow,
  Stepper,
} from '@/components/ui/states';
import { UnderlineTabs } from '@/components/ui/tabs';
import { ToastProvider, useToast } from '@/components/ui/toast';

interface SampleRow {
  id: string;
  name: string;
  canteen: string;
  amount: number;
  status: OperationalStatus;
}

const SAMPLE_ROWS: SampleRow[] = [
  {
    id: 'SL-9012',
    name: 'Block A Canteen',
    canteen: 'Sub Canteen',
    amount: 18450,
    status: 'verified',
  },
  {
    id: 'SL-9013',
    name: 'Hostel Mess Counter',
    canteen: 'Sub Canteen',
    amount: 24200,
    status: 'pending',
  },
  {
    id: 'SL-9014',
    name: 'Academic Block Tea Kiosk',
    canteen: 'Kiosk',
    amount: 6820,
    status: 'locked',
  },
  { id: 'SL-9015', name: 'Main Central Kitchen', canteen: 'Main', amount: 42900, status: 'open' },
];

const STATUS_SAMPLES: OperationalStatus[] = [
  'open',
  'locked',
  'sub',
  'main',
  'tracked',
  'verified',
  'late',
  'absent',
  'leave',
  'pending',
  'draft',
  'finalized',
  'paid',
  'ok',
  'low',
  'critical',
];

function ShowcaseInner() {
  const toast = useToast();

  const [tab, setTab] = useState<'controls' | 'overlays' | 'table'>('controls');
  const [comboVal, setComboVal] = useState('block-a');
  const [singleDate, setSingleDate] = useState('2026-12-21');
  const [range, setRange] = useState({ from: '2026-12-15', to: '2026-12-21' });
  const [switchOn, setSwitchOn] = useState(true);
  const [checked, setChecked] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<SampleRow | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(1);

  const columns = useMemo<ColumnDef<SampleRow, unknown>[]>(
    () => [
      {
        accessorKey: 'id',
        header: 'Ref ID',
        cell: ({ row }) => <CopyableId value={row.original.id} />,
      },
      { accessorKey: 'name', header: 'Canteen' },
      { accessorKey: 'canteen', header: 'Type' },
      {
        accessorKey: 'amount',
        header: 'Daily Total',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => formatInrMoney(row.original.amount),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
    ],
    [],
  );

  return (
    <section className="space-y-6 rounded-ds-md border border-hairline bg-surface p-5">
      <Breadcrumbs
        items={[
          { label: 'Overview', href: '/' },
          { label: 'Design Preview' },
          { label: 'Component Catalog' },
        ]}
      />

      <PageHeader
        title="Component Primitives & Patterns"
        description="All calm UI components documented live with interactive state transitions."
        meta={<Badge variant="accent">Part A Catalog</Badge>}
        actions={
          <div className="flex items-center gap-2">
            <Kbd>⌘K</Kbd>
            <Button
              size="sm"
              onClick={() => toast.success('Toast triggered', 'Bottom-right Sonner toast')}
            >
              <Bell className="size-3.5" aria-hidden="true" />
              <span>Trigger Toast</span>
            </Button>
          </div>
        }
      />

      <UnderlineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'controls', label: 'Buttons, Inputs & Badges' },
          { id: 'overlays', label: 'Overlays, Steppers & States' },
          { id: 'table', label: 'TanStack DataTable', count: SAMPLE_ROWS.length },
        ]}
      />

      {tab === 'controls' ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Buttons & IconButtons</CardTitle>
              <CardDescription>
                Primary, secondary, ghost, danger, loading, and sizes.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-2.5">
              <Button variant="primary">
                <Plus className="size-4" />
                <span>Primary</span>
              </Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
              <Button size="sm">Small</Button>
              <Button loading>Saving...</Button>
              <IconButton aria-label="Filter items">
                <SlidersHorizontal className="size-4" />
              </IconButton>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>StatCard Strip & Avatars</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-5">
                <StatCard
                  label="Transfers"
                  tone="teal"
                  icon={<Package className="size-4" />}
                  value={18}
                  delta="+12%"
                  deltaTone="positive"
                />
                <StatCard
                  label="Net Qty"
                  tone="blue"
                  icon={<SlidersHorizontal className="size-4" />}
                  value={420}
                  hint="Units moved"
                />
                <StatCard
                  label="Today’s Sales"
                  tone="amber"
                  icon={<Plus className="size-4" />}
                  value={formatInrMoney(92370)}
                  sparkline={[58, 64, 61, 75, 81, 88, 92]}
                />
                <StatCard
                  label="Status"
                  tone="green"
                  icon={<Check className="size-4" />}
                  value="Clean"
                  delta="0 reversals"
                  deltaTone="positive"
                />
                <StatCard
                  label="Corrections"
                  tone="red"
                  icon={<Bell className="size-4" />}
                  value={2}
                  delta="Needs review"
                  deltaTone="negative"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Avatar name="Jatin Verma" size="sm" />
                <Avatar name="Ramesh Sharma" size="md" />
                <Avatar name="Sunita Devi" size="lg" />
                <CopyableId value="8f3a1c2e-94b0-4d32" />
                <RelativeTimestamp iso="2026-12-21T09:15:00Z" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Inputs, Select, Searchable Combobox & Date Pickers</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField label="Search Input" htmlFor="dp_search" hint="With leading icon">
                <Input
                  id="dp_search"
                  leadingIcon={<Search className="size-4" />}
                  placeholder="Search items..."
                />
              </FormField>

              <FormField label="Standard Select" htmlFor="dp_select">
                <Select id="dp_select" defaultValue="standard">
                  <option value="standard">Standard Stock</option>
                  <option value="meter">Meter Counter</option>
                </Select>
              </FormField>

              <FormField label="Searchable Combobox">
                <Combobox
                  value={comboVal}
                  onValueChange={setComboVal}
                  options={[
                    { value: 'block-a', label: 'Block A Canteen', description: 'Sub canteen' },
                    { value: 'hostel', label: 'Hostel Mess', description: 'Sub canteen' },
                    { value: 'main', label: 'Main Central Kitchen', description: 'Main hub' },
                  ]}
                />
              </FormField>

              <FormField label="DatePicker" htmlFor="dp_date">
                <DatePicker id="dp_date" value={singleDate} onChange={setSingleDate} />
              </FormField>

              <FormField label="DateRangePicker (Presets)">
                <DateRangePicker
                  from={range.from}
                  to={range.to}
                  referenceDate="2026-12-21"
                  onChange={setRange}
                />
              </FormField>

              <FormField label="Toggles">
                <div className="flex flex-wrap items-center gap-4 pt-1.5">
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={switchOn}
                      onCheckedChange={setSwitchOn}
                      aria-label="Sample switch"
                    />
                    <span className="text-small">{switchOn ? 'Enabled' : 'Disabled'}</span>
                  </div>
                  <Checkbox checked={checked} onCheckedChange={setChecked} label="Confirm check" />
                </div>
              </FormField>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>StatusBadge & SettingRow</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {STATUS_SAMPLES.map((st) => (
                  <StatusBadge key={st} status={st} />
                ))}
              </div>
              <div className="border-t border-hairline pt-2">
                <SettingRow
                  label="Auto-Unlock Locked Canteens"
                  description="Unlocks canteens daily at the configured IST morning reset time."
                  htmlFor="sr_demo"
                >
                  <Switch id="sr_demo" checked={switchOn} onCheckedChange={setSwitchOn} />
                </SettingRow>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === 'overlays' ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Stepper</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Stepper
                currentStepIndex={stepIdx}
                steps={[
                  { id: '1', label: 'Upload Snapshot', description: '.zip or .json archive' },
                  { id: '2', label: 'Dry-Run Counts', description: 'Verify row preview' },
                  { id: '3', label: 'Confirm Token', description: 'Execute restore' },
                ]}
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                >
                  Prev Step
                </Button>
                <Button size="sm" onClick={() => setStepIdx((s) => Math.min(2, s + 1))}>
                  Next Step
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tooltip, Popover, Drawer & ConfirmDialog</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <Tooltip content="Hairline dark-ink tooltip">
                <Button variant="secondary" size="sm">
                  Hover for Tooltip
                </Button>
              </Tooltip>

              <Popover
                open={popoverOpen}
                onOpenChange={setPopoverOpen}
                trigger={
                  <Button variant="secondary" size="sm" onClick={() => setPopoverOpen((o) => !o)}>
                    Toggle Popover
                  </Button>
                }
              >
                <div className="w-56 p-3 text-small">
                  <p className="font-medium text-ink-primary">Quick Cell Editor</p>
                  <p className="mt-1 text-caption text-ink-muted">
                    Calm raised overlay without heavy drop shadows.
                  </p>
                </div>
              </Popover>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSelectedRow(SAMPLE_ROWS[0] ?? null);
                  setDrawerOpen(true);
                }}
              >
                Open Drawer
              </Button>

              <Button variant="danger" size="sm" onClick={() => setConfirmOpen(true)}>
                Open Typed ConfirmDialog
              </Button>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>EmptyState & Skeleton</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <EmptyState
                  icon={<Package className="size-5" />}
                  title="No supplies pending"
                  description="All deliveries for today have been reconciled."
                  action={
                    <Button size="sm" variant="secondary">
                      <Check className="size-3.5" />
                      <span>All caught up</span>
                    </Button>
                  }
                />
                <div className="space-y-2 border-t border-hairline pt-3">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>ErrorState with Retry</CardTitle>
              </CardHeader>
              <CardContent>
                <ErrorState
                  title="Worker service unreachable"
                  message="Ensure apps/worker is running on port 4000 to execute backups."
                  onRetry={() => toast.info('Retrying connection...')}
                />
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'table' ? (
        <Card>
          <CardHeader>
            <CardTitle>TanStack DataTable Pattern</CardTitle>
            <CardDescription>
              Sorting, column visibility, density toggle, selection, right-aligned tabular numbers,
              and row click to open a Drawer.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              data={SAMPLE_ROWS}
              columns={columns}
              getRowId={(r) => r.id}
              enableRowSelection
              onRowClick={(row) => {
                setSelectedRow(row);
                setDrawerOpen(true);
              }}
              onExportCsv={() => toast.success('CSV export sample triggered')}
              onExportXlsx={() => toast.success('XLSX export sample triggered')}
            />
          </CardContent>
        </Card>
      ) : null}

      <Drawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={selectedRow ? `${selectedRow.name} (${selectedRow.id})` : 'Sample Drawer'}
        description="Inspect details or edit records inside slide-over sheets."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Close
            </Button>
            <Button
              onClick={() => {
                setDrawerOpen(false);
                toast.success('Changes applied');
              }}
            >
              Save
            </Button>
          </div>
        }
      >
        {selectedRow ? (
          <div className="space-y-3 text-small">
            <div className="flex justify-between border-b border-hairline pb-2">
              <span className="text-ink-muted">Type</span>
              <span className="font-medium">{selectedRow.canteen}</span>
            </div>
            <div className="flex justify-between border-b border-hairline pb-2">
              <span className="text-ink-muted">Amount</span>
              <span className="font-medium tabular-nums">{formatInrMoney(selectedRow.amount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">Status</span>
              <StatusBadge status={selectedRow.status} />
            </div>
          </div>
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Confirm Irreversible Action"
        description="Type CONFIRM below to simulate a destructive action protected by typed confirmation."
        confirmLabel="Execute"
        variant="danger"
        requireTypedText="CONFIRM"
        onConfirm={() => {
          setConfirmOpen(false);
          toast.warning('Destructive demo action confirmed');
        }}
      />
    </section>
  );
}

export function ComponentShowcase() {
  return (
    <ToastProvider>
      <ShowcaseInner />
    </ToastProvider>
  );
}
