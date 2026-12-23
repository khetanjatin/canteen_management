'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PaginationMeta } from '@/lib/pagination';

export function PaginationControls({
  pagination,
  loading = false,
  onPageChange,
}: {
  pagination: PaginationMeta;
  loading?: boolean;
  onPageChange: (nextPage: number) => void;
}) {
  const startRow = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const endRow = Math.min(pagination.total, pagination.page * pagination.pageSize);

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-hairline pt-3.5 text-small sm:flex-row">
      <div className="text-ink-secondary tabular-nums">
        Showing <strong className="font-semibold text-ink-primary">{startRow}</strong>–
        <strong className="font-semibold text-ink-primary">{endRow}</strong> of{' '}
        <strong className="font-semibold text-ink-primary">{pagination.total}</strong> records
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading || pagination.page <= 1}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          <span>Previous</span>
        </Button>

        <span className="px-2 text-small tabular-nums text-ink-secondary">
          Page <strong className="font-semibold text-ink-primary">{pagination.page}</strong> of{' '}
          <strong className="font-semibold text-ink-primary">{pagination.totalPages}</strong>
        </span>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading || pagination.page >= pagination.totalPages}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          <span>Next</span>
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
