import { PaginatedList } from "@/components/paginated-list";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { DemandChart, type ForecastChartType } from "@/components/demand-chart";
import { DemandEvidence } from "@/components/demand-evidence";
import { ForecastEvidenceBadge } from "@/components/forecast-evidence-badge";
import { ForecastInsight } from "@/components/forecast-insight";
import { OverallForecast } from "@/components/overall-forecast";
import { IntervalEvidence } from "@/components/interval-evidence";
import { useForecast } from "@/components/forecast-context";
import { TrainingBanner } from "@/components/training-banner";
import { TopForecastProducts } from "@/components/top-forecast-products";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { modelLabel } from "@/lib/forecast/constants";
import { forecastChartPoints, savedForecastDays } from "@/lib/forecast/chart";
import { metric, num } from "@/lib/format";
import { intervalAvailability } from "@/lib/forecast-interval";
import { forecastRefreshAdvice, forecastScheduleMessage } from "@/lib/forecast-schedule";
import { usePermissions } from "@/lib/permissions";
import { useAppStore } from "@/lib/store";
import { useForecastChartHistory } from "@/lib/use-forecast-chart-history";
import { useForecastView, type ForecastView } from "@/lib/use-forecast-view";
import type { Product } from "@/lib/types";

export const Route = createFileRoute("/forecasts")({ component: ForecastsPage });

const ALL_PRODUCTS = "__all_products__";

