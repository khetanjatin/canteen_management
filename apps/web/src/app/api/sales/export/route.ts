import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { loadFilteredSalesDataset, parseSalesFilters } from '@/lib/workspace/sales';
import {
  buildSalesExportRows,
  buildSalesXlsxBuffer,
  formatSalesCsv,
} from '@/lib/workspace/sales-export';
import { loadWorkspaceClockContext, resolveWorkspaceCanteen } from '@/lib/workspace/server-time';

function sanitizeFilenameSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'canteen'
  );
}

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/sales');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const format = url.searchParams.get('format') === 'xlsx' ? 'xlsx' : 'csv';

    const [{ selectedCanteen }, clock] = await Promise.all([
      resolveWorkspaceCanteen(auth.supabase, url.searchParams.get('canteenId')),
      loadWorkspaceClockContext(auth.supabase),
    ]);

    if (!selectedCanteen) {
      return NextResponse.json({ error: 'Canteen not found' }, { status: 404 });
    }

    const filters = parseSalesFilters(url.searchParams, clock);
    const { filteredSales, summary } = await loadFilteredSalesDataset(
      auth.supabase,
      selectedCanteen,
      filters,
    );

    const rows = buildSalesExportRows(filteredSales);
    const meta = {
      canteenName: selectedCanteen.name,
      from: filters.from,
      to: filters.to,
      serverBusinessDate: clock.businessDate,
    };
    const fileStem = `sales-${sanitizeFilenameSlug(selectedCanteen.name)}-${filters.from}-to-${filters.to}`;

    if (format === 'xlsx') {
      const buffer = await buildSalesXlsxBuffer(rows, summary, meta);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${fileStem}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const csv = formatSalesCsv(rows, summary, meta);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fileStem}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed exporting sales report' },
      { status: 500 },
    );
  }
}
