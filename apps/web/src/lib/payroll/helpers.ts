export type PayrollSectionTab = 'runs' | 'structures' | 'advances' | 'statutory';

export function parsePayrollTab(raw: string | null | undefined): PayrollSectionTab {
  if (raw === 'structures' || raw === 'advances' || raw === 'statutory') {
    return raw;
  }
  return 'runs';
}

export function normalizeMonthFirstDay(
  raw: string | null | undefined,
  fallbackBusinessDate: string,
): string {
  if (raw && /^\d{4}-\d{2}-01$/.test(raw)) {
    return raw;
  }
  if (raw && /^\d{4}-\d{2}$/.test(raw)) {
    return `${raw}-01`;
  }
  return `${fallbackBusinessDate.slice(0, 7)}-01`;
}

export function formatMonthLabel(monthDate: string): string {
  const [yStr, mStr] = monthDate.slice(0, 7).split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return monthDate;
  }
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function formatInr(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) {
    return '₹0.00';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatPdfInr(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) {
    return 'Rs. 0.00';
  }
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function sanitizeFilenameSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'payroll'
  );
}
