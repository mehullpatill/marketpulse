import { useState } from 'react';

/**
 * Sticky opaque toolbar container for searchable/filterable CRM list pages.
 * Attaches below the mobile header (top-16) and at viewport top on desktop (lg:top-0)
 * without clipping dropdowns or causing nested scrolling.
 */
export function ListToolbar({
  children,
  secondaryFilters = null,
  secondaryActiveCount = 0,
  hasActiveFilters = false,
  onResetFilters = null,
  toolbarLabel = 'List filters',
}) {
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  return (
    <section
      aria-label={toolbarLabel}
      className="sticky top-16 z-10 -mx-4 bg-slate-50 px-4 py-1.5 sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-8 lg:px-8"
    >
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3.5">
        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-end md:gap-3">
          <div className="min-w-0 flex-1">{children}</div>

          {(secondaryFilters || (hasActiveFilters && onResetFilters)) && (
            <div className="flex flex-wrap items-center gap-2 md:self-end">
              {secondaryFilters && (
                <button
                  type="button"
                  onClick={() => setFiltersExpanded((prev) => !prev)}
                  aria-expanded={filtersExpanded}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 md:hidden"
                >
                  <span>{filtersExpanded ? 'Hide filters' : 'Filters'}</span>
                  {secondaryActiveCount > 0 && (
                    <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      {secondaryActiveCount}
                    </span>
                  )}
                </button>
              )}

              {hasActiveFilters && onResetFilters && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:px-3 sm:py-2"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </div>

        {secondaryFilters && (
          <div
            className={`${
              filtersExpanded ? 'mt-3 block' : 'hidden md:mt-3 md:block'
            } border-t border-slate-100 pt-3`}
          >
            {secondaryFilters}
          </div>
        )}
      </div>
    </section>
  );
}
