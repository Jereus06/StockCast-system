import { PaginatedList } from "@/components/paginated-list";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { DemandEvidence } from "@/components/demand-evidence";
import { ForecastEvidenceBadge } from "@/components/forecast-evidence-badge";
import { useForecast } from "@/components/forecast-context";
import { ReceiveStockDialog } from "@/components/receive-stock-dialog";
import { StatusBadge } from "@/components/status-badge";
import { TrainingBanner } from "@/components/training-banner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { num } from "@/lib/format";
import { forecastRefreshAdvice } from "@/lib/forecast-schedule";
import { usePermissions } from "@/lib/permissions";
import { useAppStore } from "@/lib/store";
import type { SessionUser } from "@/lib/api";
import type { ProductForecast, ReorderRow } from "@/lib/types";

export const Route = createFileRoute("/restock")({ component: RestockPage });

function hasCurrentDemand(row: ReorderRow): boolean {
  return (
    row.demandAvailable !== false &&
    !row.forecastExpired &&
    Number.isFinite(row.dailyDemand) &&
    row.dailyDemand >= 0
  );
}

function RestockPage() {
  const { rows, result, schedule } = useForecast();
  const mode = useAppStore((state) => state.dataMode);
  const catalog = useAppStore((state) => state.products);
  const session = useAppStore((state) => state.session);
  const products = useMemo(
    () => catalog.filter((product) => product.isActive !== false),
    [catalog],
  );
  const { canReceiveStock, canRefreshForecast, canManageProducts } = usePermissions();
  const refreshAdvice = forecastRefreshAdvice(mode, canRefreshForecast, schedule);
  const [deliverySelection, setDeliverySelection] = useState<{
    row: ReorderRow;
    session: SessionUser | null;
  } | null>(null);
  const selected =
    deliverySelection?.session === session
      ? (rows.find((row) => row.product.id === deliverySelection.row.product.id) ??
        deliverySelection.row)
      : null;
  const [open, setOpen] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const ready = Boolean(result);
  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase();
    if (!query) return products;
    return products.filter((product) =>
      `${product.name} ${product.sku}`.toLowerCase().includes(query),
    );
  }, [productSearch, products]);
  const filteredProductIds = useMemo(
    () => new Set(filteredProducts.map((product) => product.id)),
    [filteredProducts],
  );
  const filteredRows = useMemo(
    () => rows.filter((row) => filteredProductIds.has(row.product.id)),
    [filteredProductIds, rows],
  );
  const missing = filteredProducts.filter(
    (product) => !filteredRows.some((row) => row.product.id === product.id),
  );

  const groups = useMemo(() => {
    return {
      action: filteredRows.filter(
        (row) => hasCurrentDemand(row) && (row.status === "stockout" || row.status === "reorder"),
      ),
      watch: filteredRows.filter(
        (row) => hasCurrentDemand(row) && row.dailyDemand > 0 && row.status === "watch",
      ),
      healthy: filteredRows.filter(
        (row) => hasCurrentDemand(row) && row.dailyDemand > 0 && row.status === "healthy",
      ),
      zero: filteredRows.filter(
        (row) =>
          hasCurrentDemand(row) &&
          row.dailyDemand === 0 &&
          row.status !== "stockout" &&
          row.status !== "reorder",
      ),
      unavailable: filteredRows.filter((row) => !hasCurrentDemand(row)),
    };
  }, [filteredRows]);

  function openReceive(row: ReorderRow) {
    if (!canReceiveStock || row.product.isActive === false) return;
    setDeliverySelection({ row, session });
    setOpen(true);
  }
  function renderRow(row: ReorderRow) {
    return (
      <RestockCard
        key={row.product.id}
        row={row}
        forecast={result?.byProduct[row.product.id]}
        canReceiveStock={canReceiveStock}
        refreshAdvice={refreshAdvice}
        onReceive={() => openReceive(row)}
      />
    );
  }

  return (
    <div className="page-enter mx-auto flex max-w-6xl flex-col gap-6">
      <header className="page-heading">
        <h1 className="font-display text-3xl font-medium tracking-tight">
          Restock suggestions
        </h1>
        <p className="mt-2 text-sm">
          See which products may need more stock and how much to order. These are suggestions;
          record a delivery only after the stock arrives.
        </p>
        <div className="mt-3 max-w-md">
          <Input
            aria-label="Search restocking products"
            placeholder="Search by product name or code (SKU)"
            value={productSearch}
            onChange={(event) => setProductSearch(event.target.value)}
          />
        </div>
      </header>
      <TrainingBanner />
      {!ready ? (
        <div className="grid gap-3">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : products.length === 0 ? (
        <p className="page-note text-sm text-muted">
          {canManageProducts
            ? "Add products or make existing products active in Inventory to see restock suggestions."
            : "No active products yet. Ask the owner to add products or make existing products active."}
        </p>
      ) : filteredProducts.length === 0 ? (
        <p className="page-note text-sm text-muted">No products match your search.</p>
      ) : (
        <>
          {missing.length > 0 && (
            <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
              <h2 className="font-display text-xl font-medium">Waiting for sales estimates</h2>
              <p className="text-sm text-muted">
                Check these products' sales records and {refreshAdvice}. You can still record
                deliveries in Inventory.
              </p>
              <PaginatedList items={missing} resetKey={productSearch} itemLabel="products">
                {(pageItems) => (
                  <div
                    className="record-scroll space-y-3"
                    tabIndex={0}
                    role="region"
                    aria-label="Products waiting for estimates"
                  >
                    {pageItems.map((product) => (
                      <div key={product.id} className="rounded-xl border border-border p-3">
                        <p className="text-sm font-medium">{product.name}</p>
                        <p className="text-sm text-muted">Product code: {product.sku}</p>
                      </div>
                    ))}
                  </div>
                )}
              </PaginatedList>
            </section>
          )}
          <Section
            resetKey={productSearch}
            title="Order now"
            empty="No products are currently listed for ordering."
          >
            {groups.action.map(renderRow)}
          </Section>
          <Section
            resetKey={productSearch}
            title="Stock watch list"
            empty="No products are getting low on stock."
          >
            {groups.watch.map(renderRow)}
          </Section>
          <Section
            resetKey={productSearch}
            title="Enough stock"
            empty="No products are in this group."
          >
            {groups.healthy.map(renderRow)}
          </Section>
          <Section
            resetKey={productSearch}
            title="No sales expected"
            empty="No products are in this group."
          >
            {groups.zero.map(renderRow)}
          </Section>
          <Section
            resetKey={productSearch}
            title="Sales estimate unavailable"
            empty={
              missing.length
                ? "Other products are waiting for a sales estimate."
                : "No products are in this group."
            }
          >
            {groups.unavailable.map(renderRow)}
          </Section>
        </>
      )}
      <ReceiveStockDialog
        product={selected?.product ?? null}
        row={selected}
        open={open && selected !== null}
        onOpenChange={setOpen}
      />
    </div>
  );
}

