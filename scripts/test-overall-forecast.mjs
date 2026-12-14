import assert from "node:assert/strict";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  logLevel: "silent",
  server: { middlewareMode: true, watch: null },
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
});
after(() => server.close());
const { buildOverallForecastGroups, projectOverallForecastPoints } = await server.ssrLoadModule(
  "/src/lib/forecast/overall.ts",
);

const product = (id, unit = "bottle", patch = {}) => ({ id, name: id, unit, ...patch });
const point = (date, ma, xgb = ma, ensemble = ma, actual = null) => ({
  date,
  actual,
  ma,
  xgb,
  ensemble,
  p10: 0,
  p50: ma,
  p90: ma + 10,
});
const forecast = (future, patch = {}) => ({
  future,
  holdout: [],
  grain: "daily",
  method: "ma",
  trainedWithMl: true,
  forecastEvidence: { status: "tested" },
  ...patch,
});
const groups = (products, byProduct) => buildOverallForecastGroups(products, { byProduct });

test("overall forecasts separate counting units and native grains while excluding inactive products", () => {
  const products = [
    product("a", " Bottle "),
    product("b", "BOTTLE"),
    product("p", "piece"),
    product("w"),
    product("archived", "bottle", { isActive: false }),
  ];
  const result = groups(products, {
    a: forecast([point("2026-10-28", 2)]),
    b: forecast([point("2026-10-28", 3)]),
    p: forecast([point("2026-10-28", 9)]),
    w: forecast([point("2026-10-26", 14)], { grain: "weekly" }),
    archived: forecast([point("2026-10-28", 1000)]),
  });
  assert.equal(result.length, 3);
  const bottles = result.find((group) => group.unit === "bottle" && group.grain === "daily");
  assert.equal(bottles.catalogProductCount, 2);
  assert.equal(bottles.expectedTotal, 5);
  assert.equal(result.find((group) => group.unit === "piece").expectedTotal, 9);
  const weekly = result.find((group) => group.grain === "weekly");
  assert.equal(weekly.futureEnd, "2026-11-01");
  assert.equal(weekly.dailyAverage, 2);
});

test("overall forecasts sum saved operating methods over one fixed shared continuous period", () => {
  const a = ["2026-10-28", "2026-10-29", "2026-10-31", "2026-11-01"].map((date) =>
    point(date, 2, 9),
  );
  const b = ["2026-10-28", "2026-10-29", "2026-10-31", "2026-11-01"].map((date) =>
    point(date, 20, 4),
  );
  const [group] = groups([product("a"), product("b")], {
    a: forecast(a),
    b: forecast(b, { method: "xgb" }),
  });
  assert.equal(group.futureStart, "2026-10-28");
  assert.equal(group.futureEnd, "2026-10-29");
  assert.equal(group.expectedTotal, 12);
  assert.equal(group.trimmedFutureDates, 2);
  assert.equal(group.partial, true);
  assert.deepEqual(
    group.operatingPoints.map((row) => row.ma),
    [6, 6],
  );
  assert(group.operatingPoints.every((row) => Number.isNaN(row.p10) && Number.isNaN(row.p90)));
});

test("combined comparison scores use summed matched daily errors instead of average product errors", () => {
  const future = [point("2026-10-28", 2, 3, 2.5)];
  const [group] = groups([product("a"), product("b")], {
    a: forecast(future, {
      maMae: 999,
      holdout: [point("2026-10-26", 3, 4, 3.5, 1), point("2026-10-27", 3, 0, 1.5, 1)],
    }),
    b: forecast(future, {
      maMae: 999,
      holdout: [point("2026-10-26", 2, 3, 2.5, 4), point("2026-10-27", 2, 3, 2.5, 4)],
    }),
  });
  assert.equal(group.comparison.productCount, 2);
  assert.equal(group.comparison.testPeriods, 2);
  assert.deepEqual(group.comparison.metrics.ma, { mae: 0, rmse: 0 });
  assert.deepEqual(group.comparison.metrics.xgb, { mae: 2, rmse: 2 });
  assert.deepEqual(group.comparison.metrics.ensemble, { mae: 1, rmse: 1 });
});

test("missing, stale, and duplicate-date forecasts are excluded while a real zero remains usable", () => {
  const [group] = groups(
    [product("zero"), product("missing"), product("stale"), product("duplicate")],
    {
      zero: forecast([point("2026-10-28", 0)]),
      stale: forecast([point("2026-10-28", 50)], { forecastEvidence: { status: "needs_refresh" } }),
      duplicate: forecast([point("2026-10-28", 2), point("2026-10-28", 3)]),
    },
  );
  assert.equal(group.expectedTotal, 0);
  assert.equal(group.includedProductCount, 1);
  assert.equal(group.excludedProductCount, 3);
  assert.deepEqual(group.includedProductIds, ["zero"]);
  assert.equal(group.comparison.metrics, null);
});

test("no common future dates leaves the total unavailable instead of changing product membership", () => {
  const [group] = groups([product("a"), product("b")], {
    a: forecast([point("2026-10-28", 2)]),
    b: forecast([point("2026-10-29", 3)]),
  });
  assert.equal(group.expectedTotal, null);
  assert.equal(group.includedProductCount, 0);
  assert.equal(group.excludedProductCount, 2);
  assert.deepEqual(group.operatingPoints, []);
});

test("overall historical comparisons require actuals and all three methods on the same dates", () => {
  const future = [point("2026-10-28", 1)];
  const [group] = groups([product("a"), product("b")], {
    a: forecast(future, {
      holdout: [
        point("2026-10-25", 1, 1, 1, 1),
        point("2026-10-26", 1, 1, 1, 1),
        point("2026-10-27", 1, 1, 1, 1),
      ],
    }),
    b: forecast(future, {
      holdout: [point("2026-10-26", 1, 1, 1, 1), point("2026-10-27", 1, 1, 1, null)],
    }),
  });
  assert.equal(group.comparison.testPeriods, 1);
  assert.equal(group.comparison.testStart, "2026-10-26");
  assert.equal(group.comparison.testEnd, "2026-10-26");
});

test("unknown historical days break daily lines and keep grouped actual totals unavailable", () => {
  const [group] = groups([product("a")], {
    a: forecast([point("2026-10-28", 4)], {
      holdout: [point("2026-10-25", 1, 1, 1, 1), point("2026-10-27", 2, 2, 2, 2)],
    }),
  });
  const daily = projectOverallForecastPoints(group, "daily");
  const gap = daily.find((row) => row.date === "2026-10-26");
  assert.equal(gap.actual, null);
  assert(Number.isNaN(gap.ma));
  assert.equal(projectOverallForecastPoints(group, "monthly")[0].actual, null);
  assert.equal(projectOverallForecastPoints(group, "monthly").at(-1).ma, 4);
});
