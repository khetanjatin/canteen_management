export interface PaginationQuery {
  page: number;
  pageSize: number;
  from: number;
  to: number;
  q: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function parsePositiveInt(raw: string | null | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return parsed;
}

export function sanitizeSearchTerm(raw: string | null | undefined): string {
  if (!raw) {
    return '';
  }
  // Strip PostgREST filter syntax characters so .or(ilike) stays safe
  return raw
    .trim()
    .slice(0, 80)
    .replace(/[%_,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parsePaginationParams(
  params: {
    get: (name: string) => string | null;
  },
  defaultPageSize = 10,
  maxPageSize = 50,
): PaginationQuery {
  const page = parsePositiveInt(params.get('page'), 1);
  const rawSize = parsePositiveInt(params.get('pageSize'), defaultPageSize);
  const pageSize = Math.min(Math.max(rawSize, 1), maxPageSize);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const q = sanitizeSearchTerm(params.get('q'));

  return { page, pageSize, from, to, q };
}

export function buildPaginationMeta(page: number, pageSize: number, total: number): PaginationMeta {
  const safeTotal = Math.max(0, total);
  const totalPages = Math.max(1, Math.ceil(safeTotal / pageSize));
  return {
    page: Math.min(page, totalPages),
    pageSize,
    total: safeTotal,
    totalPages,
  };
}
