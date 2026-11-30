import { useEffect, useRef, type ReactNode } from "react";
import { Pagination } from "@/components/ui/pagination";
import { usePagination } from "@/lib/use-pagination";

/** Only presentation is paginated. Callers keep totals and charts on the complete data. */
export function PaginatedList<T>({
  items,
  children,
  pageSize = 20,
  resetKey = "",
  itemLabel = "records",
}: {
  items: readonly T[];
  children: (items: T[]) => ReactNode;
  pageSize?: number;
  resetKey?: string;
  itemLabel?: string;
}) {
  const pagination = usePagination(items, { pageSize, resetKey });
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    container.current
      ?.querySelectorAll<HTMLElement>(".record-scroll, [data-page-scroll]")
      .forEach((element) => {
        element.scrollTop = 0;
      });
  }, [pagination.page, resetKey]);
  return (
    <div className="min-w-0" ref={container}>
      {children(pagination.items)}
      <Pagination {...pagination} onPageChange={pagination.setPage} itemLabel={itemLabel} />
    </div>
  );
}
