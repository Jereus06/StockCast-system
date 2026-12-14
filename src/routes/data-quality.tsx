import { PaginatedList } from "@/components/paginated-list";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api, type DataQualityClassification, type DataQualityEntry } from "@/lib/api";
import { todayISO } from "@/lib/dates";
import { usePermissions } from "@/lib/permissions";
import { useAppStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

export const Route = createFileRoute("/data-quality")({ component: DataQualityPage });
const LABELS: Record<DataQualityClassification, string> = {
  confirmed_zero: "No sales (confirmed)",
  business_closed: "Store closed",
  full_stockout: "Out of stock all day",
  partial_stockout: "Out of stock part of the day",
  incomplete: "Missing or incomplete records",
};

function DataQualityPage() {
  const { session, products, dataMode } = useAppStore();
  const { canReviewDataQuality } = usePermissions();
  const [rows, setRows] = useState<DataQualityEntry[]>([]);
  const [date, setDate] = useState(todayISO());
  const [productId, setProductId] = useState("");
  const [classification, setClassification] = useState<DataQualityClassification>("incomplete");
  const [note, setNote] = useState("");
  const load = () => session && api.dataQuality(session.businessId).then(setRows);
  useEffect(() => {
    if (dataMode === "api" && session)
      void api
        .dataQuality(session.businessId)
        .then(setRows)
        .catch((e: Error) => toast.error(e.message));
  }, [dataMode, session]);
  if (dataMode !== "api") return <p>Sales record review is unavailable in demo mode.</p>;
  if (!session) return null;
  const save = async () => {
    if (!canReviewDataQuality) return;
    await api.saveDataQuality(session.businessId, {
      productId: productId || null,
      classificationDate: date,
      classification,
      note: note.trim() || null,
    });
    toast.success("Review saved.");
    setNote("");
    await load();
  };
  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <header className="page-heading">
        <h1 className="font-display text-3xl">Check sales records</h1>
        <p className="mt-2">
          Tell us what happened on days with missing sales records. A blank day could mean no sales,
          a closed store, or missing records.
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Review a date</CardTitle>
          <CardDescription>
            Choose a product, or select “All products” if this applies to the whole store. A
            separate review for one product replaces the store-wide explanation for that product
            on that date.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="quality-date">Date</Label>
            <Input
              id="quality-date"
              type="date"
              value={date}
              max={todayISO()}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="quality-product">Product</Label>
            <Select
              id="quality-product"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              <option value="">All products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                  {p.isActive === false ? " (inactive)" : ""}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="quality-kind">What happened?</Label>
            <Select
              id="quality-kind"
              value={classification}
              onChange={(e) => setClassification(e.target.value as DataQualityClassification)}
            >
              {Object.entries(LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="quality-note">Note (optional)</Label>
            <Input
              id="quality-note"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: store closed for a holiday"
            />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            {canReviewDataQuality && (
              <Button onClick={() => void save().catch((e: Error) => toast.error(e.message))}>
                Save review
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() =>
                window.location.assign(api.exportUrl(session.businessId, "data-quality"))
              }
            >
              Download review history (CSV)
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Reviewed dates</CardTitle>
          <CardDescription>
            {rows.length
              ? `${rows.length} saved ${rows.length === 1 ? "review" : "reviews"}.`
              : "No dates have been reviewed yet."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PaginatedList items={rows} resetKey={session.businessId} itemLabel="reviewed dates">
            {(pageItems) => (
              <div
                className="record-scroll grid gap-2"
                tabIndex={0}
                role="region"
                aria-label="Reviewed dates"
              >
                {pageItems.map((row) => (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"
                  >
                    <div>
                      <p className="font-medium">
                        {row.classificationDate} · {LABELS[row.classification]}
                      </p>
                      <p className="text-sm text-muted">
                        {row.productName ? `${row.sku} — ${row.productName}` : "All products"}
                        {row.note ? ` · ${row.note}` : ""}
                      </p>
                    </div>
                    {canReviewDataQuality && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void api
                            .deleteDataQuality(
                              session.businessId,
                              row.productId,
                              row.classificationDate,
                            )
                            .then(load)
                            .catch((e: Error) => toast.error(e.message))
                        }
                      >
                        Remove review
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </PaginatedList>
        </CardContent>
      </Card>
      <p className="page-note text-xs text-muted">
        Confirm “no sales” only after checking the records. Closed days, missing records, and stock
        shortages are left out of forecasting history, rather than counted as no sales. Changes
        apply to the next forecast refresh.
      </p>
    </div>
  );
}
