'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { Info, Pencil, Plus, Search } from 'lucide-react';
import {
  UpsertCategorySchema,
  UpsertItemSchema,
  UpsertUnitSchema,
  type Category,
  type StockMode,
  type Unit,
} from '@gla-canteen/shared';
import { formatInrMoney } from '@gla-canteen/shared/design/tokens';
import { useAuth } from '@/components/auth/auth-provider';
import { DataTable } from '@/components/patterns/data-table';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField, PageHeader } from '@/components/ui/states';
import { UnderlineTabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type {
  CatalogCategoriesFilterState,
  CatalogCategoriesResponse,
  CatalogInitialPayload,
  CatalogItemRow,
  CatalogItemsFilterState,
  CatalogItemsResponse,
  CatalogTab,
  CatalogUnitsFilterState,
  CatalogUnitsResponse,
} from '@/lib/master-data/catalog';

interface ItemFormState {
  id?: string;
  name: string;
  name_hindi: string;
  description: string;
  category_id: string;
  unit_id: string;
  mrp: string;
  is_active: boolean;
}

interface CategoryFormState {
  id?: string;
  name: string;
  description: string;
  stock_mode: StockMode;
  is_active: boolean;
}

interface UnitFormState {
  id?: string;
  name: string;
  abbreviation: string;
  description: string;
  is_active: boolean;
}

function buildItemsUrl(filters: CatalogItemsFilterState, baseOnly = false): string {
  const params = new URLSearchParams();
  if (baseOnly) params.set('tab', 'items');
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 10) params.set('pageSize', String(filters.pageSize));
  if (filters.q) params.set('q', filters.q);
  if (filters.categoryId !== 'all') params.set('categoryId', filters.categoryId);
  if (filters.stockMode !== 'all') params.set('stockMode', filters.stockMode);
  if (filters.status !== 'all') params.set('status', filters.status);

  const prefix = baseOnly ? '/catalog' : '/api/catalog/items';
  const qs = params.toString();
  return qs ? `${prefix}?${qs}` : prefix;
}

function buildCategoriesUrl(filters: CatalogCategoriesFilterState, baseOnly = false): string {
  const params = new URLSearchParams();
  if (baseOnly) params.set('tab', 'categories');
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 10) params.set('pageSize', String(filters.pageSize));
  if (filters.q) params.set('q', filters.q);
  if (filters.stockMode !== 'all') params.set('stockMode', filters.stockMode);
  if (filters.status !== 'all') params.set('status', filters.status);

  const prefix = baseOnly ? '/catalog' : '/api/catalog/categories';
  const qs = params.toString();
  return qs ? `${prefix}?${qs}` : prefix;
}

function buildUnitsUrl(filters: CatalogUnitsFilterState, baseOnly = false): string {
  const params = new URLSearchParams();
  if (baseOnly) params.set('tab', 'units');
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 10) params.set('pageSize', String(filters.pageSize));
  if (filters.q) params.set('q', filters.q);
  if (filters.status !== 'all') params.set('status', filters.status);

  const prefix = baseOnly ? '/catalog' : '/api/catalog/units';
  const qs = params.toString();
  return qs ? `${prefix}?${qs}` : prefix;
}

