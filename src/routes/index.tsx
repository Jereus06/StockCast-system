import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BarChart3, Clock3, FileText, PackageMinus, Scale, Wallet } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useForecast } from "@/components/forecast-context";
import { StatusBadge } from "@/components/status-badge";
import { TrainingBanner } from "@/components/training-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DISCLAIMER, modelLabel } from "@/lib/forecast/constants";
import { hasMixedUnits } from "@/lib/forecast/metrics";
import { metric, num, peso } from "@/lib/format";
import { forecastRefreshAdvice } from "@/lib/forecast-schedule";
import { usePermissions } from "@/lib/permissions";
import { useAppStore } from "@/lib/store";
import type { ReorderRow } from "@/lib/types";

export const Route = createFileRoute("/")({ component: Overview });

function hasCurrentDemand(row: ReorderRow): boolean {
  return (
    row.demandAvailable !== false &&
    !row.forecastExpired &&
    Number.isFinite(row.dailyDemand) &&
    row.dailyDemand >= 0
  );
}

function Overview() {
  const mode = useAppStore((s) => s.dataMode);
  const catalog = useAppStore((s) => s.products);
  const products = useMemo(
    () => catalog.filter((product) => product.isActive !== false),
    [catalog],
  );
  const { canManageProducts, canRefreshForecast } = usePermissions();
  const storeName = useAppStore((s) => s.settings.storeName);
  const forecastHorizon = useAppStore((s) => s.settings.forecastHorizon);
  const { result, rows, expired, schedule, status } = useForecast();
  const refreshAdvice = forecastRefreshAdvice(mode, canRefreshForecast, schedule);
  const ready = Boolean(result);
  const displayedHorizon = result?.forecastHorizonDays;
  const hasDisplayedHorizon =
    typeof displayedHorizon === "number" &&
    Number.isInteger(displayedHorizon) &&
    displayedHorizon > 0;
  const horizonSettingChanged = !hasDisplayedHorizon || displayedHorizon !== forecastHorizon;
  const mixedUnits =
    result?.diagnostics.comparisonMixedUnits ??
    (mode === "browser-demo" &&
      hasMixedUnits(products.filter((product) => result?.byProduct[product.id])));

  const available = rows.filter((row) => !expired && hasCurrentDemand(row));
  const restock = available.filter((row) => row.status === "stockout" || row.status === "reorder");
  const unavailable = rows.filter((row) => expired || !hasCurrentDemand(row));
  const missing = products.filter((product) => !rows.some((row) => row.product.id === product.id));
  const unavailableCount = unavailable.length + missing.length;
  const zeroDemand = available.filter((row) => row.dailyDemand === 0);
  const stockouts = rows.filter((r) => r.status === "stockout");
  const inventoryValue = products.reduce((sum, p) => sum + p.currentStock * p.unitCost, 0);
  const winner = result ? modelLabel(result.winner) : "—";
  const winnerMae =
    result && !mixedUnits
      ? result.winner === "xgb"
        ? result.xgbMae
        : result.winner === "ensemble"
          ? result.ensembleMae
          : result.maMae
      : Number.NaN;

  return (
    <div className="page-enter mx-auto flex max-w-6xl flex-col gap-6">
      <header className="motorshop-hero">
        <div className="motorshop-hero__copy">
          <p className="brand-eyebrow">Your store at a glance</p>
          <h1>{storeName}</h1>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/90">
            Check your sales and stock, then plan what to order next.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild>
              <Link to="/inventory">
                {canManageProducts ? "Manage inventory" : "View inventory"}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
        <img
          className="motorshop-hero__art"
          src="/brand/motorcycle-parts.png"
          alt=""
          width={1536}
          height={1024}
          decoding="async"
        />
      </header>

      <TrainingBanner />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={PackageMinus}
          label="Need restock"
          value={ready ? num(restock.length) : null}
          hint={
            stockouts.length
              ? `${stockouts.length} out of stock`
              : unavailableCount
                ? `${unavailableCount} ${unavailableCount === 1 ? "product needs" : "products need"} a current sales estimate`
                : restock.length
                  ? "Stock has reached the level for ordering more"
                  : "No products currently need an order"
          }
        />
        <Kpi
          icon={Wallet}
          label="Stock value at purchase cost"
          value={peso(inventoryValue)}
          hint={`${products.length} ${products.length === 1 ? "product" : "products"}, valued at purchase cost`}
        />
        <Kpi
          icon={Scale}
          label={ready ? `${winner} average error` : "Forecast error"}
          value={ready ? (Number.isFinite(winnerMae) ? metric(winnerMae) : "") : null}
          hint={
            mixedUnits
              ? "Choose a product in Forecasts to see its score"
              : "Average error in past sales estimates"
          }
          action={
            <Button size="sm" className="mt-2 h-7 gap-1 px-2 text-xs" asChild>
              <Link to="/forecasts">
                Forecasts <ArrowRight className="size-3" aria-hidden="true" />
              </Link>
            </Button>
          }
        />
        <Kpi
          icon={Clock3}
          label="Days ahead predicted"
          value={result ? (hasDisplayedHorizon ? `${displayedHorizon} days` : "Unavailable") : null}
          hint={
            result
              ? `${result.diagnostics.trainedProductCount} products using ${mode === "browser-demo" ? "the demo forecasting method" : "XGBoost"}`
              : "Waiting for forecasts"
          }
          action={
            horizonSettingChanged ? (
              <p className="mt-2 text-xs text-muted">
                Saved setting: {forecastHorizon} days.{" "}
                {status === "training"
                  ? "Waiting for the updated forecast."
                  : "Applies to the next forecast refresh."}
              </p>
            ) : undefined
          }
        />
      </section>

      <section aria-label="Sales tools" className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="size-5" /> Sales forecasting
            </CardTitle>
            <CardDescription>See predictions of how much each product may sell.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button size="sm" className="gap-1" asChild>
              <Link to="/forecasts">
                Open forecasts <ArrowRight className="size-3" />
              </Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="size-5" /> Sales report
            </CardTitle>
            <CardDescription>Review sales totals and top products.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button size="sm" className="gap-1" asChild>
              <Link to="/sales-report">
                Open sales report <ArrowRight className="size-3" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Products to restock</CardTitle>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/restock">
                View all <ArrowRight className="size-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {!ready && (
              <div className="grid gap-2">
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
              </div>
            )}
            {ready &&
              restock.slice(0, 6).map((row) => (
                <div
                  key={row.product.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{row.product.name}</p>
                    <p className="text-xs text-muted">
                      In stock: {num(row.product.currentStock)} {row.product.unit} · order when stock
                      reaches {num(Math.ceil(row.reorderPoint))} · suggested order: {num(row.reorderQty)}
                    </p>
                  </div>
                  <StatusBadge status={row.status} />
                </div>
              ))}
            {ready && restock.length === 0 && (
              <p className="text-sm text-muted">
                {products.length === 0
                  ? canManageProducts
                    ? "No active products yet. Add products or make existing products active in Inventory, then record sales."
                    : "No active products yet. Ask the owner to add products or make existing products active."
                  : expired
                    ? `The saved forecast period has ended. Check recent sales and ${refreshAdvice} before planning orders.`
                    : unavailableCount
                      ? "Some products do not have current order suggestions. Check Forecasts before planning purchases."
                      : zeroDemand.length === available.length && available.length > 0
                        ? "No sales are currently expected. How long stock will last cannot be estimated."
                        : "No products are currently suggested for ordering. Check the stock watch list before planning purchases."}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Forecast accuracy</CardTitle>
            <CardDescription>Lower error means closer estimates.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!ready || !result ? (
              <div className="grid gap-3">
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </div>
            ) : (
              <>
                <MetricBar
                  label="Ensemble"
                  mae={mixedUnits ? NaN : result.ensembleMae}
                  rmse={mixedUnits ? NaN : result.ensembleRmse}
                  active={
                    !mixedUnits &&
                    result.diagnostics.comparisonWinnerAvailable !== false &&
                    result.winner === "ensemble"
                  }
                />
                <MetricBar
                  label="XGBoost"
                  mae={mixedUnits ? NaN : result.xgbMae}
                  rmse={mixedUnits ? NaN : result.xgbRmse}
                  active={
                    !mixedUnits &&
                    result.diagnostics.comparisonWinnerAvailable !== false &&
                    result.winner === "xgb"
                  }
                />
                <MetricBar
                  label="Moving Average"
                  mae={mixedUnits ? NaN : result.maMae}
                  rmse={mixedUnits ? NaN : result.maRmse}
                  active={
                    !mixedUnits &&
                    result.diagnostics.comparisonWinnerAvailable !== false &&
                    (result.winner === "ma" || result.winner === "rule")
                  }
                />
                {mixedUnits && (
                  <p className="text-xs text-muted">
                    Products use different units. Choose a product in Forecasts to see how close its
                    past estimates were to actual sales.
                  </p>
                )}
                <p className="text-xs text-muted">
                  {mode === "browser-demo" ? "Sample data for demonstration. " : ""}
                  {DISCLAIMER}
                </p>
              </>
            )}
            <Button variant="outline" asChild className="w-full">
              <Link to="/forecasts">Open forecast charts</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
  action,
}: {
  icon: typeof Wallet;
  label: string;
  value: string | null;
  hint: string;
  action?: ReactNode;
}) {
  return (
    <Card className="overview-kpi">
      <CardContent className="flex items-start gap-3">
        <span className="mt-0.5 rounded-lg bg-surface-2 p-2 text-primary">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-xs tracking-wide text-muted uppercase">{label}</p>
          {value == null ? (
            <Skeleton className="mt-2 h-8 w-24" />
          ) : value ? (
            <p className="font-display text-2xl font-medium tracking-tight tabular">{value}</p>
          ) : null}
          <p className="text-xs text-muted">{hint}</p>
          {action}
        </div>
      </CardContent>
    </Card>
  );
}

function MetricBar({
  label,
  mae,
  rmse,
  active,
}: {
  label: string;
  mae: number;
  rmse: number;
  active: boolean;
}) {
  return (
    <div
      className={
        active
          ? "rounded-xl border border-primary/30 bg-primary/5 p-3"
          : "rounded-xl border border-border bg-surface p-3"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{label}</p>
        {active && <span className="text-xs font-medium text-primary">Selected</span>}
      </div>
      <p className="mt-1 text-sm text-muted tabular">Average error: {metric(mae)}</p>
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer text-primary">About these error scores</summary>
        <p className="mt-2">
          MAE (average error): {metric(mae)}. RMSE: {metric(rmse)}. RMSE gives more weight to large
          mistakes. Lower scores mean closer past predictions.
        </p>
      </details>
    </div>
  );
}
