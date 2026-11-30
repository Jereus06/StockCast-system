import { useMemo, type ReactNode } from "react";
import { ChevronDown, Layers3 } from "lucide-react";
import { PaginatedList } from "@/components/paginated-list";

export function CategoryList<T>({
  items,
  categoryFor,
  children,
  resetKey = "",
  label = "Product categories",
  itemLabel = "items",
}: {
  items: readonly T[];
  categoryFor: (item: T) => string | undefined;
  children: (items: T[], category: string) => ReactNode;
  resetKey?: string;
  label?: string;
  itemLabel?: string;
}) {
  const groups = useMemo(() => {
    const byCategory = new Map<string, { key: string; name: string; items: T[] }>();
    for (const item of items) {
      const name = categoryFor(item)?.trim() || "Uncategorized";
      const key = name.toLocaleLowerCase();
      const group = byCategory.get(key);
      if (group) group.items.push(item);
      else byCategory.set(key, { key, name, items: [item] });
    }
    return [...byCategory.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
  }, [items, categoryFor]);
  return (
    <PaginatedList items={groups} pageSize={10} resetKey={resetKey} itemLabel="categories">
      {(visibleGroups) => (
        <div
          className="record-scroll catalog-scroll grid gap-3"
          tabIndex={0}
          role="region"
          aria-label={label}
        >
          {visibleGroups.map((group) => (
            <details
              key={group.key}
              className="group/category overflow-hidden rounded-2xl border border-border bg-surface transition-colors open:border-primary/25"
            >
              <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl p-4 transition-colors hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-primary group-open/category:rounded-b-none group-open/category:bg-ink group-open/category:text-primary-foreground group-open/category:hover:bg-ink group-open/category:focus-visible:outline-white/80 sm:gap-4 sm:px-5 [&::-webkit-details-marker]:hidden">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary group-open/category:bg-white/10 group-open/category:text-[#ffb27d]">
                  <Layers3 className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 font-display text-lg font-medium break-words sm:text-xl">
                  {group.name}
                </span>
                <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted group-open/category:bg-white/15 group-open/category:text-white/90">
                  {group.items.length}{" "}
                  {group.items.length === 1 ? itemLabel.replace(/s$/, "") : itemLabel}
                </span>
                <ChevronDown
                  className="size-4 shrink-0 transition-transform group-open/category:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </summary>
              <div className="bg-primary/[0.025] p-3 sm:p-4">
                <PaginatedList
                  items={group.items}
                  pageSize={10}
                  resetKey={resetKey}
                  itemLabel={itemLabel}
                >
                  {(pageItems) => children(pageItems, group.name)}
                </PaginatedList>
              </div>
            </details>
          ))}
        </div>
      )}
    </PaginatedList>
  );
}
