import { addDays, enumerateDays } from "@/lib/dates";
import type { ForecastPoint, Grain, PipelineResult, Product, ProductForecast } from "@/lib/types";
import { predictionKey } from "./chart";
import { mae, rmse } from "./metrics";
import { weekStartMonday } from "./prepare";

export type OverallForecastExclusion = {
  productId: string;
  productName: string;
  reason: string;
};

export type OverallModelMetrics = { mae: number; rmse: number };

export type OverallForecastComparison = {
  productCount: number;
  productIds: string[];
  testPeriods: number;
  testStart: string | null;
  testEnd: string | null;
  futureStart: string | null;
  futureEnd: string | null;
  points: ForecastPoint[];
  metrics: Record<"ma" | "xgb" | "ensemble", OverallModelMetrics> | null;
};

export type OverallForecastGroup = {
  id: string;
  unit: string;
  grain: Grain;
  catalogProductCount: number;
  includedProductCount: number;
  excludedProductCount: number;
  includedProductIds: string[];
  exclusions: OverallForecastExclusion[];
  futureStart: string | null;
  /** Inclusive final day, including all seven days of a native weekly period. */
  futureEnd: string | null;
  futurePeriods: number;
  expectedTotal: number | null;
  dailyAverage: number | null;
  /** Distinct saved future dates omitted when finding the shared continuous period. */
  trimmedFutureDates: number;
  operatingPoints: ForecastPoint[];
  historicalPeriods: number;
  testedProductCount: number;
  basicProductCount: number;
  uncheckedProductCount: number;
  recordWarningProductCount: number;
  comparison: OverallForecastComparison;
  partial: boolean;
};

type Entry = {
  product: Product;
  forecast: ProductForecast;
  future: Map<string, ForecastPoint>;
};

const modelKeys = ["ma", "xgb", "ensemble"] as const;
const quantityAvailable = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function blankPoint(date: string): ForecastPoint {
  return { date, actual: null, ma: NaN, xgb: NaN, ensemble: NaN, p10: NaN, p50: NaN, p90: NaN };
}

/** Duplicate dates have no unambiguous saved value, so omit them from historical comparisons. */
function historicalMap(
  forecast: ProductForecast,
  before: string,
  allModels: boolean,
): Map<string, ForecastPoint> {
  const rows = new Map<string, ForecastPoint>();
  const duplicateDates = new Set<string>();
  const seen = new Set<string>();
  for (const point of forecast.holdout) {
    if (seen.has(point.date)) duplicateDates.add(point.date);
    seen.add(point.date);
    const predictionsValid = allModels
      ? modelKeys.every((key) => quantityAvailable(point[key]))
      : quantityAvailable(point[predictionKey(forecast.method)]);
    if (
      validDate(point.date) &&
      point.date < before &&
      quantityAvailable(point.actual) &&
      predictionsValid
    )
      rows.set(point.date, point);
  }
  for (const date of duplicateDates) rows.delete(date);
  return rows;
}

function commonDates(maps: Map<string, ForecastPoint>[]): string[] {
  if (!maps.length) return [];
  return [...maps[0].keys()].filter((date) => maps.every((rows) => rows.has(date))).sort();
}

/** One fixed cohort, with the longest continuous future period; earlier periods break ties. */
function sharedDates(maps: Map<string, ForecastPoint>[], grain: Grain): string[] {
  const common = commonDates(maps);
  let best: string[] = [];
  let current: string[] = [];
  for (const date of common) {
    if (current.length && addDays(current[current.length - 1], grain === "weekly" ? 7 : 1) !== date)
      current = [];
    current.push(date);
    if (current.length > best.length) best = [...current];
  }
  return best;
}

function exclusionReason(product: Product, forecast: ProductForecast | undefined): string | null {
  if (!product.unit.trim()) return "Counting unit is missing";
  if (!forecast) return "No saved forecast";
  const status = forecast.forecastEvidence?.status;
  if (forecast.forecastExpired || status === "expired") return "Forecast expired";
  if (status === "needs_refresh") return "Sales records changed; refresh needed";
  if (forecast.demandAvailable === false || status === "unavailable")
    return "Sales estimate unavailable";
  const key = predictionKey(forecast.method);
  if (
    !forecast.future.length ||
    forecast.future.some((point) => !validDate(point.date) || !quantityAvailable(point[key])) ||
    new Set(forecast.future.map((point) => point.date)).size !== forecast.future.length
  )
    return "Forecast dates or quantities are incomplete";
  return null;
}

function sumOperating(
  entries: Entry[],
  maps: Map<string, ForecastPoint>[],
  dates: string[],
  historical: boolean,
): ForecastPoint[] {
  return dates.map((date) => ({
    ...blankPoint(date),
    actual: historical ? maps.reduce((sum, rows) => sum + rows.get(date)!.actual!, 0) : null,
    // A composite of the saved operating methods, not a newly fitted Moving Average.
    ma: entries.reduce(
      (sum, entry, index) => sum + maps[index].get(date)![predictionKey(entry.forecast.method)],
      0,
    ),
  }));
}

