import { PaginatedList } from "@/components/paginated-list";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import {
  CalendarDays,
  CalendarRange,
  ChevronDown,
  Download,
  FileText,
  Package2,
  Printer,
  ReceiptText,
  Search,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SalesReportChart } from "@/components/sales-report-chart";
import { ReportForecastPanels } from "@/components/report-forecast-panels";
import { RestockingSummary } from "@/components/restocking-summary";
import { ReportList } from "@/components/report-list";
import type { ReportModel } from "@/lib/sales-forecast";
import type { SalesReportChartType } from "@/lib/sales-report-chart";
import { useAppStore } from "@/lib/store";
import { useForecast } from "@/components/forecast-context";
import { summarizeDailySales } from "@/lib/daily-sales";
import { businessDateISO } from "@/lib/dates";
import { peso, quantity, num } from "@/lib/format";
import { downloadCsv } from "@/lib/report-download";
import "./sales-report-print.css";

export const Route = createFileRoute("/sales-report")({ component: SalesReportPage });

function validReportDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

type DatePreset = "all" | "today" | "week" | "month" | "custom";

function reportDateLabel(value: string) {
  if (!validReportDate(value)) return value || "Choose a date";
  return new Intl.DateTimeFormat("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function SalesReportPage() {
  const products = useAppStore((state) => state.products);
  const sales = useAppStore((state) => state.sales);
  const movements = useAppStore((state) => state.inventoryMovements);
  const timezone = useAppStore((state) => state.settings.timezone);
  const storeName = useAppStore((state) => state.settings.storeName);
  const dataMode = useAppStore((state) => state.dataMode);
  const dataOrigin = useAppStore((state) => state.dataOrigin);
  const salesWarning = useAppStore((state) => state.importRefreshWarning);
  const sampleData = dataMode === "browser-demo" || dataOrigin === "demo";
  const today = businessDateISO(timezone);
  const { result: forecastResult } = useForecast();
  const dates = useMemo(
    () =>
      [
        ...sales.map((sale) => sale.date),
        ...movements
          .filter((movement) => movement.movementType === "receipt")
          .map((movement) => movement.movementDate),
      ]
        .filter((date) => validReportDate(date) && date <= today)
        .sort(),
    [sales, movements, today],
  );
  const [dateMode, setDateMode] = useState<"day" | "range">("range");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [dayDraft, setDayDraft] = useState<string | null>(null);
  const [fromDraft, setFromDraft] = useState<string | null>(null);
  const [toDraft, setToDraft] = useState<string | null>(null);
  const selectedDay = dayDraft ?? today;
  const rangeFrom = fromDraft ?? dates[0] ?? today;
  const rangeTo = toDraft ?? today;
  const weekStart = new Date(`${today}T12:00:00Z`);
  weekStart.setUTCDate(weekStart.getUTCDate() - 6);
  const from =
    datePreset === "today"
      ? today
      : datePreset === "week"
        ? weekStart.toISOString().slice(0, 10)
        : datePreset === "month"
          ? `${today.slice(0, 7)}-01`
          : datePreset === "all"
            ? dates[0] ?? today
            : dateMode === "day" ? selectedDay : rangeFrom;
  const to = datePreset === "custom" ? (dateMode === "day" ? selectedDay : rangeTo) : today;
  const [productId, setProductId] = useState("all");
  const [category, setCategory] = useState("all");
  const [unit, setUnit] = useState("all");
  const [model, setModel] = useState<ReportModel>("operating");
  const [chartType, setChartType] = useState<SalesReportChartType>("bar");
  const [showForecasts, setShowForecasts] = useState(false);
  const [generatedAt, setGeneratedAt] = useState(() => new Date().toISOString());
  const categories = [...new Set(products.map((product) => product.category))].sort((a, b) =>
    a.localeCompare(b),
  );
  const availableProducts = products.filter(
    (product) =>
      (category === "all" || product.category === category) &&
      (unit === "all" || product.unit === unit),
  );
  const selectedProductIds = useMemo(() => {
    const matching = products.filter(
      (product) =>
        (unit === "all" || product.unit === unit) &&
        (category === "all" || product.category === category),
    );
    return new Set(
      matching
        .filter((product) => productId === "all" || product.id === productId)
        .map((product) => product.id),
    );
  }, [products, productId, unit, category]);
  const filteredSales = useMemo(
    () => sales.filter((sale) => selectedProductIds.has(sale.productId)),
    [sales, selectedProductIds],
  );
  const summary = useMemo(
    () => summarizeDailySales(filteredSales, products, from, to),
    [filteredSales, products, from, to],
  );
  const productRanking = [...summary.products].sort(
    (a, b) => a.unit.localeCompare(b.unit) || b.quantity - a.quantity,
  );
  const selectedProducts = products.filter((product) => selectedProductIds.has(product.id));
  const recordedRevenue = summary.recordCount === 0 ? 0 : summary.totalAmount;
  const revenueNote =
    summary.recordCount === 0
      ? "No sales recorded for these dates and products"
      : summary.unpricedCount
        ? `Incomplete: ${summary.unpricedCount} ${summary.unpricedCount === 1 ? "sale has" : "sales have"} no saved selling price`
        : "Based on selling prices saved with each sale";
  const validRange = validReportDate(from) && validReportDate(to) && from <= to && to <= today;
  const categoryLabel = category === "all" ? "All categories" : category || "No category";
  const productLabel = productId === "all"
    ? "All products"
    : products.find((product) => product.id === productId)?.name ?? "Product no longer available";
  const unitLabel = unit === "all" ? "All counting units" : unit;
  const scopeLabel = `${categoryLabel} · ${productLabel} · ${unitLabel}`;
  const generatedLabel = new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(generatedAt));

  useEffect(() => {
    const previous = document.body.getAttribute("data-sales-report");
    document.body.setAttribute("data-sales-report", "true");
    const beforePrint = () => flushSync(() => setGeneratedAt(new Date().toISOString()));
    window.addEventListener("beforeprint", beforePrint);
    return () => {
      window.removeEventListener("beforeprint", beforePrint);
      if (previous == null) document.body.removeAttribute("data-sales-report");
      else document.body.setAttribute("data-sales-report", previous);
    };
  }, []);

  function resetFilters() {
    setDatePreset("all");
    setDateMode("range");
    setDayDraft(null);
    setFromDraft(null);
    setToDraft(null);
    setCategory("all");
    setProductId("all");
    setUnit("all");
    setChartType("bar");
    setModel("operating");
    setShowForecasts(false);
  }

  function exportProducts() {
    if (!validRange || !productRanking.length || salesWarning) return;
    const exportedAt = new Date().toISOString();
    downloadCsv(`stockcast-sales-summary-${from}-to-${to}.csv`, [
      "Store Name", "Report Start Date", "Report End Date", "Category Filter", "Product Filter",
      "Counting Unit Filter", "Data Type", "Generated At (UTC)", "SKU", "Product Name", "Category",
      "Product Status", "Counting Unit", "Quantity Sold", "Sales Amount (PHP, Saved Prices Only)",
      "Sales Records", "Sales Records Without a Saved Price", "Sales Amount Status",
    ], productRanking.map((row) => [
      storeName, from, to, categoryLabel, productLabel, unitLabel, sampleData ? "Sample data" : "Store records", exportedAt,
      row.sku, row.name, products.find((product) => product.id === row.productId)?.category ?? "",
      row.isActive ? "Active" : "Inactive", row.unit, row.quantity, row.totalAmount, row.recordCount,
      row.unpricedCount, row.totalAmount == null ? "Unavailable: no saved prices"
        : row.unpricedCount ? "Incomplete: some sales have no saved price" : "Complete",
    ]));
  }

  return (
    <div className="sales-report page-enter mx-auto flex max-w-6xl flex-col gap-6">
      <header className="report-title relative overflow-hidden motorshop-panel rounded-3xl bg-ink px-5 py-6 text-primary-foreground sm:px-7 sm:py-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-12 size-72 rounded-full border border-white/10"
        />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-2xl">
            <p className="mb-3 flex items-center gap-2 text-xs font-medium tracking-[0.18em] text-white/90 uppercase">
              <FileText className="size-4" aria-hidden="true" /> {storeName}
            </p>
            <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
              Sales report
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-white/90">
              See how much you sold, the money from those sales, and your restocking costs.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-2 text-xs text-white/90">
            <CalendarDays className="size-4" aria-hidden="true" />
            {from === to ? "One-day report" : "Report by date"}
          </span>
        </div>
      </header>

      <Card className="report-screen-only relative z-30">
        <CardHeader className="gap-4 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <CalendarRange className="size-5 text-primary" aria-hidden="true" /> Report filters
            </CardTitle>
            <CardDescription className="text-xs leading-relaxed">
              Choose which dates and products to include. Results update as you choose.
            </CardDescription>
          </div>
          <div
            role="group"
            aria-label="Report date selection mode"
            className="inline-flex max-w-full shrink-0 gap-1 self-start rounded-xl border border-border bg-surface-2/60 p-1 sm:self-center"
          >
            <Button
              type="button"
              size="sm"
              variant={dateMode === "day" ? "default" : "outline"}
              className="rounded-lg px-3 text-xs"
              aria-pressed={dateMode === "day"}
              onClick={() => {
                setDayDraft(to);
                setDateMode("day");
                setDatePreset("custom");
              }}
            >
              Single day
            </Button>
            <Button
              type="button"
              size="sm"
              variant={dateMode === "range" ? "default" : "outline"}
              className="rounded-lg px-3 text-xs"
              aria-pressed={dateMode === "range"}
              onClick={() => {
                setFromDraft(from);
                setToDraft(to);
                setDateMode("range");
                setDatePreset("custom");
              }}
            >
              Date range
            </Button>
          </div>
        </CardHeader>
        <CardContent
          className="relative z-50 grid gap-4 border-t border-border/70 pt-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3" role="group" aria-label="Quick date choices">
            {([
              ["all", "All dates"], ["today", "Today"], ["week", "Last 7 days"],
              ["month", "This month"], ["custom", "Custom dates"],
            ] as const).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={datePreset === value ? "default" : "outline"}
                aria-pressed={datePreset === value}
                onClick={() => {
                  if (value === "custom") {
                    setFromDraft(from);
                    setToDraft(to);
                  }
                  setDatePreset(value);
                  setDateMode("range");
                }}
              >
                {label}
              </Button>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={resetFilters}>Reset filters</Button>
          </div>
          {dateMode === "day" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="report-date">Report date</Label>
              <Input
                id="report-date"
                type="date"
                min="0001-01-01"
                max={today}
                value={selectedDay}
                onChange={(event) => {
                  setDayDraft(event.target.value);
                  setDatePreset("custom");
                }}
              />
            </div>
          ) : (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="report-from">Start date</Label>
                <Input
                  id="report-from"
                  type="date"
                  min="0001-01-01"
                  max={today}
                  value={from}
                  onChange={(event) => {
                    setFromDraft(event.target.value);
                    setToDraft(to);
                    setDatePreset("custom");
                  }}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="report-to">End date</Label>
                <Input
                  id="report-to"
                  type="date"
                  min="0001-01-01"
                  max={today}
                  value={to}
                  onChange={(event) => {
                    setToDraft(event.target.value);
                    setFromDraft(from);
                    setDatePreset("custom");
                  }}
                />
              </div>
            </>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="report-category">Category</Label>
            <Select
              id="report-category"
              value={category}
              onChange={(event) => {
                const next = event.target.value;
                setCategory(next);
                if (next !== "all" && products.find((product) => product.id === productId)?.category !== next) {
                  setProductId("all");
                }
              }}
            >
              <option value="all">All categories</option>
              {categories.map((item) => <option key={item} value={item}>{item || "No category"}</option>)}
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="report-unit">Unit (e.g. piece, can, box)</Label>
            <Select
              id="report-unit"
              value={unit}
              onChange={(event) => {
                const nextUnit = event.target.value;
                setUnit(nextUnit);
                if (
                  nextUnit !== "all" &&
                  products.find((product) => product.id === productId)?.unit !== nextUnit
                )
                  setProductId("all");
              }}
            >
              <option value="all">All counting units</option>
              {[...new Set(products.map((product) => product.unit))].map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
            <p className="text-xs text-muted">Filters products by how you count or measure them.</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="report-product">Product</Label>
            <ProductPicker
              products={availableProducts}
              selectedId={productId}
              onChange={(id) => {
                setProductId(id);
                const product = products.find((item) => item.id === id);
                if (product) setUnit(product.unit);
              }}
            />
            <p className="text-xs text-muted">
              Products match the category and unit above. Inactive products remain available for past reports.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 pt-6">
          <p className="font-medium">
            {validRange
              ? `${reportDateLabel(from)}${from === to ? "" : ` to ${reportDateLabel(to)}`}`
              : "Choose valid report dates"}
          </p>
          <p className="text-sm text-muted">{scopeLabel}</p>
          <p className="text-xs text-muted">
            Dates use {timezone}. Chart and product order: quantity sold.
          </p>
          {sampleData && <p className="text-sm font-medium">Sample data — these are demonstration records.</p>}
          {salesWarning && (
            <p role="alert" className="text-sm text-danger">
              Sales may be out of date. Refresh the saved sales before downloading or printing this report.
            </p>
          )}
          <p className="report-print-only text-xs">Generated {generatedLabel} ({timezone}).</p>
          <div className="report-screen-only flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={!validRange || !productRanking.length || Boolean(salesWarning)} onClick={exportProducts}>
              <Download className="size-4" aria-hidden="true" /> Download product summary (CSV)
            </Button>
            <Button type="button" variant="outline" disabled={!validRange || Boolean(salesWarning)} onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden="true" /> Print / Save as PDF
            </Button>
          </div>
          <p className="report-screen-only text-xs text-muted">
            The CSV includes every matching product in the table. Print includes all report rows,
            including forecasts if you choose to show them. Choose Save as PDF in your browser's print window.
          </p>
        </CardContent>
      </Card>

      {!validRange ? (
        <Card>
          <CardContent className="pt-6 text-sm text-muted">
            {dateMode === "day"
              ? "Choose a valid report date on or before today."
              : "Choose a valid date range ending on or before today."}
          </CardContent>
        </Card>
      ) : (
        <>
          <section aria-label="Sales summary" className="grid auto-rows-fr gap-3 sm:grid-cols-3">
            <Summary
              label="Quantity sold"
              icon={Package2}
              note="Each unit is counted separately"
              totals={summary.totals}
            />
            <Summary
              label="Sales amount"
              icon={Wallet}
              value={peso(recordedRevenue)}
              note={revenueNote}
            />
            <Summary
              label="Sales records"
              icon={ReceiptText}
              value={num(summary.recordCount)}
              note="How many sales records were saved. One customer can have several records."
            />
          </section>

          <RestockingSummary sales={summary} productIds={selectedProductIds} from={from} to={to} />

          <Card className="report-chart">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1.5">
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="size-5" />
                  {chartType === "pie" ? "Sales by product" : "Sales trend"}
                </CardTitle>
                <CardDescription>
                  {chartType === "pie"
                    ? "Each product’s share of quantities sold. Choose one unit to compare products."
                    : "Quantity sold each day. Different units are shown separately."}
                </CardDescription>
              </div>
              <div className="report-screen-only grid w-full gap-1.5 sm:w-44 sm:shrink-0">
                <Label htmlFor="report-chart-type">Chart type</Label>
                <Select
                  id="report-chart-type"
                  value={chartType}
                  onChange={(event) => setChartType(event.target.value as SalesReportChartType)}
                >
                  <option value="bar">Bar</option>
                  <option value="line">Line</option>
                  <option value="area">Area</option>
                  <option value="pie">Pie — product share</option>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              <SalesReportChart
                rows={summary.rows}
                products={summary.products}
                chartType={chartType}
                view="quantity"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sales by product</CardTitle>
              <CardDescription>
                Products with the most sales, grouped by unit.{" "}
                {revenueNote}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ReportList
                items={productRanking}
                resetKey={JSON.stringify([from, to, category, productId, unit])}
                itemLabel="products"
              >
                {(pageItems) => (
                  <div className="record-scroll" tabIndex={0}>
                    {productRanking.length ? (
                      <table
                        aria-label="Sales by product"
                        className="w-full min-w-[42rem] table-fixed text-left text-sm"
                      >
                        <colgroup>
                          <col className="w-[46%]" />
                          <col className="w-[18%]" />
                          <col className="w-[22%]" />
                          <col className="w-[14%]" />
                        </colgroup>
                        <thead className="text-xs tracking-wide text-muted uppercase">
                          <tr>
                            <th scope="col" className="px-4 py-3 font-medium">
                              Product
                            </th>
                            <th scope="col" className="px-4 py-3 text-center font-medium">
                              Quantity sold
                            </th>
                            <th scope="col" className="px-4 py-3 text-center font-medium">
                              Sales amount
                            </th>
                            <th scope="col" className="px-4 py-3 text-center font-medium">
                              Sales records
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {pageItems.map((row) => (
                            <tr key={row.productId} className="border-t border-border">
                              <td className="px-4 py-3 [overflow-wrap:anywhere]">
                                {row.name}
                                {!row.isActive && " (Inactive)"}
                                <span className="ml-2 text-xs text-muted">{row.sku}</span>
                              </td>
                              <td className="px-4 py-3 text-center tabular">
                                {quantity(row.quantity)} {row.unit}
                              </td>
                              <td className="px-4 py-3 text-center tabular">
                                {peso(row.totalAmount)}
                                {row.unpricedCount > 0 && (
                                  <small className="block">
                                    Incomplete: {row.unpricedCount}{" "}
                                    {row.unpricedCount === 1 ? "sale has" : "sales have"} no saved
                                    price
                                  </small>
                                )}
                              </td>
                              <td className="px-4 py-3 text-center tabular">
                                {num(row.recordCount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <p className="text-sm text-muted">No product sales match these filters.</p>
                    )}
                  </div>
                )}
              </ReportList>
            </CardContent>
          </Card>

          <p className="text-xs text-muted">
            Only recorded sales are included. Missing records do not mean zero sales.
          </p>

          <section className="space-y-4" aria-label="Forecast comparison and estimates">
            <Card>
              <CardHeader>
                <CardTitle>Forecasts and future estimates</CardTitle>
                <CardDescription>
                  Optional: compare past estimates with saved sales, or view possible future sales amounts.
                  Future estimates have their own dates and are separate from the recorded totals above.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  type="button"
                  variant="outline"
                  className="report-screen-only"
                  aria-expanded={showForecasts}
                  aria-controls={showForecasts ? "report-forecast-details" : undefined}
                  onClick={() => setShowForecasts((value) => !value)}
                >
                  {showForecasts ? "Hide forecasts and estimates" : "Show forecasts and estimates"}
                </Button>
                {!showForecasts && <p className="report-print-only text-sm">Forecasts were not included in this report.</p>}
              </CardContent>
            </Card>
            {showForecasts && (
              <div id="report-forecast-details" className="space-y-4">
                <ReportForecastPanels
                  products={selectedProducts}
                  result={forecastResult}
                  today={today}
                  from={from}
                  to={to}
                  model={model}
                  onModelChange={setModel}
                  browserDemo={dataMode === "browser-demo"}
                />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Summary({
  label,
  value,
  totals,
  icon: Icon,
  note,
}: {
  label: string;
  value?: string;
  totals?: { unit: string; quantity: number }[];
  icon: LucideIcon;
  note: string;
}) {
  return (
    <Card role="group" aria-label={label} className="min-w-0">
      <CardContent className="grid h-full min-h-[13rem] grid-rows-[auto_1fr_auto] gap-3 p-4 sm:p-5">
        <div className="flex min-h-11 min-w-0 items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/7 text-primary">
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <p className="min-w-0 text-xs leading-snug font-medium text-muted [overflow-wrap:anywhere]">
            {label}
          </p>
        </div>
        <div className="min-w-0 self-center">
          {totals?.length ? (
            <dl aria-label="Units sold by counting unit" className="space-y-1.5">
              {totals.map((row) => (
                <div
                  key={row.unit}
                  className="flex min-w-0 items-baseline justify-between gap-2 rounded-lg bg-surface-2/65 px-2.5 py-1.5"
                >
                  <dt className="order-2 min-w-0 max-w-[65%] text-right text-xs leading-snug text-muted [overflow-wrap:anywhere]">
                    {row.unit || "Unspecified unit"}
                  </dt>
                  <dd className="order-1 min-w-0 text-lg leading-snug font-semibold tabular [overflow-wrap:anywhere]">
                    {quantity(row.quantity)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="min-w-0 text-[clamp(1.05rem,1.7vw,1.75rem)] leading-tight font-semibold tracking-tight tabular [overflow-wrap:anywhere]">
              {value ?? "0"}
            </p>
          )}
        </div>
        <p className="min-h-8 border-t border-border/70 pt-2 text-[11px] leading-relaxed text-muted">
          {note}
        </p>
      </CardContent>
    </Card>
  );
}

function ProductPicker({
  products,
  selectedId,
  onChange,
}: {
  products: ReturnType<typeof useAppStore.getState>["products"];
  selectedId: string;
  onChange: (productId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const activeProducts = products;
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleProducts = activeProducts.filter(
    (product) =>
      !normalizedQuery ||
      product.name.toLocaleLowerCase().includes(normalizedQuery) ||
      [product.sku, product.brand, product.model, product.variant, product.category].some((value) =>
        value?.toLocaleLowerCase().includes(normalizedQuery),
      ),
  );
  const selectedProduct = activeProducts.find((product) => product.id === selectedId);

  return (
    <div className="relative z-[60]">
      <button
        id="report-product"
        type="button"
        className="flex h-11 w-full items-center justify-between rounded-xl border border-border bg-surface px-3 text-left text-sm text-fg shadow-sm outline-none transition-colors hover:border-primary/40 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/20"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="truncate">{selectedProduct?.name ?? "All products"}</span>
        <ChevronDown className="ml-2 size-4 shrink-0" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-[100] mt-1 w-full rounded-xl border border-border bg-surface p-2 shadow-lg">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-3 left-3 size-4 text-muted"
              aria-hidden="true"
            />
            <Input
              autoFocus
              aria-label="Search products in dropdown"
              placeholder="Search product name or code (SKU)"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="pl-9"
            />
          </div>
          <PaginatedList items={visibleProducts} resetKey={query} itemLabel="products">
            {(pageItems) => (
              <div
                data-page-scroll
                className="mt-2 max-h-60 overflow-y-auto"
                role="listbox"
                aria-label="Products"
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={selectedId === "all"}
                  className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-surface-2 aria-selected:bg-surface-2"
                  onClick={() => {
                    onChange("all");
                    setQuery("");
                    setOpen(false);
                  }}
                >
                  All products
                </button>
                {pageItems.map((product) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={product.id === selectedId}
                    key={product.id}
                    className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-surface-2 aria-selected:bg-surface-2"
                    onClick={() => {
                      onChange(product.id);
                      setQuery("");
                      setOpen(false);
                    }}
                  >
                    {product.name}
                    {product.isActive === false && " (Inactive)"}
                    <span className="ml-2 text-xs text-muted">{product.sku}</span>
                  </button>
                ))}
                {!visibleProducts.length && (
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