function Section({
  resetKey,
  title,
  empty,
  children,
}: {
  resetKey: string;
  title: string;
  empty: string;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const items = Array.isArray(children) ? children : [children];
  const count = items.filter(Boolean).length;
  const has = count > 0;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <button
        type="button"
        className="flex items-center justify-between gap-3 text-left"
        aria-label={title}
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        <span className="font-display text-lg font-medium">
          {title}
          <span
            aria-hidden="true"
            className="ml-2 rounded-full bg-surface-2 px-2 py-1 font-sans text-xs"
          >
            {count}
          </span>
        </span>
        <span aria-hidden="true" className="ml-auto text-xs text-muted">
          {expanded ? "Hide" : "Show products"}
        </span>
        <ChevronDown
          className={`size-5 transition-transform ${expanded ? "" : "-rotate-90"}`}
          aria-hidden="true"
        />
      </button>
      {expanded &&
        (has ? (
          <PaginatedList items={items} resetKey={resetKey} itemLabel="products">
            {(pageItems) => (
              <div
                className="record-scroll grid gap-3"
                tabIndex={0}
                role="region"
                aria-label={`${title} products`}
              >
                {pageItems}
              </div>
            )}
          </PaginatedList>
        ) : (
          <p className="text-sm text-muted">{empty}</p>
        ))}
    </section>
  );
}