function emptyComparison(): OverallForecastComparison {
  return {
    productCount: 0,
    productIds: [],
    testPeriods: 0,
    testStart: null,
    testEnd: null,
    futureStart: null,
    futureEnd: null,
    points: [],
    metrics: null,
  };
}

function compareModels(
  entries: Entry[],
  futureDates: string[],
  grain: Grain,
): OverallForecastComparison {
  if (!futureDates.length) return emptyComparison();
  const comparable = entries
    .filter(
      (entry) =>
        entry.forecast.trainedWithMl &&
        futureDates.every((date) =>
          modelKeys.every((key) => quantityAvailable(entry.future.get(date)![key])),
        ),
    )
    .map((entry) => ({ entry, history: historicalMap(entry.forecast, futureDates[0], true) }))
    .filter(({ history }) => history.size > 0);
  const testDates = commonDates(comparable.map(({ history }) => history));
  if (!testDates.length) return emptyComparison();
  const sumModels = (dates: string[], historical: boolean): ForecastPoint[] =>
    dates.map((date) => {
      const rows = comparable.map(({ entry, history }) =>
        (historical ? history : entry.future).get(date)!,
      );
      return {
        ...blankPoint(date),
        actual: historical ? rows.reduce((sum, point) => sum + point.actual!, 0) : null,
        ma: rows.reduce((sum, point) => sum + point.ma, 0),
        xgb: rows.reduce((sum, point) => sum + point.xgb, 0),
        ensemble: rows.reduce((sum, point) => sum + point.ensemble, 0),
      };
    });
  const historical = sumModels(testDates, true);
  const actual = historical.map((point) => point.actual!);
  const scores = (key: (typeof modelKeys)[number]): OverallModelMetrics => ({
    mae: mae(
      actual,
      historical.map((point) => point[key]),
    ),
    rmse: rmse(
      actual,
      historical.map((point) => point[key]),
    ),
  });
  return {
    productCount: comparable.length,
    productIds: comparable.map(({ entry }) => entry.product.id),
    testPeriods: testDates.length,
    testStart: testDates[0],
    testEnd: addDays(testDates[testDates.length - 1], grain === "weekly" ? 6 : 0),
    futureStart: futureDates[0],
    futureEnd: addDays(futureDates[futureDates.length - 1], grain === "weekly" ? 6 : 0),
    points: [...historical, ...sumModels(futureDates, false)],
    // Score errors after summing identical product/date pairs, never average product scores.
    metrics: { ma: scores("ma"), xgb: scores("xgb"), ensemble: scores("ensemble") },
  };
}

