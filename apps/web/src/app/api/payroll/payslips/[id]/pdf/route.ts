import { NextResponse } from 'next/server';
import { UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { buildPayslipPdfBuffer } from '@/lib/payroll/export';
import { sanitizeFilenameSlug } from '@/lib/payroll/helpers';
import type { PayslipDetailPayload } from '@/lib/payroll/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid payslip id' }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc('get_payslip_detail', { p_payslip_id: id });
  if (error || !data) {
    return NextResponse.json({ error: error?.message ?? 'Payslip not found' }, { status: 404 });
  }

  const detail = data as unknown as PayslipDetailPayload;
  const pdfBuffer = await buildPayslipPdfBuffer(detail);
  const monthYm = detail.run.month.slice(0, 7);
  const empSlug = sanitizeFilenameSlug(`${detail.staff.employee_code}-${detail.staff.name}`);
  const fileName = `payslip-${monthYm}-${empSlug}.pdf`;

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
