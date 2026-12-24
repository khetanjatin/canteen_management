import { notFound } from 'next/navigation';
import { requireSessionProfile } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { createServerDbClient } from '@/lib/db/server';
import { parseSalesFilters, querySalesWorkspace } from './sales';
import { loadWorkspaceClockContext, resolveWorkspaceCanteen } from './server-time';
import { parseStockFilters, queryStockWorkspace } from './stock';
import { parseSuppliesFilters, querySuppliesWorkspace } from './supplies';

function toUrlSearchParams(raw: Record<string, string | string[] | undefined>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') {
      params.set(key, value);
    }
  }
  return params;
}

export async function loadStockPageData(
  rawSearchParams: Record<string, string | string[] | undefined>,
  explicitCanteenId?: string,
) {
  const urlParams = toUrlSearchParams(rawSearchParams);
  const targetCanteenId = explicitCanteenId ?? urlParams.get('canteenId');
  await requireSessionProfile(
    WEB_PORTAL_ROLES,
    explicitCanteenId ? `/canteens/${explicitCanteenId}/stock` : '/stock',
  );

  const db = await createServerDbClient();
  const [{ canteens, selectedCanteen }, clock] = await Promise.all([
    resolveWorkspaceCanteen(db, targetCanteenId),
    loadWorkspaceClockContext(db),
  ]);

  if (!selectedCanteen || (explicitCanteenId && selectedCanteen.id !== explicitCanteenId)) {
    notFound();
  }

  return queryStockWorkspace(
    db,
    selectedCanteen,
    canteens,
    parseStockFilters(urlParams, clock),
    clock,
  );
}

export async function loadSuppliesPageData(
  rawSearchParams: Record<string, string | string[] | undefined>,
  explicitCanteenId?: string,
) {
  const urlParams = toUrlSearchParams(rawSearchParams);
  const targetCanteenId = explicitCanteenId ?? urlParams.get('canteenId');
  await requireSessionProfile(
    WEB_PORTAL_ROLES,
    explicitCanteenId ? `/canteens/${explicitCanteenId}/supplies` : '/supplies',
  );

  const db = await createServerDbClient();
  const [{ canteens, selectedCanteen }, clock] = await Promise.all([
    resolveWorkspaceCanteen(db, targetCanteenId),
    loadWorkspaceClockContext(db),
  ]);

  if (!selectedCanteen || (explicitCanteenId && selectedCanteen.id !== explicitCanteenId)) {
    notFound();
  }

  return querySuppliesWorkspace(
    db,
    selectedCanteen,
    canteens,
    parseSuppliesFilters(urlParams, clock, selectedCanteen.type),
    clock,
  );
}

export async function loadSalesPageData(
  rawSearchParams: Record<string, string | string[] | undefined>,
  explicitCanteenId?: string,
) {
  const urlParams = toUrlSearchParams(rawSearchParams);
  const targetCanteenId = explicitCanteenId ?? urlParams.get('canteenId');
  await requireSessionProfile(
    WEB_PORTAL_ROLES,
    explicitCanteenId ? `/canteens/${explicitCanteenId}/sales` : '/sales',
  );

  const db = await createServerDbClient();
  const [{ canteens, selectedCanteen }, clock] = await Promise.all([
    resolveWorkspaceCanteen(db, targetCanteenId),
    loadWorkspaceClockContext(db),
  ]);

  if (!selectedCanteen || (explicitCanteenId && selectedCanteen.id !== explicitCanteenId)) {
    notFound();
  }

  return querySalesWorkspace(
    db,
    selectedCanteen,
    canteens,
    parseSalesFilters(urlParams, clock),
    clock,
  );
}