/** Summarize saved forecasts without refitting, changing winners, or inventing missing sales. */
export function buildOverallForecastGroups(
  products: Product[],
  result?: PipelineResult | null,
): OverallForecastGroup[] {
  const groups = new Map<string, { unit: string; grain: Grain; products: Product[] }>();
  for (const product of products) {
    if (product.isActive === false) continue;
    const unit = product.unit.trim().replace(/\s+/g, " ").toLowerCase() || "unspecified unit";
    const grain = result?.byProduct[product.id]?.grain ?? "daily";
    const id = JSON.stringify([unit, grain]);
    const group = groups.get(id) ?? { unit, grain, products: [] };
    group.products.push(product);
    groups.set(id, group);
  }
  return [...groups.entries()]
    .map(([id, group]): OverallForecastGroup => {
      const exclusions: OverallForecastExclusion[] = [];
      let entries: Entry[] = [];
      for (const product of group.products) {
        const forecast = result?.byProduct[product.id];
        const reason = exclusionReason(product, forecast);
        if (reason || !forecast) {
          exclusions.push({
            productId: product.id,
            productName: product.name,
            reason: reason ?? "No saved forecast",
          });
        } else {
          entries.push({
            product,
            forecast,
            future: new Map(forecast.future.map((point) => [point.date, point])),
          });
        }
      }
      const futureDates = sharedDates(
        entries.map((entry) => entry.future),
        group.grain,
      );
      const savedDates = new Set(entries.flatMap((entry) => [...entry.future.keys()]));
      const trimmedFutureDates = savedDates.size - futureDates.length;
      if (!futureDates.length) {
        for (const entry of entries)
          exclusions.push({
            productId: entry.product.id,
            productName: entry.product.name,
            reason: "No forecast dates shared by these products",
          });
        entries = [];
      }
      const historyMaps = entries.map((entry) =>
        historicalMap(entry.forecast, futureDates[0], false),
      );
      const historicalDates = commonDates(historyMaps);
      const future = sumOperating(
        entries,
        entries.map((entry) => entry.future),
        futureDates,
        false,
      );
      const total = future.length ? future.reduce((sum, point) => sum + point.ma, 0) : NaN;
      const expectedTotal = Number.isFinite(total) ? total : null;
      const testedProductCount = entries.filter(
        (entry) => entry.forecast.forecastEvidence?.status === "tested",
      ).length;
      const basicProductCount = entries.filter(
        (entry) =>
          entry.forecast.forecastEvidence?.status === "basic" ||
          (!entry.forecast.forecastEvidence && !entry.forecast.trainedWithMl),
      ).length;
      return {
        id,
        unit: group.unit,
        grain: group.grain,
        catalogProductCount: group.products.length,
        includedProductCount: entries.length,
        excludedProductCount: exclusions.length,
        includedProductIds: entries.map((entry) => entry.product.id),
        exclusions,
        futureStart: futureDates[0] ?? null,
        futureEnd: futureDates.length
          ? addDays(futureDates[futureDates.length - 1], group.grain === "weekly" ? 6 : 0)
          : null,
        futurePeriods: futureDates.length,
        expectedTotal,
        dailyAverage:
          expectedTotal === null
            ? null
            : expectedTotal / (futureDates.length * (group.grain === "weekly" ? 7 : 1)),
        trimmedFutureDates,
        operatingPoints: [...sumOperating(entries, historyMaps, historicalDates, true), ...future],
        historicalPeriods: historicalDates.length,
        testedProductCount,
        basicProductCount,
        uncheckedProductCount: entries.length - testedProductCount - basicProductCount,
        recordWarningProductCount: entries.filter(
          (entry) =>
            (entry.forecast.unknownDays ?? 0) > 0 ||
            (entry.forecast.excludedDays ?? 0) > 0 ||
            entry.forecast.qualityWarnings?.some((warning) => warning.trim()),
        ).length,
        comparison: compareModels(entries, futureDates, group.grain),
        partial: exclusions.length > 0 || trimmedFutureDates > 0,
      };
    })
    .sort((a, b) => a.unit.localeCompare(b.unit, "en") || a.grain.localeCompare(b.grain, "en"));
}

function withGaps(points: ForecastPoint[], grain: Grain): ForecastPoint[] {
  const result: ForecastPoint[] = [];
  for (const point of points) {
    const previous = result[result.length - 1];
    // One missing marker is enough to prevent the chart connecting separate test/future periods.
    if (previous && addDays(previous.date, grain === "weekly" ? 7 : 1) < point.date)
      result.push(blankPoint(addDays(previous.date, grain === "weekly" ? 7 : 1)));
    result.push(point);
  }
  return result;
}

function periodTotals(points: ForecastPoint[], monthly: boolean): ForecastPoint[] {
  if (!points.length) return [];
  const buckets = new Map<string, ForecastPoint[]>();
  const byDate = new Map(points.map((point) => [point.date, point]));
  // A missing past day makes that bucket unavailable, rather than silently undercounting it.
  for (const date of enumerateDays(points[0].date, points[points.length - 1].date)) {
    const point = byDate.get(date) ?? blankPoint(date);
    const key = monthly ? point.date.slice(0, 7) : weekStartMonday(point.date);
    const batch = buckets.get(key) ?? [];
    batch.push(point);
    buckets.set(key, batch);
  }
  return [...buckets.values()].map((batch) => {
    const total = (key: "actual" | "ma" | "xgb" | "ensemble") =>
      batch.every((point) => quantityAvailable(point[key]))
        ? batch.reduce((sum, point) => sum + point[key]!, 0)
        : NaN;
    const actual = total("actual");
    return {
      ...blankPoint(batch[0].date),
      actual: Number.isFinite(actual) ? actual : null,
      ma: total("ma"),
      xgb: total("xgb"),
      ensemble: total("ensemble"),
    };
  });
}

/** Group only complete shared dates; test and future periods stay separate, including edge buckets. */
export function projectOverallForecastPoints(
  group: OverallForecastGroup,
  view: "daily" | "weekly" | "monthly",
  comparison = false,
): ForecastPoint[] {
  const points = comparison ? group.comparison.points : group.operatingPoints;
  if (group.grain === "weekly" || view === "daily") return withGaps(points, group.grain);
  const historical = points.filter((point) => point.actual !== null);
  const future = points.filter((point) => point.actual === null);
  const lastHistorical = historical[historical.length - 1];
  const gap =
    lastHistorical && future[0] && addDays(lastHistorical.date, 1) < future[0].date
      ? [blankPoint(addDays(lastHistorical.date, 1))]
      : [];
  // Do not sum per-product intervals: their correlation and combined coverage are unknown.
  return [
    ...periodTotals(historical, view === "monthly"),
    ...gap,
    ...periodTotals(future, view === "monthly"),
  ];
}
