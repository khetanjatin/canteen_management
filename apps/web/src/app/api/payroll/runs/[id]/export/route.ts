import { NextResponse } from 'next/server';
import { UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { buildPayrollMonthSummaryXlsxBuffer } from '@/lib/payroll/export';
import { sanitizeFilenameSlug } from '@/lib/payroll/helpers';
import type { PayrollRunDetails } from '@/lib/payroll/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid payroll run id' }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc('get_payroll_run_details', { p_run_id: id });
  if (error || !data) {
    return NextResponse.json({ error: error?.message ?? 'Payroll run not found' }, { status: 404 });
  }

  const details = data as unknown as PayrollRunDetails;
  const buffer = await buildPayrollMonthSummaryXlsxBuffer(details);
  const monthYm = details.run.month.slice(0, 7);
  const scopeSlug = sanitizeFilenameSlug(details.run.canteen_name);
  const fileName = `payroll-summary-${monthYm}-${scopeSlug}.xlsx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