export function CatalogPanel({ initialData }: { initialData: CatalogInitialPayload }) {
  const { profile } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const isSuperAdmin = profile.role === 'super_admin';

  const [activeTab, setActiveTab] = useState<CatalogTab>(initialData.activeTab);
  const [categoryOptions, setCategoryOptions] = useState(initialData.categoryOptions);
  const [unitOptions, setUnitOptions] = useState(initialData.unitOptions);

  const [itemsData, setItemsData] = useState<CatalogItemsResponse>(initialData.itemsData);
  const [itemSearch, setItemSearch] = useState(initialData.itemsData.filters.q);
  const [loadingItems, setLoadingItems] = useState(false);
  const [itemDialog, setItemDialog] = useState<ItemFormState | null>(null);
  const [itemError, setItemError] = useState<string | null>(null);
  const [savingItem, setSavingItem] = useState(false);

  const [categoriesData, setCategoriesData] = useState<CatalogCategoriesResponse>(
    initialData.categoriesData,
  );
  const [catSearch, setCatSearch] = useState(initialData.categoriesData.filters.q);
  const [loadingCats, setLoadingCats] = useState(false);
  const [catDialog, setCatDialog] = useState<CategoryFormState | null>(null);
  const [catError, setCatError] = useState<string | null>(null);
  const [savingCat, setSavingCat] = useState(false);

  const [unitsData, setUnitsData] = useState<CatalogUnitsResponse>(initialData.unitsData);
  const [unitSearch, setUnitSearch] = useState(initialData.unitsData.filters.q);
  const [loadingUnits, setLoadingUnits] = useState(false);
  const [unitDialog, setUnitDialog] = useState<UnitFormState | null>(null);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [savingUnit, setSavingUnit] = useState(false);

  function switchTab(nextTab: CatalogTab) {
    setActiveTab(nextTab);
    if (nextTab === 'items') {
      router.replace(buildItemsUrl(itemsData.filters, true), { scroll: false });
    } else if (nextTab === 'categories') {
      router.replace(buildCategoriesUrl(categoriesData.filters, true), { scroll: false });
    } else {
      router.replace(buildUnitsUrl(unitsData.filters, true), { scroll: false });
    }
  }

  async function fetchItems(nextFilters: CatalogItemsFilterState) {
    router.replace(buildItemsUrl(nextFilters, true), { scroll: false });
    setLoadingItems(true);
    try {
      const res = await apiFetch(buildItemsUrl(nextFilters));
      const payload = (await res.json().catch(() => ({}))) as CatalogItemsResponse & {
        error?: string;
      };
      if (!res.ok) {
        toast.error('Failed to load items', payload.error);
        return;
      }
      setItemsData(payload);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to refresh catalog items.');
      }
    } finally {
      setLoadingItems(false);
    }
  }

  async function fetchCategories(nextFilters: CatalogCategoriesFilterState) {
    router.replace(buildCategoriesUrl(nextFilters, true), { scroll: false });
    setLoadingCats(true);
    try {
      const res = await apiFetch(buildCategoriesUrl(nextFilters));
      const payload = (await res.json().catch(() => ({}))) as CatalogCategoriesResponse & {
        categoryOptions?: typeof categoryOptions;
        error?: string;
      };
      if (!res.ok) {
        toast.error('Failed to load categories', payload.error);
        return;
      }
      setCategoriesData(payload);
      if (payload.categoryOptions) setCategoryOptions(payload.categoryOptions);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to refresh categories.');
      }
    } finally {
      setLoadingCats(false);
    }
  }

  async function fetchUnits(nextFilters: CatalogUnitsFilterState) {
    router.replace(buildUnitsUrl(nextFilters, true), { scroll: false });
    setLoadingUnits(true);
    try {
      const res = await apiFetch(buildUnitsUrl(nextFilters));
      const payload = (await res.json().catch(() => ({}))) as CatalogUnitsResponse & {
        unitOptions?: typeof unitOptions;
        error?: string;
      };
      if (!res.ok) {
        toast.error('Failed to load units', payload.error);
        return;
      }
      setUnitsData(payload);
      if (payload.unitOptions) setUnitOptions(payload.unitOptions);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to refresh units.');
      }
    } finally {
      setLoadingUnits(false);
    }
  }

  async function handleSaveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!itemDialog) return;
    setItemError(null);

    const parsed = UpsertItemSchema.safeParse({
      id: itemDialog.id,
      name: itemDialog.name,
      name_hindi: itemDialog.name_hindi.trim() || null,
      description: itemDialog.description.trim() || null,
      category_id: itemDialog.category_id,
      unit_id: itemDialog.unit_id,
      mrp: Number(itemDialog.mrp),
      is_active: itemDialog.is_active,
    });

    if (!parsed.success) {
      setItemError(parsed.error.issues[0]?.message ?? 'Invalid item input.');
      return;
    }

    const previousSnapshot = itemsData;
    const isEditing = Boolean(parsed.data.id);
    const selectedCat = categoryOptions.find((c) => c.id === parsed.data.category_id);
    const selectedUnit = unitOptions.find((u) => u.id === parsed.data.unit_id);

    if (isEditing && parsed.data.id) {
      setItemsData((prev) => ({
        ...prev,
        items: prev.items.map((row) =>
          row.id === parsed.data.id
            ? {
                ...row,
                name: parsed.data.name,
                name_hindi: parsed.data.name_hindi ?? null,
                description: parsed.data.description ?? null,
                category_id: parsed.data.category_id,
                unit_id: parsed.data.unit_id,
                mrp: parsed.data.mrp,
                is_active: parsed.data.is_active,
                category_name: selectedCat?.name ?? row.category_name,
                category_stock_mode: selectedCat?.stock_mode ?? row.category_stock_mode,
                unit_name: selectedUnit?.name ?? row.unit_name,
                unit_abbreviation: selectedUnit?.abbreviation ?? row.unit_abbreviation,
              }
            : row,
        ),
      }));
    } else {
      const optimisticRow: CatalogItemRow = {
        id: `optimistic-${Date.now()}`,
        name: parsed.data.name,
        name_hindi: parsed.data.name_hindi ?? null,
        description: parsed.data.description ?? null,
        category_id: parsed.data.category_id,
        unit_id: parsed.data.unit_id,
        mrp: parsed.data.mrp,
        is_active: parsed.data.is_active,
        legacy_id: null,
        created_at: new Date().toISOString(),
        category_name: selectedCat?.name ?? 'Category',
        category_stock_mode: selectedCat?.stock_mode ?? 'standard',
        unit_name: selectedUnit?.name ?? 'Unit',
        unit_abbreviation: selectedUnit?.abbreviation ?? '',
      };
      setItemsData((prev) => ({
        ...prev,
        items: [optimisticRow, ...prev.items].slice(0, prev.filters.pageSize),
        pagination: { ...prev.pagination, total: prev.pagination.total + 1 },
      }));
    }

    setSavingItem(true);
    setItemDialog(null);

    try {
      const endpoint = isEditing ? `/api/catalog/items/${parsed.data.id}` : '/api/catalog/items';
      const res = await apiFetch(endpoint, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setItemsData(previousSnapshot);
        toast.error('Could not save item', payload.error);
        return;
      }

      toast.success(isEditing ? 'Item updated' : 'Item created', parsed.data.name);
      await fetchItems(itemsData.filters);
    } catch (err) {
      setItemsData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Could not save item', 'Network error.');
      }
    } finally {
      setSavingItem(false);
    }
  }

  async function handleSaveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catDialog) return;
    setCatError(null);

    const parsed = UpsertCategorySchema.safeParse({
      id: catDialog.id,
      name: catDialog.name,
      description: catDialog.description.trim() || null,
      stock_mode: catDialog.stock_mode,
      is_active: catDialog.is_active,
    });

    if (!parsed.success) {
      setCatError(parsed.error.issues[0]?.message ?? 'Invalid category input.');
      return;
    }

    const previousSnapshot = categoriesData;
    const isEditing = Boolean(parsed.data.id);

    if (isEditing && parsed.data.id) {
      setCategoriesData((prev) => ({
        ...prev,
        items: prev.items.map((row) =>
          row.id === parsed.data.id
            ? {
                ...row,
                name: parsed.data.name,
                description: parsed.data.description ?? null,
                stock_mode: parsed.data.stock_mode,
                is_active: parsed.data.is_active,
              }
            : row,
        ),
      }));
    } else {
      const optimisticRow: Category = {
        id: `optimistic-${Date.now()}`,
        name: parsed.data.name,
        description: parsed.data.description ?? null,
        stock_mode: parsed.data.stock_mode,
        is_active: parsed.data.is_active,
        legacy_id: null,
      };
      setCategoriesData((prev) => ({
        ...prev,
        items: [optimisticRow, ...prev.items].slice(0, prev.filters.pageSize),
        pagination: { ...prev.pagination, total: prev.pagination.total + 1 },
      }));
    }

    setSavingCat(true);
    setCatDialog(null);

    try {
      const endpoint = isEditing
        ? `/api/catalog/categories/${parsed.data.id}`
        : '/api/catalog/categories';
      const res = await apiFetch(endpoint, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setCategoriesData(previousSnapshot);
        toast.error('Could not save category', payload.error);
        return;
      }

      toast.success(isEditing ? 'Category updated' : 'Category created', parsed.data.name);
      await fetchCategories(categoriesData.filters);
      await fetchItems(itemsData.filters);
    } catch (err) {
      setCategoriesData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Could not save category', 'Network error.');
      }
    } finally {
      setSavingCat(false);
    }
  }

  async function handleSaveUnit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!unitDialog) return;
    setUnitError(null);

    const parsed = UpsertUnitSchema.safeParse({
      id: unitDialog.id,
      name: unitDialog.name,
      abbreviation: unitDialog.abbreviation,
      description: unitDialog.description.trim() || null,
      is_active: unitDialog.is_active,
    });

    if (!parsed.success) {
      setUnitError(parsed.error.issues[0]?.message ?? 'Invalid unit input.');
      return;
    }

    const previousSnapshot = unitsData;
    const isEditing = Boolean(parsed.data.id);

    if (isEditing && parsed.data.id) {
      setUnitsData((prev) => ({
        ...prev,
        items: prev.items.map((row) =>
          row.id === parsed.data.id
            ? {
                ...row,
                name: parsed.data.name,
                abbreviation: parsed.data.abbreviation,
                description: parsed.data.description ?? null,
                is_active: parsed.data.is_active,
              }
            : row,
        ),
      }));
    } else {
      const optimisticRow: Unit = {
        id: `optimistic-${Date.now()}`,
        name: parsed.data.name,
        abbreviation: parsed.data.abbreviation,
        description: parsed.data.description ?? null,
        is_active: parsed.data.is_active,
        legacy_id: null,
      };
      setUnitsData((prev) => ({
        ...prev,
        items: [optimisticRow, ...prev.items].slice(0, prev.filters.pageSize),
        pagination: { ...prev.pagination, total: prev.pagination.total + 1 },
      }));
    }

    setSavingUnit(true);
    setUnitDialog(null);

    try {
      const endpoint = isEditing ? `/api/catalog/units/${parsed.data.id}` : '/api/catalog/units';
      const res = await apiFetch(endpoint, {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setUnitsData(previousSnapshot);
        toast.error('Could not save unit', payload.error);
        return;
      }

      toast.success(isEditing ? 'Unit updated' : 'Unit created', parsed.data.name);
      await fetchUnits(unitsData.filters);
      await fetchItems(itemsData.filters);
    } catch (err) {
      setUnitsData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Could not save unit', 'Network error.');
      }
    } finally {
      setSavingUnit(false);
    }
  }

  const itemColumns = useMemo<ColumnDef<CatalogItemRow, unknown>[]>(() => {
    const cols: ColumnDef<CatalogItemRow, unknown>[] = [
      {
        accessorKey: 'name',
        header: 'Item (English / Hindi)',
        cell: ({ row }) => (
          <div className={!row.original.is_active ? 'opacity-60' : undefined}>
            <p className="font-medium text-ink-primary">{row.original.name}</p>
            {row.original.name_hindi ? (
              <p className="text-caption text-ink-muted">{row.original.name_hindi}</p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'category_name',
        header: 'Category & Mode',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="text-small text-ink-primary">{row.original.category_name}</span>
            <Badge variant={row.original.category_stock_mode === 'meter' ? 'accent' : 'outline'}>
              {row.original.category_stock_mode}
            </Badge>
          </div>
        ),
      },
      {
        accessorKey: 'unit_name',
        header: 'Unit',
        cell: ({ row }) => `${row.original.unit_name} (${row.original.unit_abbreviation})`,
      },
      {
        accessorKey: 'mrp',
        header: 'MRP',
        meta: { align: 'right', numeric: true },
        cell: ({ row }) => formatInrMoney(Number(row.original.mrp)),
      },
      {
        accessorKey: 'is_active',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
      },
    ];

    if (isSuperAdmin) {
      cols.push({
        id: 'actions',
        header: 'Actions',
        meta: { align: 'right' },
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              const item = row.original;
              setItemError(null);
              setItemDialog({
                id: item.id,
                name: item.name,
                name_hindi: item.name_hindi ?? '',
                description: item.description ?? '',
                category_id: item.category_id,
                unit_id: item.unit_id,
                mrp: String(item.mrp),
                is_active: item.is_active,
              });
            }}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            <span>Edit</span>
          </Button>
        ),
      });
    }
    return cols;
  }, [isSuperAdmin]);

  const categoryColumns = useMemo<ColumnDef<Category, unknown>[]>(() => {
    const cols: ColumnDef<Category, unknown>[] = [
      {
        accessorKey: 'name',
        header: 'Category',
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-ink-primary">{row.original.name}</p>
            {row.original.description ? (
              <p className="text-caption text-ink-muted">{row.original.description}</p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'stock_mode',
        header: 'Stock Mode',
        cell: ({ row }) => (
          <Badge variant={row.original.stock_mode === 'meter' ? 'accent' : 'outline'}>
            {row.original.stock_mode === 'meter' ? 'Meter Counter' : 'Standard'}
          </Badge>
        ),
      },
      {
        accessorKey: 'is_active',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
      },
    ];

    if (isSuperAdmin) {
      cols.push({
        id: 'actions',
        header: 'Actions',
        meta: { align: 'right' },
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              const cat = row.original;
              setCatError(null);
              setCatDialog({
                id: cat.id,
                name: cat.name,
                description: cat.description ?? '',
                stock_mode: cat.stock_mode,
                is_active: cat.is_active,
              });
            }}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            <span>Edit</span>
          </Button>
        ),
      });
    }
    return cols;
  }, [isSuperAdmin]);

  const unitColumns = useMemo<ColumnDef<Unit, unknown>[]>(() => {
    const cols: ColumnDef<Unit, unknown>[] = [
      {
        accessorKey: 'name',
        header: 'Unit Name',
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-ink-primary">{row.original.name}</p>
            {row.original.description ? (
              <p className="text-caption text-ink-muted">{row.original.description}</p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'abbreviation',
        header: 'Abbreviation',
        cell: ({ row }) => (
          <span className="font-mono text-small text-ink-secondary">
            {row.original.abbreviation}
          </span>
        ),
      },
      {
        accessorKey: 'is_active',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
      },
    ];

    if (isSuperAdmin) {
      cols.push({
        id: 'actions',
        header: 'Actions',
        meta: { align: 'right' },
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              const unit = row.original;
              setUnitError(null);
              setUnitDialog({
                id: unit.id,
                name: unit.name,
                abbreviation: unit.abbreviation,
                description: unit.description ?? '',
                is_active: unit.is_active,
              });
            }}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            <span>Edit</span>
          </Button>
        ),
      });
    }
    return cols;
  }, [isSuperAdmin]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catalog"
        description="Manage bilingual menu items, category stock modes (standard vs meter), and measurement units."
        actions={
          isSuperAdmin ? (
            <>
              {activeTab === 'items' ? (
                <Button
                  type="button"
                  disabled={savingItem || categoryOptions.length === 0 || unitOptions.length === 0}
                  onClick={() => {
                    setItemError(null);
                    setItemDialog({
                      name: '',
                      name_hindi: '',
                      description: '',
                      category_id: categoryOptions[0]?.id ?? '',
                      unit_id: unitOptions[0]?.id ?? '',
                      mrp: '0',
                      is_active: true,
                    });
                  }}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>New Item</span>
                </Button>
              ) : null}

              {activeTab === 'categories' ? (
                <Button
                  type="button"
                  disabled={savingCat}
                  onClick={() => {
                    setCatError(null);
                    setCatDialog({
                      name: '',
                      description: '',
                      stock_mode: 'standard',
                      is_active: true,
                    });
                  }}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>New Category</span>
                </Button>
              ) : null}

              {activeTab === 'units' ? (
                <Button
                  type="button"
                  disabled={savingUnit}
                  onClick={() => {
                    setUnitError(null);
                    setUnitDialog({
                      name: '',
                      abbreviation: '',
                      description: '',
                      is_active: true,
                    });
                  }}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>New Unit</span>
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      <UnderlineTabs
        value={activeTab}
        onChange={switchTab}
        tabs={[
          { id: 'items', label: 'Items', count: itemsData.pagination.total },
          { id: 'categories', label: 'Categories', count: categoriesData.pagination.total },
          { id: 'units', label: 'Units', count: unitsData.pagination.total },
        ]}
      />

      {activeTab === 'items' ? (
        <Card>
          <CardContent className="space-y-4 pt-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchItems({ ...itemsData.filters, q: itemSearch.trim(), page: 1 });
              }}
              className="grid gap-2.5 md:grid-cols-5"
            >
              <div className="md:col-span-2">
                <Input
                  leadingIcon={<Search className="size-4" />}
                  placeholder="Search English or Hindi name..."
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                />
              </div>

              <Select
                aria-label="Filter by category"
                value={itemsData.filters.categoryId}
                onChange={(e) =>
                  void fetchItems({ ...itemsData.filters, categoryId: e.target.value, page: 1 })
                }
              >
                <option value="all">All categories</option>
                {categoryOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filter by stock mode"
                value={itemsData.filters.stockMode}
                onChange={(e) =>
                  void fetchItems({
                    ...itemsData.filters,
                    stockMode: e.target.value as CatalogItemsFilterState['stockMode'],
                    page: 1,
                  })
                }
              >
                <option value="all">All stock modes</option>
                <option value="standard">Standard</option>
                <option value="meter">Meter</option>
              </Select>

              <div className="flex gap-2">
                <Select
                  aria-label="Filter by status"
                  value={itemsData.filters.status}
                  onChange={(e) =>
                    void fetchItems({
                      ...itemsData.filters,
                      status: e.target.value as CatalogItemsFilterState['status'],
                      page: 1,
                    })
                  }
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </Select>
                <Button type="submit" variant="secondary" loading={loadingItems}>
                  Apply
                </Button>
              </div>
            </form>

            <DataTable
              data={itemsData.items}
              columns={itemColumns}
              getRowId={(r) => r.id}
              showSearch={false}
              loading={loadingItems}
              pagination={itemsData.pagination}
              onPageChange={(nextPage) => void fetchItems({ ...itemsData.filters, page: nextPage })}
              onRowClick={
                isSuperAdmin
                  ? (item) => {
                      setItemError(null);
                      setItemDialog({
                        id: item.id,
                        name: item.name,
                        name_hindi: item.name_hindi ?? '',
                        description: item.description ?? '',
                        category_id: item.category_id,
                        unit_id: item.unit_id,
                        mrp: String(item.mrp),
                        is_active: item.is_active,
                      });
                    }
                  : undefined
              }
              emptyTitle="No catalog items"
              emptyDescription="No items match your current filters."
            />
          </CardContent>
        </Card>
      ) : null}

      {activeTab === 'categories' ? (
        <Card>
          <CardContent className="space-y-4 pt-5">
            <div className="bg-surface flex items-start gap-2.5 rounded-ds-md border border-hairline p-3 text-small text-ink-secondary">
              <Info className="mt-0.5 size-4 shrink-0 text-brand-text" aria-hidden="true" />
              <span>
                <strong className="text-ink-primary">Meter mode categories</strong> (such as vending
                tea/coffee) increment a running counter when sold rather than deducting stock.
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchCategories({ ...categoriesData.filters, q: catSearch.trim(), page: 1 });
              }}
              className="grid gap-2.5 md:grid-cols-4"
            >
              <div className="md:col-span-2">
                <Input
                  leadingIcon={<Search className="size-4" />}
                  placeholder="Search category name..."
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                />
              </div>

              <Select
                aria-label="Filter categories by stock mode"
                value={categoriesData.filters.stockMode}
                onChange={(e) =>
                  void fetchCategories({
                    ...categoriesData.filters,
                    stockMode: e.target.value as CatalogCategoriesFilterState['stockMode'],
                    page: 1,
                  })
                }
              >
                <option value="all">All modes</option>
                <option value="standard">Standard</option>
                <option value="meter">Meter</option>
              </Select>

              <div className="flex gap-2">
                <Select
                  aria-label="Filter categories by status"
                  value={categoriesData.filters.status}
                  onChange={(e) =>
                    void fetchCategories({
                      ...categoriesData.filters,
                      status: e.target.value as CatalogCategoriesFilterState['status'],
                      page: 1,
                    })
                  }
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </Select>
                <Button type="submit" variant="secondary" loading={loadingCats}>
                  Apply
                </Button>
              </div>
            </form>

            <DataTable
              data={categoriesData.items}
              columns={categoryColumns}
              getRowId={(r) => r.id}
              showSearch={false}
              loading={loadingCats}
              pagination={categoriesData.pagination}
              onPageChange={(nextPage) =>
                void fetchCategories({ ...categoriesData.filters, page: nextPage })
              }
              emptyTitle="No categories found"
              emptyDescription="Create a category or adjust filters."
            />
          </CardContent>
        </Card>
      ) : null}

      {activeTab === 'units' ? (
        <Card>
          <CardContent className="space-y-4 pt-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchUnits({ ...unitsData.filters, q: unitSearch.trim(), page: 1 });
              }}
              className="grid gap-2.5 md:grid-cols-3"
            >
              <div className="md:col-span-2">
                <Input
                  leadingIcon={<Search className="size-4" />}
                  placeholder="Search unit name or abbreviation..."
                  value={unitSearch}
                  onChange={(e) => setUnitSearch(e.target.value)}
                />
              </div>

              <div className="flex gap-2">
                <Select
                  aria-label="Filter units by status"
                  value={unitsData.filters.status}
                  onChange={(e) =>
                    void fetchUnits({
                      ...unitsData.filters,
                      status: e.target.value as CatalogUnitsFilterState['status'],
                      page: 1,
                    })
                  }
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </Select>
                <Button type="submit" variant="secondary" loading={loadingUnits}>
                  Apply
                </Button>
              </div>
            </form>

            <DataTable
              data={unitsData.items}
              columns={unitColumns}
              getRowId={(r) => r.id}
              showSearch={false}
              loading={loadingUnits}
              pagination={unitsData.pagination}
              onPageChange={(nextPage) => void fetchUnits({ ...unitsData.filters, page: nextPage })}
              emptyTitle="No units found"
              emptyDescription="Create a unit of measurement or adjust filters."
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Item Drawer */}
      <Drawer
        open={Boolean(itemDialog)}
        onOpenChange={(open) => !open && setItemDialog(null)}
        title={itemDialog?.id ? 'Edit Catalog Item' : 'Create Catalog Item'}
        description="Include the Hindi name so mobile canteen managers see familiar bilingual labels."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setItemDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" form="catalog-item-form" loading={savingItem}>
              {itemDialog?.id ? 'Save Changes' : 'Create Item'}
            </Button>
          </div>
        }
      >
        {itemDialog ? (
          <form id="catalog-item-form" onSubmit={handleSaveItem} className="space-y-4">
            <FormField label="English Name" htmlFor="item_name" required>
              <Input
                id="item_name"
                value={itemDialog.name}
                onChange={(e) =>
                  setItemDialog((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                }
                required
              />
            </FormField>

            <FormField label="Hindi Name (Optional)" htmlFor="item_hindi">
              <Input
                id="item_hindi"
                placeholder="e.g. मसाला चाय"
                value={itemDialog.name_hindi}
                onChange={(e) =>
                  setItemDialog((prev) => (prev ? { ...prev, name_hindi: e.target.value } : prev))
                }
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Category" htmlFor="item_category" required>
                <Select
                  id="item_category"
                  value={itemDialog.category_id}
                  onChange={(e) =>
                    setItemDialog((prev) =>
                      prev ? { ...prev, category_id: e.target.value } : prev,
                    )
                  }
                >
                  {categoryOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.stock_mode})
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Unit" htmlFor="item_unit" required>
                <Select
                  id="item_unit"
                  value={itemDialog.unit_id}
                  onChange={(e) =>
                    setItemDialog((prev) => (prev ? { ...prev, unit_id: e.target.value } : prev))
                  }
                >
                  {unitOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.abbreviation})
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <FormField label="MRP (₹)" htmlFor="item_mrp" required>
              <Input
                id="item_mrp"
                type="number"
                min="0"
                step="0.01"
                className="tabular-nums"
                value={itemDialog.mrp}
                onChange={(e) =>
                  setItemDialog((prev) => (prev ? { ...prev, mrp: e.target.value } : prev))
                }
                required
              />
            </FormField>

            <FormField label="Description" htmlFor="item_desc">
              <Input
                id="item_desc"
                value={itemDialog.description}
                onChange={(e) =>
                  setItemDialog((prev) => (prev ? { ...prev, description: e.target.value } : prev))
                }
              />
            </FormField>

            <div className="flex items-center justify-between rounded-ds-md border border-hairline px-3 py-2.5">
              <div>
                <p className="text-body font-medium text-ink-primary">Item Active</p>
                <p className="text-caption text-ink-muted">
                  Inactive items are hidden from daily sales entry.
                </p>
              </div>
              <Switch
                checked={itemDialog.is_active}
                onCheckedChange={(checked) =>
                  setItemDialog((prev) => (prev ? { ...prev, is_active: checked } : prev))
                }
              />
            </div>

            {itemError ? <p className="text-small text-status-danger-text">{itemError}</p> : null}
          </form>
        ) : null}
      </Drawer>

      {/* Category Drawer */}
      <Drawer
        open={Boolean(catDialog)}
        onOpenChange={(open) => !open && setCatDialog(null)}
        title={catDialog?.id ? 'Edit Category' : 'Create Category'}
        description="Select how inventory and sales behave for items inside this category."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCatDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" form="catalog-cat-form" loading={savingCat}>
              {catDialog?.id ? 'Save Changes' : 'Create Category'}
            </Button>
          </div>
        }
      >
        {catDialog ? (
          <form id="catalog-cat-form" onSubmit={handleSaveCategory} className="space-y-4">
            <FormField label="Category Name" htmlFor="cat_name" required>
              <Input
                id="cat_name"
                value={catDialog.name}
                onChange={(e) =>
                  setCatDialog((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                }
                required
              />
            </FormField>

            <FormField label="Stock Mode" htmlFor="cat_stock_mode" required>
              <Select
                id="cat_stock_mode"
                value={catDialog.stock_mode}
                onChange={(e) =>
                  setCatDialog((prev) =>
                    prev ? { ...prev, stock_mode: e.target.value as StockMode } : prev,
                  )
                }
              >
                <option value="standard">Standard (deduct stock on sale)</option>
                <option value="meter">Meter (machine counter — sale adds to count)</option>
              </Select>
            </FormField>

            <div className="bg-surface rounded-ds-md border border-hairline p-3 text-small text-ink-secondary">
              {catDialog.stock_mode === 'meter' ? (
                <span>
                  <strong className="text-ink-primary">Meter items</strong> represent vending
                  counters. Recording a sale <strong className="text-ink-primary">increases</strong>{' '}
                  the running meter reading instead of subtracting stock.
                </span>
              ) : (
                <span>
                  <strong className="text-ink-primary">Standard items</strong> deduct quantity from
                  stock on every sale and block sales that exceed available canteen stock.
                </span>
              )}
            </div>

            <FormField label="Description" htmlFor="cat_desc">
              <Input
                id="cat_desc"
                value={catDialog.description}
                onChange={(e) =>
                  setCatDialog((prev) => (prev ? { ...prev, description: e.target.value } : prev))
                }
              />
            </FormField>

            <div className="flex items-center justify-between rounded-ds-md border border-hairline px-3 py-2.5">
              <span className="text-body font-medium text-ink-primary">Category Active</span>
              <Switch
                checked={catDialog.is_active}
                onCheckedChange={(checked) =>
                  setCatDialog((prev) => (prev ? { ...prev, is_active: checked } : prev))
                }
              />
            </div>

            {catError ? <p className="text-small text-status-danger-text">{catError}</p> : null}
          </form>
        ) : null}
      </Drawer>

      {/* Unit Drawer */}
      <Drawer
        open={Boolean(unitDialog)}
        onOpenChange={(open) => !open && setUnitDialog(null)}
        title={unitDialog?.id ? 'Edit Unit' : 'Create Unit'}
        description="Define measurement units for catalog items."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setUnitDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" form="catalog-unit-form" loading={savingUnit}>
              {unitDialog?.id ? 'Save Changes' : 'Create Unit'}
            </Button>
          </div>
        }
      >
        {unitDialog ? (
          <form id="catalog-unit-form" onSubmit={handleSaveUnit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Unit Name" htmlFor="unit_name" required>
                <Input
                  id="unit_name"
                  placeholder="e.g. Cup"
                  value={unitDialog.name}
                  onChange={(e) =>
                    setUnitDialog((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                  }
                  required
                />
              </FormField>

              <FormField label="Abbreviation" htmlFor="unit_abbr" required>
                <Input
                  id="unit_abbr"
                  placeholder="e.g. cup"
                  value={unitDialog.abbreviation}
                  onChange={(e) =>
                    setUnitDialog((prev) =>
                      prev ? { ...prev, abbreviation: e.target.value } : prev,
                    )
                  }
                  required
                />
              </FormField>
            </div>

            <FormField label="Description" htmlFor="unit_desc">
              <Input
                id="unit_desc"
                value={unitDialog.description}
                onChange={(e) =>
                  setUnitDialog((prev) => (prev ? { ...prev, description: e.target.value } : prev))
                }
              />
            </FormField>

            <div className="flex items-center justify-between rounded-ds-md border border-hairline px-3 py-2.5">
              <span className="text-body font-medium text-ink-primary">Unit Active</span>
              <Switch
                checked={unitDialog.is_active}
                onCheckedChange={(checked) =>
                  setUnitDialog((prev) => (prev ? { ...prev, is_active: checked } : prev))
                }
              />
            </div>

            {unitError ? <p className="text-small text-status-danger-text">{unitError}</p> : null}
          </form>
        ) : null}
      </Drawer>
    </div>
  );
}
