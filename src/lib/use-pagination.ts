import { useState } from "react";

/** Filter changes start at page one; removals keep the current page in range. */
export function usePagination<T>(
  items: readonly T[],
  { pageSize = 20, resetKey = "" }: { pageSize?: number; resetKey?: string } = {},
) {
  const size = Number.isFinite(pageSize) ? Math.max(1, Math.floor(pageSize)) : 20;
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  const [selection, setSelection] = useState({ key: resetKey, page: 0 });
  const page = selection.key === resetKey ? Math.min(selection.page, totalPages - 1) : 0;
  if (selection.key !== resetKey || selection.page !== page) {
    setSelection({ key: resetKey, page });
  }
  return {
    items: items.slice(page * size, (page + 1) * size),
    page,
    pageSize: size,
    totalPages,
    totalItems: items.length,
    start: items.length ? page * size + 1 : 0,
    end: Math.min((page + 1) * size, items.length),
    setPage: (next: number) =>
      setSelection({
        key: resetKey,
        page: Number.isFinite(next) ? Math.max(0, Math.min(Math.floor(next), totalPages - 1)) : 0,
      }),
  };
}
