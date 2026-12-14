import { useEffect, useMemo } from "react";
import { PackagePlus, RefreshCw, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DailySalesSummary } from "@/lib/daily-sales";
import { peso } from "@/lib/format";
import { summarizeReceiptCosts } from "@/lib/receipt-costs";
import { useAppStore } from "@/lib/store";

export function RestockingSummary({
  sales,
  productIds,
  from,
  to,
}: {
  sales: DailySalesSummary;
  productIds: ReadonlySet<string>;
  from: string;
  to: string;
}) {
  const movements = useAppStore((state) => state.inventoryMovements);
  const status = useAppStore((state) => state.movementsStatus);
  const error = useAppStore((state) => state.movementsError);
  const salesWarning = useAppStore((state) => state.importRefreshWarning);
  const session = useAppStore((state) => state.session);
  const refresh = useAppStore((state) => state.refreshInventoryMovements);

  useEffect(() => {
    // Always refresh when opening this report, including after another staff member's delivery.
    if (useAppStore.getState().movementsStatus !== "loading") void refresh().catch(() => {});
    const onFocus = () => {
      if (useAppStore.getState().movementsStatus !== "loading") void refresh().catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh, session]);

  useEffect(() => {
    // A saved delivery invalidates the movement snapshot until the complete ledger is loaded.
    if (status === "idle" && useAppStore.getState().movementsStatus === "idle")
      void refresh().catch(() => {});
  }, [refresh, status]);

  const costs = useMemo(
    () => summarizeReceiptCosts(movements, productIds, from, to),
    [movements, productIds, from, to],
  );
  const ready = status === "ready";
  const revenue = sales.recordCount === 0 ? 0 : sales.totalAmount;
  const missing = [
    ...(sales.unpricedCount > 0
      ? [
          `${sales.unpricedCount} ${sales.unpricedCount === 1 ? "sale has" : "sales have"} no saved selling price`,
        ]
      : []),
    ...(costs.unpricedCount > 0
      ? [
          `${costs.unpricedCount} ${costs.unpricedCount === 1 ? "delivery has" : "deliveries have"} no saved purchase cost`,
        ]
      : []),
  ];
  const complete =
    ready && !salesWarning && missing.length === 0 && revenue != null && costs.totalAmount != null;
  // Subtract saved values at their full precision before currency display rounds to cents.
  const revenueScaled = Math.round((revenue ?? 0) * 1e7);
  const costScaled = Math.round((costs.totalAmount ?? 0) * 1e7);
  const difference = revenueScaled - costScaled;
  const exact = [revenueScaled, costScaled, difference].every(Number.isSafeInteger);
  const afterRestocking = complete && exact ? difference / 1e7 : null;
  const unavailableReason = !ready
    ? status === "error"
      ? "Refresh delivery costs to calculate the amount after restocking."
      : "Loading saved delivery costs…"
    : salesWarning
      ? "Refresh saved sales before calculating this amount."
      : missing.length
        ? `Incomplete: ${missing.join("; ")}.`
        : costs.tooLarge || !exact
          ? "The total is too large to display exactly."
          : "Sales amount minus the purchase costs of saved deliveries.";

  return (
    <Card aria-label="Amount after restocking">
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle>After restocking</CardTitle>
          <CardDescription>
            Sales amount − restocking costs. Uses the dates and products selected above.
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="report-screen-only"
          disabled={status === "loading"}
          onClick={() => void refresh().catch(() => {})}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          {status === "loading" ? "Loading costs…" : "Refresh costs"}
        </Button>
      </CardHeader>
      <CardContent>
        {status === "error" && (
          <p role="alert" className="mb-4 text-sm text-danger">
            {error || "Unable to load saved delivery costs."}
          </p>
        )}
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-border bg-surface-2 p-4">
            <dt className="flex items-center gap-2 text-sm font-medium">
              <PackagePlus className="size-4 text-primary" aria-hidden="true" />
              Restocking costs{ready && costs.unpricedCount > 0 ? " (incomplete)" : ""}
            </dt>
            <dd>
              <p className="mt-3 text-2xl font-semibold tabular [overflow-wrap:anywhere]">
                {ready ? peso(costs.totalAmount) : "Unavailable"}
              </p>
              <p className="mt-2 text-xs text-muted">
                {ready
                  ? costs.unpricedCount > 0
                    ? `${costs.unpricedCount} of ${costs.receiptCount} deliveries have no saved cost. Known costs only.`
                    : costs.receiptCount === 0
                      ? "No deliveries recorded for these dates and products."
                      : `Saved purchase costs from ${costs.receiptCount} ${costs.receiptCount === 1 ? "delivery" : "deliveries"}.`
                  : "Waiting for all delivery records to load."}
              </p>
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-primary/40 bg-primary/5 p-4">
            <dt className="flex items-center gap-2 text-sm font-medium">
              <Wallet className="size-4 text-primary" aria-hidden="true" />
              After restocking
            </dt>
            <dd>
              <p className="mt-3 text-2xl font-semibold tabular [overflow-wrap:anywhere]">
                {peso(afterRestocking)}
              </p>
              <p className="mt-2 text-xs text-muted">
                {afterRestocking == null
                  ? unavailableReason
                  : `${peso(revenue)} sales − ${peso(costs.totalAmount)} restocking`}
              </p>
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          A saved delivery adds its purchase cost to this report. Suggested orders do not add costs.
          The amount after restocking is not your final profit or the cash you have. It does not
          include other expenses or when customers and suppliers were paid.
        </p>
      </CardContent>
    </Card>
  );
}
