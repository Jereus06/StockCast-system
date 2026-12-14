import { useEffect, useMemo, useState } from "react";
import { Bell, PackageMinus, ShoppingBag } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useForecast } from "@/components/forecast-context";
import { PaginatedList } from "@/components/paginated-list";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { buildLowStockAlerts } from "@/lib/inventory/low-stock";
import { peso, quantity } from "@/lib/format";
import { useAppStore } from "@/lib/store";
import type { Sale } from "@/lib/types";

type SaleNotice = { sale: Sale; name: string; unit: string; read: boolean };

export function NotificationBell() {
  const session = useAppStore((state) => state.session);
  const mode = useAppStore((state) => state.dataMode);
  // A different account starts a new inbox, including on the same business.
  return (
    <NotificationInbox
      key={`${mode}:${session?.businessId ?? "demo"}:${session?.userId ?? "demo"}`}
    />
  );
}

function NotificationInbox() {
  const products = useAppStore((state) => state.products);
  const mode = useAppStore((state) => state.dataMode);
  const origin = useAppStore((state) => state.dataOrigin);
  const { rows, expired, error } = useForecast();
  const [open, setOpen] = useState(false);
  const [sales, setSales] = useState<SaleNotice[]>([]);
  const [readStock, setReadStock] = useState<Set<string>>(() => new Set());
  const alerts = useMemo(
    () => buildLowStockAlerts(products, rows, expired),
    [products, rows, expired],
  );
  const alertKeys = useMemo(
    () => new Set(alerts.map((alert) => `${alert.product.id}:${alert.status}`)),
    [alerts],
  );

  useEffect(() => {
    const initial = useAppStore.getState();
    let initialized = initial.dataMode === "browser-demo" || initial.apiStatus === "ready";
    // Keep every seen ID for this session, even when the visible inbox is trimmed.
    const seen = new Set(initialized ? initial.sales.map((sale) => sale.id) : []);
    return useAppStore.subscribe((state, previous) => {
      if (state.session !== initial.session || state.dataMode !== initial.dataMode) return;
      if (state.dataMode === "api" && state.apiStatus !== "ready") return;
      if (!initialized) {
        state.sales.forEach((sale) => seen.add(sale.id));
        initialized = true;
        return;
      }
      if (state.sales === previous.sales) return;
      const catalog = new Map(state.products.map((product) => [product.id, product]));
      const incoming: SaleNotice[] = [];
      const currentIds = new Set(state.sales.map((sale) => sale.id));
      for (const sale of state.sales) {
        if (!seen.has(sale.id) && sale.source === "manual") {
          const product = catalog.get(sale.productId);
          incoming.push({
            sale,
            name: product?.name ?? "Product",
            unit: product?.unit ?? "",
            read: false,
          });
        }
        seen.add(sale.id);
      }
      setSales((current) =>
        [...incoming, ...current.filter((notice) => currentIds.has(notice.sale.id))].slice(0, 100),
      );
    });
  }, []);

  useEffect(() => {
    // An alert that resolves may notify again if stock subsequently becomes low.
    // Do not forget read status during a failed forecast refresh.
    if (error) return;
    setReadStock((current) => {
      const retained = new Set([...current].filter((key) => alertKeys.has(key)));
      return retained.size === current.size ? current : retained;
    });
  }, [alertKeys, error]);

  const unread =
    sales.filter((notice) => !notice.read).length +
    alerts.filter((alert) => !readStock.has(`${alert.product.id}:${alert.status}`)).length;
  function markAllRead() {
    setSales((current) => current.map((notice) => ({ ...notice, read: true })));
    setReadStock(new Set(alertKeys));
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="default"
          className="relative size-11 px-0"
          aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
          title="Notifications"
        >
          <Bell aria-hidden="true" />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-1.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white ring-2 ring-surface-2"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Notifications</DialogTitle>
          <DialogDescription>
            Sales recorded while this page is open, plus current stock alerts. Updates appear when
            store records refresh.
          </DialogDescription>
        </DialogHeader>
        {(mode === "browser-demo" || origin === "demo") && (
          <p className="mb-3 text-xs text-muted">Demo store · Test records</p>
        )}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted" role="status">
            {unread ? `${unread} unread` : "All caught up"}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!unread}
            onClick={markAllRead}
          >
            Mark all read
          </Button>
        </div>
        {error && (
          <p role="status" className="mb-3 text-xs text-warning">
            Store updates could not be refreshed. Showing the latest available records.
          </p>
        )}
        <section aria-label="Sale notifications" className="mb-5">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <ShoppingBag className="size-4" aria-hidden="true" /> Sales recorded
          </h3>
          <p className="mb-3 text-xs text-muted">
            Up to 100 recent sale notices while this page is open. Sales added by CSV import do not appear here.
          </p>
          {sales.length ? (
            <PaginatedList items={sales} pageSize={5} itemLabel="sale notifications">
              {(pageSales) => (
                <ul
                  className="record-scroll grid gap-2"
                  tabIndex={0}
                  aria-label="Newly recorded sales"
                >
                  {pageSales.map((notice) => (
                    <li
                      key={notice.sale.id}
                      className={`rounded-xl border p-3 text-sm ${notice.read ? "border-border" : "border-primary/30 bg-primary/5"}`}
                    >
                      <p className="font-medium">
                        {notice.name}{" "}
                        {!notice.read && <span className="text-xs text-primary">· Unread</span>}
                      </p>
                      <p className="mt-1 text-muted">
                        {quantity(notice.sale.qty)} {notice.unit} sold · Sale date{" "}
                        {notice.sale.date}
                      </p>
                      {notice.sale.salesAmount != null && (
                        <p className="mt-1">{peso(notice.sale.salesAmount)}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </PaginatedList>
          ) : (
            <p className="rounded-xl bg-surface-2 p-3 text-sm text-muted">
              New sales recorded by you or your team will appear here.
            </p>
          )}
        </section>
        <section aria-label="Stock notifications">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <PackageMinus className="size-4" aria-hidden="true" /> Stock needs attention
          </h3>
          {alerts.length ? (
            <PaginatedList items={alerts} pageSize={5} itemLabel="stock alerts">
              {(pageAlerts) => (
                <ul
                  className="record-scroll grid gap-2"
                  tabIndex={0}
                  aria-label="Current stock alerts"
                >
                  {pageAlerts.map((alert) => (
                    <li
                      key={alert.product.id}
                      className="rounded-xl border border-border p-3 text-sm"
                    >
                      <p className="font-medium">
                        {alert.product.name}{" "}
                        {!readStock.has(`${alert.product.id}:${alert.status}`) && (
                          <span className="text-xs text-primary">· Unread</span>
                        )}
                      </p>
                      <p
                        className={`mt-1 ${alert.status === "stockout" ? "text-danger" : "text-warning"}`}
                      >
                        {alert.status === "stockout" ? "Out of stock" : "Low stock"} ·{" "}
                        {quantity(alert.product.currentStock)} {alert.product.unit} in stock
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        {alert.thresholdSource === "reorder_point"
                          ? "Stock level for ordering more"
                          : "Minimum stock to keep"}
                        : {quantity(alert.threshold)} {alert.product.unit}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </PaginatedList>
          ) : (
            <p className="rounded-xl bg-surface-2 p-3 text-sm text-muted">
              No current stock alerts.
            </p>
          )}
        </section>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/inventory" onClick={() => setOpen(false)}>
            Open Inventory
          </Link>
        </Button>
      </DialogContent>
    </Dialog>
  );
}
