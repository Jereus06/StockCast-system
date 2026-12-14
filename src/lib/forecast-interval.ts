import type { ForecastPoint, ProductForecast } from "./types";

export function chartIntervalBounds(point: ForecastPoint): [number, number] | null {
  return Number.isFinite(point.p10) && Number.isFinite(point.p90) && point.p90 >= point.p10
    ? [point.p10, point.p90]
    : null;
}

export function intervalAvailability(
  forecast: ProductForecast,
  mode: "api" | "browser-demo",
): string {
  if (mode === "browser-demo")
    return [...forecast.holdout, ...forecast.future].some(
      (point) => chartIntervalBounds(point) !== null,
    )
      ? "Example sales range for demo data"
      : "No example sales range";
  if (!forecast.interval)
    return forecast.trainedWithMl
      ? "The estimated sales range could not be checked"
      : "Estimated sales range unavailable";
  if (!forecast.interval.available)
    return forecast.interval.calibrationSplit === "late_validation_reserved_after_selection" &&
      forecast.interval.calibrationObservations !== undefined &&
      forecast.interval.calibrationObservations < 10
      ? "Not enough records to estimate a range"
      : "Estimated sales range unavailable";
  if (forecast.forecastExpired) return "The estimated range covers dates that have ended";
  if (!forecast.future.some((point) => chartIntervalBounds(point) !== null))
    return "No estimated sales range for current dates";
  return forecast.interval.calibrationSplit === "late_validation_reserved_after_selection"
    ? "Estimated sales range available"
    : "Saved estimated sales range available";
}
