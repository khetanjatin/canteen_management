import { CatalogPanel } from '@/components/catalog/catalog-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import {
  parseCatalogCategoryFilters,
  parseCatalogItemFilters,
  parseCatalogTab,
  parseCatalogUnitFilters,
  queryCatalogCategories,
  queryCatalogItems,
  queryCatalogOptions,
  queryCatalogUnits,
} from '@/lib/master-data/catalog';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireSessionProfile(WEB_PORTAL_ROLES, '/catalog');
  const rawParams = await searchParams;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string') {
      urlParams.set(key, value);
    }
  }

  const activeTab = parseCatalogTab(urlParams.get('tab'));
  const emptyParams = new URLSearchParams();

  const supabase = await createSupabaseServerClient();
  const [options, itemsData, categoriesData, unitsData] = await Promise.all([
    queryCatalogOptions(supabase),
    queryCatalogItems(
      supabase,
      parseCatalogItemFilters(activeTab === 'items' ? urlParams : emptyParams),
    ),
    queryCatalogCategories(
      supabase,
      parseCatalogCategoryFilters(activeTab === 'categories' ? urlParams : emptyParams),
    ),
    queryCatalogUnits(
      supabase,
      parseCatalogUnitFilters(activeTab === 'units' ? urlParams : emptyParams),
    ),
  ]);

  return (
    <CatalogPanel
      initialData={{
        activeTab,
        itemsData,
        categoriesData,
        unitsData,
        categoryOptions: options.categoryOptions,
        unitOptions: options.unitOptions,
      }}
    />
  );
}
