import { useMemo, useRef, useState } from "react";
import { Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ImportRefreshNotice } from "@/components/import-refresh-notice";
import { RecordSaleDialog } from "@/components/record-sale-dialog";
import { RecordDateFilter } from "@/components/record-date-filter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { businessDateISO } from "@/lib/dates";
import { validRecordDateRange } from "@/lib/record-filters";
import { downloadCsv } from "@/lib/report-download";
import { peso, num, quantity } from "@/lib/format";
import { usePermissions } from "@/lib/permissions";
import { isImportedSale } from "@/lib/sales-import";
import { useAppStore } from "@/lib/store";
import type { Sale } from "@/lib/types";

const PAGE_SIZE = 40;
type DeleteSelection = { kind: "single"; sale: Sale } | { kind: "all" };

export function SalesLedgerCard() {
  const { canRecordSales, canDeleteSales, canDeleteImportedSales } = usePermissions();
  const sales = useAppStore((state) => state.sales);
  const products = useAppStore((state) => state.products);
  const session = useAppStore((state) => state.session);
  const dataOrigin = useAppStore((state) => state.dataOrigin);
  const settings = useAppStore((state) => state.settings);
  const salesWarning = useAppStore((state) => state.importRefreshWarning);
  const today = businessDateISO(settings.timezone);
  const deleteSale = useAppStore((state) => state.deleteSale);
  const deleteImportedSales = useAppStore((state) => state.deleteImportedSales);
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<DeleteSelection | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const validDates = validRecordDateRange(from, to, today);
  const [search, setSearch] = useState("");
  const pending = useRef(false);
  const nameById = useMemo(
    () =>
      Object.fromEntries(
        products.map((product) => [
          product.id,
          `${product.name}${product.isActive === false ? " (Inactive)" : ""}`,
        ]),
      ),
    [products],
  );
  const sortedSales = useMemo(
    () => [...sales].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [sales],
  );
  const filteredSales = useMemo(() => {
    if (!validDates) return [];
    const query = search.trim().toLocaleLowerCase();
    return sortedSales.filter((sale) => {
      if ((from && sale.date < from) || (to && sale.date > to)) return false;
      if (!query) return true;
      const product = products.find((item) => item.id === sale.productId);
      return `${product?.name ?? sale.productId} ${product?.sku ?? ""} ${product?.brand ?? ""} ${product?.model ?? ""} ${product?.variant ?? ""} ${product?.category ?? ""}`
        .toLocaleLowerCase()
        .includes(query);
    });
  }, [products, search, sortedSales, from, to, validDates]);
  const importedCount = useMemo(() => sales.filter(isImportedSale).length, [sales]);
  const lastPage = Math.max(0, Math.ceil(filteredSales.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const visibleSales = filteredSales.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const hasActiveProducts = products.some((product) => product.isActive !== false);
  const recordedSelection = selection?.kind === "single" && selection.sale.source === "manual";
  const canDeleteSelection = selection?.kind === "single" ? canDeleteSales : canDeleteImportedSales;

  function downloadFilteredSales() {
    if (!validDates || !filteredSales.length || salesWarning) return;
    downloadCsv(
      `stockcast-sales-${from || "all"}-to-${to || "latest"}.csv`,
      ["Record ID", "SKU", "Product Name", "Category", "Counting Unit", "Sale Date", "Quantity Sold", "Selling Price", "Sales Amount", "Record Source", "Source Record Key", "Store Name", "Store Data Type", "Currency"],
      filteredSales.map((sale) => {
        const product = products.find((item) => item.id === sale.productId);
        const source = sale.source === "manual" ? "Recorded in StockCast"
          : sale.source === "csv_import" ? "Imported from CSV"
          : sale.source === "pos_import" ? "Imported from a sales system"
          : sale.source === "migration" ? "Transferred records"
          : sale.source === "demo" ? "Sample data" : "Not recorded";
        return [sale.id, product?.sku, product?.name, product?.category, product?.unit, sale.date, sale.qty, sale.sellingPrice, sale.salesAmount, source, sale.sourceRecordKey, settings.storeName, dataOrigin === "demo" ? "Sample data" : "Store records", "PHP"];
      }),
    );
  }

  function selectDeletion(next: DeleteSelection) {
    setError(null);
    setSelection(next);
  }

  async function confirmDeletion() {
    if (!selection || pending.current || !canDeleteSelection) return;
    pending.current = true;
    setDeleting(true);
    setError(null);
    try {
      const result =
        selection.kind === "single"
          ? await deleteSale(selection.sale.id)
          : await deleteImportedSales();
      if (selection.kind === "all") setPage(0);
      setSelection(null);
      toast.success(
        result.deletedRows
          ? recordedSelection
            ? "Recorded sale deleted; stock restored."
            : `Deleted ${num(result.deletedRows)} imported sale${result.deletedRows === 1 ? "" : "s"}.`
          : "The selected sales were already deleted.",
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to delete sales.");
    } finally {
      pending.current = false;
      setDeleting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sales history</CardTitle>
        <ImportRefreshNotice />
        <CardDescription>
          {num(sales.length)} saved sales records{dataOrigin === "demo" && " · Sample data"}
        </CardDescription>
        <div className="flex flex-wrap gap-2">
          {canRecordSales && (
            <RecordSaleDialog
              trigger={<Button disabled={!hasActiveProducts || deleting}>Record sale</Button>}
            />
          )}
          {canDeleteImportedSales && (
            <Button
              variant="outline"
              className="text-danger"
              disabled={!importedCount || deleting}
              onClick={() => selectDeletion({ kind: "all" })}
            >
              <Trash2 aria-hidden="true" />
              Delete imported sales
            </Button>
          )}
        </div>
        {canDeleteSales && (
          <p className="text-sm text-muted">
            Deleting a recorded sale restores its quantity to stock. Deleting imported history
            leaves stock unchanged.
          </p>
        )}
        {(session || dataOrigin === "demo") && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!validDates || !filteredSales.length || Boolean(salesWarning)}
            onClick={downloadFilteredSales}
          >
            Download filtered sales (CSV)
          </Button>
        )}
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted"
            aria-hidden="true"
          />
          <input
            aria-label="Search sales"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            placeholder="Search by product, product code (SKU), or category"
            className="flex h-11 w-full rounded-xl border border-border bg-surface py-2 pr-3 pl-9 text-sm text-fg shadow-sm outline-none transition-colors placeholder:text-muted focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/20"
          />
        </div>
        <RecordDateFilter from={from} to={to} today={today} onChange={(nextFrom, nextTo) => {
          setFrom(nextFrom);
          setTo(nextTo);
          setPage(0);
        }} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted" role="status">
            {num(filteredSales.length)} matching records · {from || "Earliest record"} to {to || "Latest record"}
            {search.trim() && ` · Search: ${search.trim()}`}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => {
            setSearch(""); setFrom(""); setTo(""); setPage(0);
          }}>Reset filters</Button>
        </div>
        <p className="text-xs text-muted">The download includes every matching record across all pages. Blank prices mean the price was not saved. Product names, categories, and units use the current product details.</p>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="record-scroll" tabIndex={0} role="region" aria-label="Sales records">
          <table aria-label="Sales history" className="w-full min-w-[52rem] text-left text-sm">
            <thead className="text-xs tracking-wide text-muted uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Date
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Product
                </th>
                <th scope="col" className="px-4 py-3 text-center font-medium">
                  Quantity sold
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  How it was added
                </th>
                <th scope="col" className="px-4 py-3 text-center">
                  Selling price
                </th>
                <th scope="col" className="px-4 py-3 text-center">
                  Sales amount
                </th>
                {canDeleteSales && (
                  <th scope="col" className="px-4 py-3 text-center font-medium">
                    Action
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {visibleSales.map((sale) => (
                <tr key={sale.id} className="border-t border-border">
                  <td className="px-4 py-3 whitespace-nowrap tabular">{sale.date}</td>
                  <td className="px-4 py-3 [overflow-wrap:anywhere]">
                    {nameById[sale.productId] ?? sale.productId}
                  </td>
                  <td className="px-4 py-3 text-center tabular">{quantity(sale.qty)} {products.find((product) => product.id === sale.productId)?.unit}</td>
                  <td className="px-4 py-3 text-muted">
                    {isImportedSale(sale)
                      ? "Imported"
                      : sale.source === "manual"
                        ? "Recorded"
                        : sale.source === "demo"
                          ? "Sample data"
                          : "Not recorded"}
                  </td>
                  <td className="px-4 py-3 text-center tabular">{peso(sale.sellingPrice)}</td>
                  <td className="px-4 py-3 text-center tabular">{peso(sale.salesAmount)}</td>
                  {canDeleteSales && (
                    <td className="px-4 py-3 text-center">
                      {(isImportedSale(sale) || sale.source === "manual") && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger"
                          disabled={deleting}
                          aria-label={`Delete ${isImportedSale(sale) ? "imported" : "recorded"} sale for ${nameById[sale.productId] ?? sale.productId} on ${sale.date}, quantity ${quantity(sale.qty)}`}
                          onClick={() => selectDeletion({ kind: "single", sale })}
                        >
                          <Trash2 aria-hidden="true" />
                          Delete
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {!filteredSales.length && (
                <tr>
                  <td colSpan={canDeleteSales ? 7 : 6} className="px-4 py-6 text-muted">
                    {!validDates ? "Choose valid dates above to view sales." : sales.length ? "No sales match these dates and search. Try changing or resetting the filters." : "No sales recorded yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {filteredSales.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-muted" aria-live="polite">
              {currentPage * PAGE_SIZE + 1}–
              {Math.min((currentPage + 1) * PAGE_SIZE, filteredSales.length)} of{" "}
              {num(filteredSales.length)} sales
            </p>
            {lastPage > 0 && (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!currentPage || deleting}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage === lastPage || deleting}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        )}
        <Dialog
          open={selection !== null}
          onOpenChange={(open) => {
            if (!open && !pending.current) setSelection(null);
          }}
        >
          <DialogContent
            onEscapeKeyDown={(event) => {
              if (pending.current) event.preventDefault();
            }}
            onInteractOutside={(event) => {
              if (pending.current) event.preventDefault();
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {selection?.kind === "single"
                  ? recordedSelection
                    ? "Delete recorded sale?"
                    : "Delete imported sale?"
                  : "Delete all imported sales?"}
              </DialogTitle>
              <DialogDescription>
                {selection?.kind === "single"
                  ? `Permanently remove ${quantity(selection.sale.qty)} sold for ${nameById[selection.sale.productId] ?? selection.sale.productId} on ${selection.sale.date}.`
                  : `Permanently remove all ${num(importedCount)} imported sales rows from this store, including rows on other pages.`}{" "}
                {recordedSelection
                  ? `This adds ${quantity(selection.sale.qty)} back to stock and saves a correction in Stock changes.`
                  : "Current stock stays the same."}{" "}
                Refresh forecasts after deleting sales history.
              </DialogDescription>
            </DialogHeader>
            {error && (
              <p role="alert" className="mb-4 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" disabled={deleting} onClick={() => setSelection(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={deleting || !canDeleteSelection}
                onClick={() => void confirmDeletion()}
              >
                {deleting
                  ? "Deleting…"
                  : selection?.kind === "single"
                    ? "Delete sale"
                    : "Delete imported sales"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
