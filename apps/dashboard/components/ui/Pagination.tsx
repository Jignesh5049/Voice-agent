import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems: number;
  itemsPerPage: number;
  className?: string;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  onPageChange,
  totalItems,
  itemsPerPage,
  className,
}) => {
  if (totalPages <= 1) return null;

  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, totalItems);

  return (
    <div
      className={cn(
        'flex items-center justify-between border-t border-[var(--brand-border)] px-4 py-2.5 bg-[var(--brand-surface)] sm:px-5 rounded-b-xl',
        className,
      )}
    >
      <div className="flex flex-1 justify-between sm:hidden">
        <button
          disabled={currentPage === 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="inline-flex items-center rounded-lg border border-[var(--brand-border)] bg-[var(--brand-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--brand-text)] hover:bg-[var(--brand-bg)] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Previous
        </button>
        <button
          disabled={currentPage === totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="ml-3 inline-flex items-center rounded-lg border border-[var(--brand-border)] bg-[var(--brand-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--brand-text)] hover:bg-[var(--brand-bg)] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Next
        </button>
      </div>
      <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
        <p className="text-xs text-[var(--brand-text-muted)] tabular-nums">
          Showing <span className="font-medium text-[var(--brand-text)]">{startItem}</span> to{' '}
          <span className="font-medium text-[var(--brand-text)]">{endItem}</span> of{' '}
          <span className="font-medium text-[var(--brand-text)]">{totalItems}</span> results
        </p>
        <nav className="isolate inline-flex -space-x-px rounded-lg overflow-hidden border border-[var(--brand-border)]" aria-label="Pagination">
          <button
            disabled={currentPage === 1}
            onClick={() => onPageChange(currentPage - 1)}
            className="inline-flex items-center px-2.5 py-1.5 text-[var(--brand-text-muted)] bg-[var(--brand-surface)] hover:bg-[var(--brand-bg)] disabled:opacity-40 disabled:cursor-not-allowed border-r border-[var(--brand-border)] cursor-pointer"
          >
            <span className="sr-only">Previous</span>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          {Array.from({ length: totalPages }).map((_, idx) => {
            const pageNum = idx + 1;
            const isCurrent = pageNum === currentPage;

            return (
              <button
                key={pageNum}
                onClick={() => onPageChange(pageNum)}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center px-3 py-1.5 text-xs font-medium tabular-nums border-r last:border-r-0 border-[var(--brand-border)] cursor-pointer transition-colors',
                  isCurrent
                    ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                    : 'bg-[var(--brand-surface)] text-[var(--brand-text)] hover:bg-[var(--brand-bg)]',
                )}
              >
                {pageNum}
              </button>
            );
          })}

          <button
            disabled={currentPage === totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            className="inline-flex items-center px-2.5 py-1.5 text-[var(--brand-text-muted)] bg-[var(--brand-surface)] hover:bg-[var(--brand-bg)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <span className="sr-only">Next</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      </div>
    </div>
  );
};
