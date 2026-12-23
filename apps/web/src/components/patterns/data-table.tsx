'use client';

import { useState, type ReactNode } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Columns3,
  Download,
  Rows3,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox, Skeleton } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { PaginationControls } from '@/components/ui/pagination-controls';
import { Popover } from '@/components/ui/overlay';
import { EmptyState } from '@/components/ui/states';
import type { PaginationMeta } from '@/lib/pagination';
import { cn } from '@/lib/utils';

export interface DataTableColumnMeta {
  align?: 'left' | 'right' | 'center';
  numeric?: boolean;
  filterPlaceholder?: string;
}

export function DataTable<TData>({
  data,
  columns,
  getRowId,
  loading = false,
  skeletonRows = 6,
  emptyTitle = 'No matching records',
  emptyDescription = 'Try adjusting your search or filter criteria.',
  emptyAction,
  showSearch = true,
  searchPlaceholder = 'Search table…',
  searchValue,
  onSearchChange,
  enableRowSelection = false,
  rowSelection: controlledSelection,
  onRowSelectionChange,
  renderBulkActions,
  enableColumnFilters = false,
  pagination,
  onPageChange,
  onRowClick,
  onExportCsv,
  onExportXlsx,
  toolbarLeft,
  toolbarRight,
  initialColumnVisibility = {},
  maxHeightClass = 'max-h-[600px]',
}: {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  getRowId?: (row: TData, index: number) => string;
  loading?: boolean;
  skeletonRows?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  showSearch?: boolean;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (q: string) => void;
  enableRowSelection?: boolean;
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: (next: RowSelectionState) => void;
  renderBulkActions?: (selectedRows: TData[], clearSelection: () => void) => ReactNode;
  enableColumnFilters?: boolean;
  pagination?: PaginationMeta;
  onPageChange?: (nextPage: number) => void;
  onRowClick?: (row: TData) => void;
  onExportCsv?: () => void;
  onExportXlsx?: () => void;
  toolbarLeft?: ReactNode;
  toolbarRight?: ReactNode;
  initialColumnVisibility?: VisibilityState;
  maxHeightClass?: string;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] =
    useState<VisibilityState>(initialColumnVisibility);
  const [internalGlobalFilter, setInternalGlobalFilter] = useState('');
  const [internalSelection, setInternalSelection] = useState<RowSelectionState>({});
  const [dense, setDense] = useState(true);
  const [showColFilters, setShowColFilters] = useState(false);
  const [colsOpen, setColsOpen] = useState(false);

  const isControlledSearch = onSearchChange !== undefined;
  const effectiveSelection = controlledSelection ?? internalSelection;
  const setEffectiveSelection = (
    updater: RowSelectionState | ((old: RowSelectionState) => RowSelectionState),
  ) => {
    const next = typeof updater === 'function' ? updater(effectiveSelection) : updater;
    if (onRowSelectionChange) onRowSelectionChange(next);
    else setInternalSelection(next);
  };

  const tableColumns: ColumnDef<TData, unknown>[] = enableRowSelection
    ? [
        {
          id: '_select',
          enableSorting: false,
          enableHiding: false,
          enableColumnFilter: false,
          header: ({ table }) => (
            <Checkbox
              aria-label="Select all rows"
              checked={table.getIsAllPageRowsSelected()}
              onCheckedChange={(v) => table.toggleAllPageRowsSelected(v)}
            />
          ),
          cell: ({ row }) => (
            <div onClick={(e) => e.stopPropagation()}>
              <Checkbox
                aria-label={`Select row ${row.id}`}
                checked={row.getIsSelected()}
                onCheckedChange={(v) => row.toggleSelected(v)}
              />
            </div>
          ),
        },
        ...columns,
      ]
    : columns;

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns: tableColumns,
    getRowId,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      rowSelection: effectiveSelection,
      globalFilter: isControlledSearch ? undefined : internalGlobalFilter,
    },
    enableRowSelection,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setEffectiveSelection,
    onGlobalFilterChange: isControlledSearch ? undefined : setInternalGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const selectedRows = table.getSelectedRowModel().rows.map((r) => r.original);
  const rows = table.getRowModel().rows;
  const hideableCols = table.getAllLeafColumns().filter((c) => c.getCanHide());

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {showSearch ? (
            <div className="w-full max-w-xs">
              <Input
                aria-label={searchPlaceholder}
                placeholder={searchPlaceholder}
                leadingIcon={<Search className="size-3.5" />}
                value={isControlledSearch ? (searchValue ?? '') : internalGlobalFilter}
                onChange={(e) => {
                  if (isControlledSearch) onSearchChange(e.target.value);
                  else setInternalGlobalFilter(e.target.value);
                }}
              />
            </div>
          ) : null}
          {toolbarLeft}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {enableColumnFilters ? (
            <Button
              type="button"
              variant={showColFilters ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setShowColFilters((v) => !v)}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              <span>Filters</span>
            </Button>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={dense ? 'Compact row density' : 'Comfortable row density'}
            onClick={() => setDense((d) => !d)}
          >
            <Rows3 className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{dense ? 'Compact' : 'Comfortable'}</span>
          </Button>

          {hideableCols.length > 0 ? (
            <Popover
              open={colsOpen}
              onOpenChange={setColsOpen}
              align="right"
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Columns visibility"
                  onClick={() => setColsOpen((o) => !o)}
                >
                  <Columns3 className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Columns</span>
                </Button>
              }
            >
              <div className="w-48 space-y-1.5 p-2.5">
                <p className="text-caption font-medium uppercase text-ink-muted">Visible Columns</p>
                {hideableCols.map((col) => (
                  <Checkbox
                    key={col.id}
                    checked={col.getIsVisible()}
                    onCheckedChange={(v) => col.toggleVisibility(v)}
                    label={typeof col.columnDef.header === 'string' ? col.columnDef.header : col.id}
                  />
                ))}
              </div>
            </Popover>
          ) : null}

          {onExportCsv ? (
            <Button type="button" variant="outline" size="sm" onClick={onExportCsv}>
              <Download className="size-3.5" aria-hidden="true" />
              <span>CSV</span>
            </Button>
          ) : null}

          {onExportXlsx ? (
            <Button type="button" variant="outline" size="sm" onClick={onExportXlsx}>
              <Download className="size-3.5" aria-hidden="true" />
              <span>XLSX</span>
            </Button>
          ) : null}

          {toolbarRight}
        </div>
      </div>

      {/* Bulk selection bar */}
      {enableRowSelection && selectedRows.length > 0 && renderBulkActions ? (
        <div className="bg-brand-soft flex flex-wrap items-center justify-between gap-2 rounded-ds-md border border-[#CCFBF1] px-3 py-2 text-small">
          <span className="font-medium text-brand-text tabular-nums">
            {selectedRows.length} row(s) selected
          </span>
          <div className="flex items-center gap-2">
            {renderBulkActions(selectedRows, () => setEffectiveSelection({}))}
          </div>
        </div>
      ) : null}

      {/* Table container with sticky header */}
      {!loading && rows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      ) : (
        <div
          className={cn(
            'overflow-auto rounded-ds-md border border-web-border bg-canvas',
            maxHeightClass,
          )}
        >
          <table className="w-full border-collapse text-left text-table">
            <thead className="bg-table-header sticky top-0 z-10 border-b border-web-border">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const meta = header.column.columnDef.meta as DataTableColumnMeta | undefined;
                    const align = meta?.align ?? (meta?.numeric ? 'right' : 'left');
                    const canSort = header.column.getCanSort();
                    const sorted = header.column.getIsSorted();
                    return (
                      <th
                        key={header.id}
                        className={cn(
                          'px-3 py-2.5 text-caption font-semibold uppercase tracking-wide text-table-header-ink select-none whitespace-nowrap',
                          align === 'right' && 'text-right',
                          align === 'center' && 'text-center',
                        )}
                      >
                        {header.isPlaceholder ? null : canSort ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className={cn(
                              'inline-flex items-center gap-1 rounded hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                              align === 'right' && 'flex-row-reverse',
                            )}
                          >
                            <span>
                              {flexRender(header.column.columnDef.header, header.getContext())}
                            </span>
                            {sorted === 'asc' ? (
                              <ArrowUp className="size-3 text-brand-text" />
                            ) : sorted === 'desc' ? (
                              <ArrowDown className="size-3 text-brand-text" />
                            ) : (
                              <ArrowUpDown className="size-3 text-ink-muted" />
                            )}
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}

                        {enableColumnFilters && showColFilters && header.column.getCanFilter() ? (
                          <div className="mt-1.5">
                            <input
                              type="text"
                              value={(header.column.getFilterValue() as string) ?? ''}
                              onChange={(e) => header.column.setFilterValue(e.target.value)}
                              placeholder={meta?.filterPlaceholder ?? 'Filter…'}
                              className="bg-canvas text-small text-ink-primary placeholder:text-ink-muted h-7 w-full min-w-20 rounded border border-hairline px-2 font-normal normal-case outline-none focus:border-brand"
                            />
                          </div>
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>

            <tbody className="divide-y divide-web-border">
              {loading
                ? Array.from({ length: skeletonRows }, (_, rIdx) => (
                    <tr key={`skel-${rIdx}`}>
                      {tableColumns.map((_col, cIdx) => (
                        <td key={`skel-cell-${cIdx}`} className="px-3 py-2.5">
                          <Skeleton className="h-4 w-full max-w-32" />
                        </td>
                      ))}
                    </tr>
                  ))
                : rows.map((row) => (
                    <tr
                      key={row.id}
                      tabIndex={onRowClick ? 0 : undefined}
                      onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                      onKeyDown={
                        onRowClick
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onRowClick(row.original);
                              }
                            }
                          : undefined
                      }
                      className={cn(
                        'transition-colors duration-fast',
                        row.getIsSelected()
                          ? 'border-l-2 border-l-brand bg-brand-soft'
                          : 'even:bg-table-zebra hover:bg-brand-soft/60',
                        onRowClick &&
                          'cursor-pointer focus-visible:bg-brand-soft focus-visible:outline-none',
                      )}
                    >
                      {row.getVisibleCells().map((cell) => {
                        const meta = cell.column.columnDef.meta as DataTableColumnMeta | undefined;
                        const align = meta?.align ?? (meta?.numeric ? 'right' : 'left');
                        return (
                          <td
                            key={cell.id}
                            className={cn(
                              'px-3 align-middle text-ink-primary',
                              dense ? 'py-2' : 'py-3',
                              align === 'right' && 'text-right',
                              align === 'center' && 'text-center',
                              meta?.numeric && 'tabular-nums',
                            )}
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination && onPageChange ? (
        <PaginationControls pagination={pagination} loading={loading} onPageChange={onPageChange} />
      ) : null}
    </div>
  );
}
