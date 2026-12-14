import type { ReactNode } from "react";
import { PaginatedList } from "@/components/paginated-list";

/** Keep screen pages short while printing every row that matches the report filters. */
export function ReportList<T>({
  items,
  children,
  pageSize,
  resetKey,
  itemLabel,
}: {
  items: readonly T[];
  children: (items: T[]) => ReactNode;
  pageSize?: number;
  resetKey?: string;
  itemLabel?: string;
}) {
  return (
    <>
      <div className="report-screen-only">
        <PaginatedList items={items} pageSize={pageSize} resetKey={resetKey} itemLabel={itemLabel}>
          {children}
        </PaginatedList>
      </div>
      <div className="report-print-only">{children([...items])}</div>
    </>
  );
}