function ForecastsPage() {
  const catalog = useAppStore((s) => s.products);
  const products = useMemo(
    () => catalog.filter((product) => product.isActive !== false),
    [catalog],
  );
  const mode = useAppStore((s) => s.dataMode);
  const dataOrigin = useAppStore((s) => s.dataOrigin);
  const { canRefreshForecast } = usePermissions();
  const configuredMaWindow = useAppStore((s) => s.settings.maWindow);
  const configuredLimit = useAppStore((s) => s.settings.topNProducts);
  const { result, status, refresh, forecastThrough, schedule } = useForecast();
  const [errorSearch, setErrorSearch] = useState("");
  const { preferences, update: updateView } = useForecastView();
  const compareModels = preferences.compare;
  const savedMaWindow = result?.diagnostics.maWindow;
  const maNote =
    savedMaWindow !== undefined && Number.isInteger(savedMaWindow) && savedMaWindow > 0
      ? `Uses the previous ${savedMaWindow} days of sales.`
      : result
        ? "The number of days used is unavailable for these results"
        : "Averages recent daily sales";
  const refreshAdvice = forecastRefreshAdvice(mode, canRefreshForecast, schedule);
  const ready = Boolean(result);
  const preferredProduct = useMemo(() => {
    const activeIds = new Set(products.map((product) => product.id));
    const ranked = result?.diagnostics.trainingScope?.products
      .filter((row) => activeIds.has(row.productId) && Number.isInteger(row.rank) && row.rank > 0)
      .sort((a, b) => a.rank - b.rank || a.productId.localeCompare(b.productId, "en"));
    const rankedProduct = products.find((product) => product.id === ranked?.[0]?.productId);
    if (rankedProduct) return rankedProduct;
    const ordered = [...products].sort(
      (a, b) => a.sku.localeCompare(b.sku, "en") || a.id.localeCompare(b.id, "en"),
    );
    return ordered.find((product) => result?.byProduct[product.id]) ?? ordered[0];
  }, [products, result]);
  const completedRunId =
    result?.diagnostics.mode === "train"
      ? result.runId || result.trainedAt || undefined
      : undefined;
  const [selection, setSelection] = useState({
    completedRunId,
    productId: ALL_PRODUCTS,
  });
  const newCompletedRun =
    completedRunId !== undefined && completedRunId !== selection.completedRunId;
  // Keep the overall view across refreshes; individual views retain their ranked-run behavior.
  const selectedId =
    newCompletedRun && selection.productId !== ALL_PRODUCTS
      ? (preferredProduct?.id ?? ALL_PRODUCTS)
      : selection.productId;
  if (newCompletedRun) {
    setSelection({ completedRunId, productId: selectedId });
  }
  const showOverall = selectedId === ALL_PRODUCTS;
  const selected = showOverall
    ? undefined
    : (products.find((product) => product.id === selectedId) ?? preferredProduct);
  const forecast = selected ? result?.byProduct[selected.id] : undefined;
  const horizon = forecast ? savedForecastDays(forecast, result?.forecastHorizonDays) : 1;
  const grainView = forecast?.grain === "weekly" ? "weekly" : preferences.view;
  const scores = forecast;
  const chartHistory = useForecastChartHistory(forecast, result?.runId);
  const winnerAvailable = Boolean(
    forecast &&
    Number.isFinite(forecast.cvMaeMa) &&
    (!forecast.trainedWithMl || Number.isFinite(forecast.cvMaeXgb)),
  );

  const chartPoints = useMemo(
    () => (forecast ? forecastChartPoints(forecast, horizon, grainView, chartHistory.points) : []),
    [forecast, grainView, horizon, chartHistory.points],
  );

  return (
    <div className="page-enter mx-auto flex max-w-6xl flex-col gap-6">
      <header className="page-heading flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight">Sales forecasts</h1>
          <p className="mt-2 text-sm text-muted">
            Forecasts are predictions based on past sales. Use them to help plan stock; actual sales
            may be different.
          </p>
        </div>
        {canRefreshForecast && (
          <div className="flex items-center gap-4">
            <Button
              disabled={status === "training"}
              onClick={() => void refresh().catch((error: Error) => toast.error(error.message))}
            >
              {status === "training" ? "Updating forecasts…" : "Refresh forecasts"}
            </Button>
          </div>
        )}
      </header>

      <TrainingBanner />
      {!canRefreshForecast && !forecastScheduleMessage(mode, schedule) && (
        <p className="page-note text-sm text-muted">
          The owner can refresh forecasts after records change.
        </p>
      )}

      <TopForecastProducts
        scope={result?.diagnostics.trainingScope}
        configuredLimit={configuredLimit}
        products={products}
        forecasts={result?.byProduct ?? {}}
        stale={result?.diagnostics.trainingScopeStale}
        demonstration={mode === "browser-demo"}
      />

      {!showOverall && (
        <Card>
          <CardHeader>
            <CardTitle>Chart options</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="forecast-grain">Group dates by</Label>
                <Select
                  id="forecast-grain"
                  value={grainView}
                  disabled={forecast?.grain === "weekly"}
                  onChange={(event) => updateView({ view: event.target.value as ForecastView })}
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </Select>
              </div>
              <label className="flex items-center gap-2 text-sm sm:pt-6">
                <input
                  type="checkbox"
                  checked={compareModels}
                  onChange={(event) => updateView({ compare: event.target.checked })}
                />
                Compare forecasting methods
              </label>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="relative z-30 flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 md:flex-row md:items-center md:justify-between">
        <p className="font-medium">
          {showOverall ? "All products" : (selected?.name ?? "No active products")}
        </p>
        <ProductPicker
          products={products}
          selected={selected}
          allSelected={showOverall}
          disabled={!products.length}
          onChange={(productId) => setSelection({ completedRunId, productId })}
        />
      </div>

      {!showOverall && (
        <section aria-label="Forecast method scores" className="grid gap-3 md:grid-cols-3">
          <Score
            name="Ensemble"
            mae={scores?.ensembleMae}
            rmse={scores?.ensembleRmse}
            winner={ready && winnerAvailable ? scores?.winner === "ensemble" : false}
            note="Combines both forecasting methods"
            ready={ready}
          />
          <Score
            name="XGBoost"
            mae={scores?.xgbMae}
            rmse={scores?.xgbRmse}
            winner={ready && winnerAvailable ? scores?.winner === "xgb" : false}
            note={
              mode === "api"
                ? "Learns patterns from past sales"
                : "Demonstration forecasting method"
            }
            ready={ready}
          />
          <Score
            name="Moving Average"
            mae={scores?.maMae}
            rmse={scores?.maRmse}
            winner={
              ready && winnerAvailable
                ? scores?.winner === "ma" || scores?.winner === "rule"
                : false
            }
            note={maNote}
            ready={ready}
          />
        </section>
      )}
      {savedMaWindow !== undefined &&
        Number.isInteger(savedMaWindow) &&
        savedMaWindow > 0 &&
        savedMaWindow !== configuredMaWindow && (
          <p className="page-note text-sm text-muted" role="status">
            These results use {savedMaWindow} days of sales. Refresh to use your new{" "}
            {configuredMaWindow}-day setting.
          </p>
        )}
      {mode === "api" && ready && selected && (
        <p className="page-note text-sm text-muted">
          Average error shows how far estimates were from actual sales. Both error measures are in{" "}
          {selected.unit} per {forecast?.grain === "weekly" ? "week" : "day"}. Lower is better.
        </p>
      )}

      {showOverall ? (
        <OverallForecast
          products={products}
          result={result}
          mode={mode}
          demonstration={dataOrigin === "demo"}
          view={preferences.view}
          compareModels={compareModels}
          chartType={preferences.chartType}
          onViewChange={(view) => updateView({ view })}
          onCompareChange={(compare) => updateView({ compare })}
          onChartTypeChange={(chartType) => updateView({ chartType })}
          refreshAdvice={refreshAdvice}
        />
      ) : selected ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle>{selected?.name ?? "Product"}</CardTitle>
              <CardDescription>Estimated sales and past results.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="forecast-chart-type">Chart type</Label>
                <Select
                  id="forecast-chart-type"
                  value={preferences.chartType}
                  onChange={(event) =>
                    updateView({ chartType: event.target.value as ForecastChartType })
                  }
                >
                  <option value="line">Line</option>
                  <option value="area">Filled area</option>
                  <option value="candlestick">Range bars (candlestick)</option>
                  <option value="step">Step</option>
                </Select>
              </div>
              {forecast && (
                <ForecastEvidenceBadge
                  evidence={forecast.forecastEvidence}
                  confidence={forecast.forecastConfidence}
                  demonstration={mode === "browser-demo"}
                />
              )}
            </div>
          </CardHeader>
          <CardContent>
            {chartHistory.error && (
              <p className="mb-3 text-sm text-muted" role="status">
                {chartHistory.error}{" "}
                <button type="button" className="underline" onClick={chartHistory.retry}>
                  Retry
                </button>
              </p>
            )}
            <ForecastInsight
              forecast={forecast}
              unit={selected.unit}
              mode={mode}
              demonstration={dataOrigin === "demo"}
              refreshAdvice={refreshAdvice}
            />
            {ready ? (
              <DemandChart
                points={chartPoints}
                showModels={compareModels}
                method={forecast?.method}
                chartType={preferences.chartType}
                intervalLabel={
                  mode === "browser-demo"
                    ? "Example sales range"
                    : forecast?.interval?.nominalCoverage !== undefined
                      ? `Estimated sales range (${num(forecast.interval.nominalCoverage * 100)}% target)`
                      : "Estimated sales range"
                }
              />
            ) : (
              <Skeleton className="h-72 w-full" />
            )}
            {forecast && (
              <IntervalEvidence
                forecast={forecast}
                mode={mode}
                forecastThrough={forecastThrough}
                refreshAdvice={refreshAdvice}
              />
            )}
            {chartHistory.points.length > 0 && (
              <p className="mt-3 text-xs text-muted">Includes earlier saved forecasts.</p>
            )}
            {(grainView !== "daily" || mode === "browser-demo") && (
              <p className="mt-3 text-xs text-muted">
                {mode === "browser-demo" && "Sample data and example ranges. "}
                {grainView !== "daily" &&
                  "Totals use only the dates with estimates. The first or last week or month may be incomplete. Choose Daily to see estimated sales ranges."}
              </p>
            )}
            {mode === "api" && (
              <details className="mt-3 text-sm text-muted">
                <summary className="cursor-pointer font-medium">
                  How the reliability rating works
                </summary>
                <p className="mt-2">
                  High: up to 20% past error. Medium: up to 50%. Both need at least 14 tested days
                  in a row, with some sales across that period. Low means larger errors or too
                  little usable test history. These ratings describe past results; future sales may differ.
                </p>
              </details>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Past forecast errors by product</CardTitle>
          <CardDescription>Lower error means closer estimates.</CardDescription>
          <Input
            aria-label="Search forecast errors"
            placeholder="Search by product name or code (SKU)"
            value={errorSearch}
            onChange={(event) => setErrorSearch(event.target.value)}
          />
        </CardHeader>
        <CardContent>
          <PaginatedList
            items={products
              .filter((p) =>
                `${p.name} ${p.sku}`.toLowerCase().includes(errorSearch.trim().toLowerCase()),
              )
              .filter((product) => Boolean(result?.byProduct[product.id]))}
            resetKey={errorSearch}
            itemLabel="products"
          >
            {(pageItems) => (
              <div className="record-scroll" tabIndex={0}>
                {!ready ? (
                  <Skeleton className="h-48 w-full" />
                ) : (
                  <table
                    aria-label="Past forecast errors by product"
                    className="w-full min-w-[84rem] table-fixed text-left text-sm"
                  >
                    <colgroup>
                      <col className="w-[17%]" />
                      <col className="w-[8%]" />
                      <col className="w-[7%]" />
                      <col className="w-[7%]" />
                      <col className="w-[7%]" />
                      <col className="w-[13%]" />
                      <col className="w-1/4" />
                      <col className="w-[16%]" />
                    </colgroup>
                    <thead className="text-xs tracking-wide text-muted uppercase">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-medium">
                          Product
                        </th>
                        <th scope="col" className="px-4 py-3 text-center font-medium">
                          Days with sales
                        </th>
                        <th scope="col" className="px-4 py-3 text-center font-medium">
                          Moving Average error
                        </th>
                        <th scope="col" className="px-4 py-3 text-center font-medium">
                          XGBoost error
                        </th>
                        <th scope="col" className="px-4 py-3 text-center font-medium">
                          Ensemble error
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          Recommended method
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          Past results
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          Sales range
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageItems.map((p) => {
                        const f = result?.byProduct[p.id];
                        if (!f) return null;
                        return (
                          <tr key={p.id} className="border-t border-border">
                            <td className="px-4 py-3 [overflow-wrap:anywhere]">{p.name}</td>
                            <td className="px-4 py-3 text-center tabular">{num(f.nonzeroCount)}</td>
                            <td className="px-4 py-3 text-center tabular">{metric(f.maMae)}</td>
                            <td className="px-4 py-3 text-center tabular">{metric(f.xgbMae)}</td>
                            <td className="px-4 py-3 text-center tabular">
                              {metric(f.ensembleMae)}
                            </td>
                            <td className="px-4 py-3">
                              <Badge variant={f.trainedWithMl ? "primary" : "default"}>
                                {modelLabel(f.method)}
                              </Badge>
                            </td>
                            <td className="px-4 py-3">
                              {mode === "api" ? (
                                <DemandEvidence
                                  forecast={f}
                                  unavailableReason={f.unavailableReason}
                                />
                              ) : (
                                <span className="text-xs text-muted">Made-up data for demonstration</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-muted">
                              {intervalAvailability(f, mode)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {ready &&
                  !products.some(
                    (p) =>
                      result?.byProduct[p.id] &&
                      `${p.name} ${p.sku}`.toLowerCase().includes(errorSearch.trim().toLowerCase()),
                  ) && <p className="pt-3 text-sm text-muted">No products match your search.</p>}
              </div>
            )}
          </PaginatedList>
        </CardContent>
      </Card>
    </div>
  );
}

function ProductPicker({
  products,
  selected,
  allSelected,
  disabled,
  onChange,
}: {
  products: Product[];
  selected?: Product;
  allSelected: boolean;
  disabled?: boolean;
  onChange: (productId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const visibleProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return products;
    return products.filter((product) =>
      `${product.name} ${product.sku}`.toLowerCase().includes(normalizedQuery),
    );
  }, [products, query]);

  return (
    <div className="relative w-full md:max-w-xs">
      <button
        type="button"
        className="flex h-11 w-full items-center justify-between rounded-lg border border-border bg-surface px-3 text-left text-sm text-fg outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50"
        aria-haspopup="listbox"
        aria-label="View forecasts for all products or one product"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="truncate">
          {allSelected ? "All products" : (selected?.name ?? "No active products")}
        </span>
        <ChevronDown className="ml-2 size-4 shrink-0" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-lg border border-border bg-surface p-2 shadow-lg">
          <Input
            autoFocus
            aria-label="Search forecast products"
            placeholder="Search product name or code (SKU)"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <PaginatedList items={visibleProducts} resetKey={query} itemLabel="products">
            {(pageItems) => (
              <div
                data-page-scroll
                className="mt-2 max-h-60 overflow-y-auto"
                role="listbox"
                aria-label="Forecast products"
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={allSelected}
                  className="mb-1 block w-full rounded-md border-b border-border px-3 py-2 text-left text-sm font-medium hover:bg-surface-2 aria-selected:bg-surface-2"
                  onClick={() => {
                    onChange(ALL_PRODUCTS);
                    setQuery("");
                    setOpen(false);
                  }}
                >
                  All products
                  <span className="mt-0.5 block text-xs font-normal text-muted">
                    Predictions grouped by unit, such as pieces or bottles
                  </span>
                </button>
                {visibleProducts.length ? (
                  pageItems.map((product) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected={product.id === selected?.id}
                      key={product.id}
                      className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-surface-2 aria-selected:bg-surface-2"
                      onClick={() => {
                        onChange(product.id);
                        setQuery("");
                        setOpen(false);
                      }}
                    >
                      {product.name}
                    </button>
                  ))
                ) : (
                  <p className="px-3 py-2 text-sm text-muted">No products match your search.</p>
                )}
              </div>
            )}
          </PaginatedList>
        </div>
      )}
    </div>
  );
}

function Score({
  name,
  mae,
  rmse,
  winner,
  note,
  ready,
}: {
  name: string;
  mae: number | undefined;
  rmse: number | undefined;
  winner: boolean;
  note: string;
  ready: boolean;
}) {
  return (
    <Card className={winner ? "border-primary/40" : undefined}>
      <CardContent className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-wide text-muted uppercase">{name}</p>
          {ready ? (
            <div className="mt-1 text-sm tabular">
              <p>Average error: {metric(mae)}</p>
              <details className="mt-2 text-xs text-muted">
                <summary className="cursor-pointer text-primary">About these error scores</summary>
                <p className="mt-2">
                  MAE (average error): {metric(mae)}. RMSE: {metric(rmse)}. RMSE gives more weight to
                  large mistakes. Lower scores mean closer past predictions.
                </p>
              </details>
            </div>
          ) : (
            <Skeleton className="mt-2 h-5 w-40" />
          )}
          <p className="mt-1 text-xs text-muted">{note}</p>
        </div>
        {winner && <Badge variant="primary">Chosen method</Badge>}
      </CardContent>
    </Card>
  );
}
