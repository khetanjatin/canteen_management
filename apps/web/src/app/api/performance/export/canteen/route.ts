import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { sanitizeFilenameSlug } from '@/lib/payroll/helpers';
import {
  buildCanteenPerformancePdfBuffer,
  buildCanteenPerformanceXlsxBuffer,
} from '@/lib/performance/export';
import { loadPerformanceModuleData } from '@/lib/performance/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/performance');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const format = url.searchParams.get('format') === 'xlsx' ? 'xlsx' : 'pdf';
    const data = await loadPerformanceModuleData(auth.supabase, url.searchParams);

    const scopeName =
      data.filters.canteenId === 'all'
        ? 'all-canteens'
        : (data.canteens.find((c) => c.id === data.filters.canteenId)?.name ?? 'canteen');
    const fileStem = `canteen-performance-${sanitizeFilenameSlug(scopeName)}-${data.filters.month.slice(0, 7)}`;

    if (format === 'xlsx') {
      const buf = await buildCanteenPerformanceXlsxBuffer(data);
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${fileStem}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const pdf = await buildCanteenPerformancePdfBuffer(data);
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileStem}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed exporting canteen performance report' },
      { status: 500 },
    );
  }
}
