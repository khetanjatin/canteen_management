import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { sanitizeFilenameSlug } from '@/lib/payroll/helpers';
import {
  buildStaffPerformancePdfBuffer,
  buildStaffPerformanceXlsxBuffer,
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

    if (!data.selectedStaffProfile) {
      return NextResponse.json({ error: 'Staff member not found' }, { status: 404 });
    }

    const empSlug = sanitizeFilenameSlug(
      `${data.selectedStaffProfile.employee_code}-${data.selectedStaffProfile.staff_name}`,
    );
    const fileStem = `staff-performance-${empSlug}-${data.filters.month.slice(0, 7)}`;

    if (format === 'xlsx') {
      const buf = await buildStaffPerformanceXlsxBuffer(data);
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${fileStem}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const pdf = await buildStaffPerformancePdfBuffer(data);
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
      { error: err instanceof Error ? err.message : 'Failed exporting staff performance report' },
      { status: 500 },
    );
  }
}
