import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { num } from "@/lib/format";

export function Pagination({
  page,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = "records",
}: {
  page: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}) {
  if (!totalItems) return null;
  const lastPage = Math.max(0, Math.ceil(totalItems / pageSize) - 1);
  return (
    <nav
      aria-label={`${itemLabel} pages`}
      className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-1 py-3 text-xs"
    >
      <p className="text-muted" aria-live="polite" aria-atomic="true">
        {num(page * pageSize + 1)}–{num(Math.min((page + 1) * pageSize, totalItems))} of{" "}
        {num(totalItems)} {itemLabel}
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page === 0}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
          Previous
        </Button>
        <Button
          type="button"
          variant="default"
          size="sm"
          disabled={page >= lastPage}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
