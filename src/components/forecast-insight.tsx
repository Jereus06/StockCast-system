import { DemandEvidence } from "@/components/demand-evidence";
import { quantity } from "@/lib/format";
import type { ProductForecast } from "@/lib/types";

export function ForecastInsight({
  forecast,
  unit,
  mode,
  demonstration = false,
  refreshAdvice,
}: {
  forecast?: ProductForecast;
  unit: string;
  mode: "api" | "browser-demo";
  demonstration?: boolean;
  refreshAdvice: string;
}) {
  const status = forecast?.forecastEvidence?.status;
  const isDemonstration = mode === "browser-demo" || demonstration;
  const dailySales = forecast?.dailyDemand;
  const hasEstimate =
    typeof dailySales === "number" && Number.isFinite(dailySales) && dailySales >= 0;
  const countingUnit = unit.trim() || "units";
  const dailySummary = !hasEstimate
    ? "No sales estimate is available yet."
    : dailySales === 0
      ? `The estimate is 0 ${countingUnit} per day. Sales can still happen.`
      : dailySales < 0.001
        ? `Less than 0.001 ${countingUnit} per day, on average.`
        : `About ${quantity(dailySales)} ${countingUnit} per day, on average.`;

  let expected = dailySummary;
  let reliability = "Accuracy has not been checked yet.";
  let nextStep = "Compare this estimate with recent sales and current stock before ordering.";

  // A saved number must not make an old or unavailable forecast sound current.
  if (forecast?.forecastExpired || status === "expired") {
    expected = "This forecast has ended. It no longer covers today's sales.";
    reliability = "An updated forecast is needed before planning stock.";
    nextStep = `To get an updated estimate, ${refreshAdvice}.`;
  } else if (status === "needs_refresh") {
    expected = "Sales records or settings changed after this forecast was saved.";
    reliability = "The saved estimate may no longer match your store's records.";
    nextStep = `To update the estimate, ${refreshAdvice}.`;
  } else if (
    !forecast ||
    forecast.demandAvailable === false ||
    status === "unavailable" ||
    !hasEstimate
  ) {
    expected = "No current sales estimate is available.";
    reliability = "An unavailable estimate does not mean there will be no sales.";
    nextStep = `Check sales records and missing dates, then ${refreshAdvice}.`;
  } else if (isDemonstration) {
    expected = `Sample forecast: ${dailySummary}`;
    reliability = "This uses sample data. It does not show verified results for your store.";
    nextStep = "Use this example to explore the app.";
  } else {
    const confidence = forecast.forecastConfidence;
    const level =
      status === "tested" && confidence?.policy === "past_test_wape_v1" ? confidence.level : null;
    if (level === "high") {
      reliability = "Past estimates were close to actual sales. Future sales can still differ.";
      nextStep = "Check current stock in Restock before deciding what to order.";
    } else if (level === "medium") {
      reliability = "Past estimates had some differences from actual sales. Use this as a guide.";
    } else if (level === "low") {
      reliability =
        "Use this estimate with care. Past checks were limited or showed larger errors.";
    } else if (status === "basic") {
      reliability =
        "This is a basic estimate from sales history. Accuracy has not been checked yet.";
    } else if (status === "tested") {
      reliability = "Past checks are available, but there is no saved confidence rating.";
    }

    if ((forecast.unknownDays ?? 0) > 0) {
      nextStep =
        "Check dates with missing sales records before planning stock. A blank date does not always mean no sales.";
    } else if (
      (forecast.excludedDays ?? 0) > 0 ||
      forecast.qualityWarnings?.some((warning) => warning.trim())
    ) {
      nextStep =
        "Open the forecast details and review the sales-record notes before planning stock.";
    }
  }

  return (
    <section
      aria-label="What this forecast means"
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
      {forecast && mode === "api" && (
        <details className="mt-4 border-t border-border pt-3">
          <summary className="cursor-pointer font-medium text-primary">
            See forecast details
          </summary>
          <DemandEvidence forecast={forecast} className="mt-3 space-y-2 text-sm text-muted" />
        </details>
      )}
    </section>
  );
}
