import { useMemo, useState } from "react";
import { DemandChart, type ForecastChartType } from "@/components/demand-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { parseDate } from "@/lib/dates";
import { metric, num, quantity } from "@/lib/format";
import { buildOverallForecastGroups, projectOverallForecastPoints } from "@/lib/forecast/overall";
import type { PipelineResult, Product } from "@/lib/types";
import type { ForecastView } from "@/lib/use-forecast-view";

function dateLabel(date: string | null): string {
  return date
    ? parseDate(date).toLocaleDateString("en-PH", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Unavailable";
}

function estimatedQuantity(value: number): string {
  return value > 0 && value < 0.001 ? "less than 0.001" : quantity(value);
}

export function OverallForecast({
  products,
  result,
  mode,
  demonstration,
  view,
  compareModels,
  chartType,
  onViewChange,
  onCompareChange,
  onChartTypeChange,
  refreshAdvice,
}: {
  products: Product[];
  result: PipelineResult | null | undefined;
  mode: "api" | "browser-demo";
  demonstration: boolean;
  view: ForecastView;
  compareModels: boolean;
  chartType: ForecastChartType;
  onViewChange: (view: ForecastView) => void;
  onCompareChange: (compare: boolean) => void;
  onChartTypeChange: (chartType: ForecastChartType) => void;
  refreshAdvice: string;
}) {
  const groups = useMemo(
    () => buildOverallForecastGroups(products, result ?? undefined),
    [products, result],
  );
  const [groupId, setGroupId] = useState("");
  const preferredGroup = useMemo(
    () =>
      [...groups].sort(
        (a, b) =>
          b.includedProductCount - a.includedProductCount ||
          b.catalogProductCount - a.catalogProductCount ||
          a.id.localeCompare(b.id, "en"),
      )[0],
    [groups],
  );
  const group = groups.find((item) => item.id === groupId) ?? preferredGroup;
  const isDemonstration = demonstration || mode === "browser-demo";
  const nativeView = group?.grain === "weekly" ? "weekly" : view;
  const canCompare = Boolean(group?.comparison.productCount && group.comparison.points.length);
  const effectiveCompare = compareModels && canCompare;
  const chartPoints = useMemo(
    () => (group ? projectOverallForecastPoints(group, nativeView, effectiveCompare) : []),
    [group, nativeView, effectiveCompare],
  );

  if (!group) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>All products</CardTitle>
          <CardDescription>No active products are available to forecast.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted">
          Add products and record sales to build a forecast.
        </CardContent>
      </Card>
    );
  }

  const unit = group.unit;
  const period = group.grain === "weekly" ? "week" : "day";
  const periods = group.grain === "weekly" ? "weeks" : "days";
  const chartPeriod = nativeView === "monthly" ? "month" : nativeView === "weekly" ? "week" : "day";
  const hasEstimate = group.expectedTotal !== null && group.includedProductCount > 0;
  const exclusionCounts = new Map<string, number>();
  for (const item of group.exclusions) {
    exclusionCounts.set(item.reason, (exclusionCounts.get(item.reason) ?? 0) + 1);
  }
  const hasExpired = group.exclusions.some((item) => item.reason.toLowerCase().includes("expired"));
  const needsRefresh = group.exclusions.some((item) =>
    item.reason.toLowerCase().includes("refresh"),
  );
  const expected = hasEstimate
    ? `Expected total: ${estimatedQuantity(group.expectedTotal!)} ${unit} across ${num(group.includedProductCount)} products, from ${dateLabel(group.futureStart)} to ${dateLabel(group.futureEnd)}.${group.expectedTotal === 0 ? " Sales can still happen." : ""}`
    : hasExpired
      ? "The saved forecasts have ended or do not share a current forecast period. No combined estimate is available."
      : needsRefresh
        ? "Sales records changed after these forecasts were saved. Update the forecasts to see a combined estimate."
        : "No combined estimate is available for this counting unit yet. Missing forecasts do not mean zero sales.";
  const reliability = isDemonstration
    ? "This uses sample data. It does not show verified results for your store."
    : !hasEstimate
      ? "A current estimate is needed before planning stock."
      : group.basicProductCount || group.uncheckedProductCount
        ? `${num(group.basicProductCount + group.uncheckedProductCount)} included products have basic or unchecked estimates. Use the combined total as a guide; it has no single confidence rating.`
        : "This adds the product estimates together. Past checks for individual products do not guarantee the combined total.";
  const nextStep =
    !hasEstimate || needsRefresh || hasExpired
      ? `Review recent sales and missing dates, then ${refreshAdvice}.`
      : group.recordWarningProductCount > 0
        ? "Review missing dates and sales-record notes for individual products before ordering. A blank date does not always mean no sales."
        : group.excludedProductCount > 0
          ? `Review the products left out of this total, then ${refreshAdvice}. Check individual stock levels in Restock before ordering.`
          : group.trimmedFutureDates > 0
            ? "This total covers the dates shared by all included products. Check the forecast period and individual stock levels in Restock before ordering."
            : isDemonstration
              ? "Use this example to explore the app."
              : "Use this total to plan ahead, then check each product in Restock before deciding what to order.";
  const sharedMetrics = group.comparison.metrics;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Overall forecast options</CardTitle>
          <CardDescription>
            Combine product forecasts for the same dates. Each counting unit keeps its own total.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="overall-forecast-group">Counting unit</Label>
              <Select
                id="overall-forecast-group"
                value={group.id}
                onChange={(event) => setGroupId(event.target.value)}
              >
                {groups.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.unit} · {item.grain === "weekly" ? "Weekly estimates" : "Daily estimates"}{" "}
                    ({item.includedProductCount}/{item.catalogProductCount} products)
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="overall-forecast-view">View</Label>
              <Select
                id="overall-forecast-view"
                value={nativeView}
                disabled={group.grain === "weekly"}
                onChange={(event) => onViewChange(event.target.value as ForecastView)}
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </Select>
            </div>
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input
              className="mt-1 accent-primary"
              type="checkbox"
              checked={effectiveCompare}
              disabled={!canCompare}
              onChange={(event) => onCompareChange(event.target.checked)}
            />
            <span>
              Compare forecasting methods
              <span className="mt-0.5 block text-xs text-muted">
                {canCompare
                  ? `Uses ${num(group.comparison.productCount)} products with matching results for all three methods. This may cover fewer products than the combined forecast.`
                  : "No matching group has results for all three methods yet. The combined forecast uses the available product estimates."}
              </span>
            </span>
          </label>
          {group.grain === "weekly" && (
            <p className="mt-3 text-xs text-muted">
              These estimates were saved by week. They remain separate from products forecast by
              day.
            </p>
          )}
        </CardContent>
      </Card>

      <section aria-label="Overall model scores" className="grid gap-3 md:grid-cols-3">
        {(
          [
            ["Ensemble", sharedMetrics?.ensemble],
            ["XGBoost", sharedMetrics?.xgb],
            ["Moving Average", sharedMetrics?.ma],
          ] as const
        ).map(([name, score]) => (
          <Card key={name}>
            <CardContent className="space-y-2">
              <h3 className="text-xs tracking-wide text-muted uppercase">
                {name === "Ensemble" ? "Combined methods (Ensemble)" : name}
              </h3>
              {name === "Ensemble" && (
                <p className="text-xs text-muted">
                  {mode === "browser-demo"
                    ? "Combines the sample model and recent sales averages."
                    : "Combines XGBoost and Moving Average estimates."}
                </p>
              )}
              {name === "Moving Average" && (
                <p className="text-xs text-muted">Uses the average of recent sales.</p>
              )}
              {mode === "browser-demo" && name === "XGBoost" && (
                <p className="text-xs text-muted">Sample forecasting method; this browser version is not verified as XGBoost.</p>
              )}
              <p className="text-sm">
                Average error: <span className="font-semibold tabular">{metric(score?.mae)}</span>
              </p>
              {score ? (
                <details className="text-xs text-muted">
                  <summary className="cursor-pointer text-primary">How forecast errors are measured</summary>
                  <p className="mt-2">
                    MAE: {metric(score.mae)} · RMSE: {metric(score.rmse)}
                  </p>
                  <p>
                    MAE is the average size of the error. RMSE gives more weight to large errors.
                    Both measure the combined {unit} per {period}; lower is better.
                  </p>
                </details>
              ) : (
                <p className="text-xs text-muted">No matched past comparison is available.</p>
              )}
            </CardContent>
          </Card>
        ))}
      </section>
      <p className="page-note text-sm text-muted">
        {sharedMetrics
          ? `These errors compare the same ${num(group.comparison.productCount)} products on ${num(group.comparison.testPeriods)} shared ${periods}, ${dateLabel(group.comparison.testStart)} to ${dateLabel(group.comparison.testEnd)}. They measure the combined total in ${unit} per ${period}; lower is better. Changing the chart view does not change these past errors.`
          : "Overall errors appear when all three methods have saved predictions and actual sales for the same products and dates. Missing errors do not mean zero error."}
        {isDemonstration && " These are sample-data results."}
      </p>

      <Card>
        <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle>All products · {unit}</CardTitle>
            <CardDescription>
              {num(group.includedProductCount)} of {num(group.catalogProductCount)} products counted
              in {unit} included
              {group.partial ? " · Some products or dates are left out" : ""}.
            </CardDescription>
          </div>
          <div className="grid gap-1.5 md:min-w-36">
            <Label htmlFor="overall-forecast-chart-type">Chart type</Label>
            <Select
              id="overall-forecast-chart-type"
              value={chartType}
              onChange={(event) => onChartTypeChange(event.target.value as ForecastChartType)}
            >
              <option value="line">Line</option>
              <option value="area">Filled area</option>
              <option value="candlestick">Range bars (candlestick)</option>
              <option value="step">Step</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <section
            aria-label="Overall forecast insight"
            className="mb-4 rounded-xl border border-border bg-surface-2 p-4 text-sm"
          >
            <h3 className="mb-3 font-semibold">What this forecast means</h3>
            {isDemonstration && (
              <p className="mb-3 text-xs text-muted">Sample data for demonstration.</p>
            )}
            <dl className="space-y-3 leading-relaxed">
              {[
                ["Expected sales", expected],
                ["How reliable?", reliability],
                ["Next step", nextStep],
              ].map(([label, text]) => (
                <div key={label}>
                  <dt className="font-semibold">{label}</dt>
                  <dd className="text-muted">{text}</dd>
                </div>
              ))}
            </dl>
            <details className="mt-4 border-t border-border pt-3">
              <summary className="cursor-pointer font-medium text-primary">
                See included products and dates
              </summary>
              <div className="mt-3 space-y-2 text-xs text-muted">
                <p>
                  {num(group.includedProductCount)} included; {num(group.excludedProductCount)} left
                  out in this group.
                  {groups.length > 1 &&
                    " Other counting units and saved weekly estimates have separate totals in the selector above."}
                </p>
                {hasEstimate && (
                  <p>
                    Shared forecast period: {dateLabel(group.futureStart)} to{" "}
                    {dateLabel(group.futureEnd)} ({num(group.futurePeriods)} {periods}).
                  </p>
                )}
                {group.trimmedFutureDates > 0 && (
                  <p>
                    Some saved dates fall outside the shared period. Only dates available for every
                    included product are added.
                  </p>
                )}
                {hasEstimate && (
                  <p>
                    Included estimates: {num(group.testedProductCount)} with past checks,{" "}
                    {num(group.basicProductCount)} basic, {num(group.uncheckedProductCount)}{" "}
                    unchecked.
                    {group.recordWarningProductCount > 0 &&
                      ` ${num(group.recordWarningProductCount)} products have sales-record notes to review.`}
                  </p>
                )}
                {exclusionCounts.size > 0 && (
                  <ul
                    className="list-inside list-disc space-y-1"
                    aria-label="Reasons products were left out"
                  >
                    {[...exclusionCounts].map(([reason, count]) => (
                      <li key={reason}>
                        {reason}: {num(count)} products.
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </details>
          </section>

          <div className="mb-3 text-sm">
            <h3 className="font-semibold">
              {effectiveCompare ? "Method comparison" : "Combined forecast"}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              {effectiveCompare
                ? `The chart compares ${num(group.comparison.productCount)} products with results for all three methods. The explanation above still describes all ${num(group.includedProductCount)} included products.`
                : `Adds the recommended estimate for the same ${num(group.includedProductCount)} products on each forecast date.`}
              {hasEstimate && ` Chart values are ${unit} per ${chartPeriod}.`}
            </p>
            {nativeView !== "daily" && group.grain === "daily" && (
              <p className="mt-1 text-xs text-muted">
                Weeks or months at the edges may cover only part of that period.
              </p>
            )}
          </div>
          <DemandChart
            points={chartPoints}
            showModels={effectiveCompare}
            method={effectiveCompare ? "ensemble" : "ma"}
            predictedLabel="Combined forecast"
            chartType={chartType}
            emptyMessage="No shared forecast dates are available for this group yet."
          />
          <p className="mt-4 rounded-xl border border-border bg-surface-2 p-3 text-xs leading-relaxed text-muted">
            The actual-sales line uses the same products wherever matching saved sales are
            available. A combined forecast range has not been calculated. Individual product ranges
            cannot simply be added to give a reliable overall range.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