function RestockCard({
  row,
  forecast,
  onReceive,
  canReceiveStock,
  refreshAdvice,
}: {
  row: ReorderRow;
  forecast?: ProductForecast;
  onReceive: () => void;
  canReceiveStock: boolean;
  refreshAdvice: string;
}) {
  const p = row.product;
  const mode = useAppStore((s) => s.dataMode);
  const available = hasCurrentDemand(row);
  const zeroDemand = available && row.dailyDemand === 0;
  const evidence = row.forecastEvidence ?? forecast?.forecastEvidence;
  const confidence = row.forecastConfidence ?? forecast?.forecastConfidence;
  const uncertain =
    confidence?.level === "low" ||
    !evidence ||
    evidence.status === "basic" ||
    evidence.status === "untested" ||
    Boolean(row.fallbackReason ?? forecast?.fallbackReason) ||
    (row.qualityWarnings ?? forecast?.qualityWarnings ?? []).some((warning) => warning.trim());
  const notice = !available
    ? row.forecastExpired
      ? `This suggestion needs an update. Please ${refreshAdvice}.`
      : `No order suggestion is available yet. Check the sales records and ${refreshAdvice}.`
    : evidence?.status === "needs_refresh"
      ? `This suggestion needs an update. Please ${refreshAdvice} before ordering.`
      : uncertain
        ? "Check recent sales before ordering; this suggestion is less certain."
        : null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{p.name}</p>
            {!available ? (
              <>
                <Badge variant="warning">
                  {row.forecastExpired ? "Forecast period ended" : "Sales estimate unavailable"}
                </Badge>
                {p.currentStock <= 0 && <StatusBadge status="stockout" />}
              </>
            ) : (
              <>
                {(!zeroDemand || row.status === "stockout" || row.status === "reorder") && (
                  <StatusBadge status={row.status} />
                )}
                {zeroDemand && <Badge variant="outline">No sales expected</Badge>}
              </>
            )}
            {(available || mode === "browser-demo") && (
              <ForecastEvidenceBadge
                evidence={evidence}
                confidence={confidence}
                demonstration={mode === "browser-demo"}
              />
            )}
          </div>
          <p className="text-sm text-muted">
            Product code: {p.sku} · {p.category}
          </p>
          {zeroDemand && (
            <p className="text-sm text-muted">
              No sales are currently expected for this product, but actual sales may differ.
            </p>
          )}
          {notice && <p className="text-sm text-muted">{notice}</p>}
          {(available || evidence) && (
            <DemandEvidence
              fallbackReason={row.fallbackReason ?? forecast?.fallbackReason}
              unavailableReason={row.unavailableReason ?? forecast?.unavailableReason}
              unknownDays={row.unknownDays ?? forecast?.unknownDays}
              excludedDays={row.excludedDays ?? forecast?.excludedDays}
              qualityWarnings={row.qualityWarnings ?? forecast?.qualityWarnings}
              forecastEvidence={evidence}
              forecastConfidence={confidence}
              compact
            />
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 pt-2 text-sm sm:grid-cols-4">
            <Stat label="In stock now" value={`${num(p.currentStock)} ${p.unit}`} />
            <Stat label="Expected daily sales" value={available ? num(row.dailyDemand, 1) : "—"} />
            <Stat
              label="Order when stock reaches"
              value={available ? num(Math.ceil(row.reorderPoint)) : "—"}
            />
            <Stat
              label="Days stock may last"
              value={available && !zeroDemand ? num(row.daysOfCover, 1) : "—"}
            />
          </dl>
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          <p className="text-right">
            <span className="block text-xs tracking-wide text-muted uppercase">
              Suggested order
            </span>
            <span className="font-display text-3xl font-medium tabular">
              {available ? num(row.reorderQty) : "—"}
            </span>
            {available && <span className="ml-1 text-sm text-muted">{p.unit}</span>}
          </p>
          {canReceiveStock && p.isActive !== false && (
            <Button
              onClick={onReceive}
              variant={available && row.reorderQty > 0 ? "default" : "outline"}
            >
              Record delivery
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  );
}
