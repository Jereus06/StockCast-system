import { PaginatedList } from "@/components/paginated-list";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  CSV_COLUMN_PREVIEW_LIMIT,
  CSV_DATE_FORMATS,
  CSV_IMPORT_FIELDS,
  CSV_INVENTORY_FIXED_FIELDS,
  CSV_NUMBER_FORMATS,
  csvIssueFieldLabel,
  type CsvImportOptions,
} from "@/lib/guided-csv";
import type { CsvPreparationSummary, CsvImportKind } from "@/lib/csv-preparation";
import type { Product } from "@/lib/types";

type Props = {
  kind: CsvImportKind;
  guide: NonNullable<CsvPreparationSummary["guided"]>;
  options: CsvImportOptions;
  products: Product[];
  locked: boolean;
  cancelled: boolean;
  preparing: boolean;
  downloading: boolean;
  adjustOpen: boolean;
  onAdjust: (open: boolean) => void;
  onOptions: (options: CsvImportOptions) => void;
  onDownload: () => void;
};

/** Bound catalog choices too: many unknown identifiers must not create thousands of options each. */
function ProductMatchControl({
  source,
  productId,
  products,
  disabled,
  onChange,
}: {
  source: string;
  productId: string;
  products: Product[];
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const matching = products.filter(
    (item) =>
      !search ||
      `${item.sku} ${item.name} ${item.brand ?? ""} ${item.model ?? ""} ${item.variant ?? ""}`
        .toLowerCase()
        .includes(search),
  );
  const choices = matching.slice(0, 50);
  const selected = products.find((item) => item.id === productId);
  if (selected && !choices.some((item) => item.id === selected.id)) choices.unshift(selected);
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm">
        Find the saved product for {source}
        <Input
          aria-label={`Find the saved product for ${source}`}
          value={query}
          disabled={disabled}
          placeholder="Search product code, name, brand, model, or size"
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <label className="grid gap-1 text-sm">
        Match product for {source}
        <Select
          aria-label={`Match product for ${source}`}
          value={productId}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">
            {productId ? "Remove this match" : "Choose the matching product"}
          </option>
          {choices.map((item) => (
            <option key={item.id} value={item.id}>
              {item.sku} — {item.name} ({item.unit}){item.isActive === false ? " · Inactive" : ""}
            </option>
          ))}
        </Select>
      </label>
      {matching.length > 50 && (
        <p className="text-xs text-muted">
          Showing 50 of {matching.length.toLocaleString()} matching products. Search to narrow the
          choices.
        </p>
      )}
    </div>
  );
}

/** Bounded setup and review UI; complete source/rows/diagnostics stay in the worker. */
export function CsvImportReview({
  kind,
  guide,
  options,
  products,
  locked,
  cancelled,
  preparing,
  downloading,
  adjustOpen,
  onAdjust,
  onOptions,
  onDownload,
}: Props) {
  const [matchSearch, setMatchSearch] = useState("");
  const [matchPage, setMatchPage] = useState(0);
  const selectedMatches = useMemo(
    () => Object.entries(options.productMatches),
    [options.productMatches],
  );
  const productLabels = useMemo(
    () =>
      new Map(
        products.map((product) => [
          product.id,
          `${product.sku} ${product.name} ${product.brand ?? ""} ${product.model ?? ""} ${product.variant ?? ""}`,
        ]),
      ),
    [products],
  );
  const filteredMatches = useMemo(() => {
    const query = matchSearch.trim().toLowerCase();
    return query
      ? selectedMatches.filter(([source, id]) =>
          `${source} ${productLabels.get(id) ?? ""}`.toLowerCase().includes(query),
        )
      : selectedMatches;
  }, [matchSearch, selectedMatches, productLabels]);
  const pageCount = Math.max(1, Math.ceil(filteredMatches.length / 50));
  const currentPage = Math.min(matchPage, pageCount - 1);
  const pageStart = currentPage * 50;
  const visibleMatches = filteredMatches.slice(pageStart, pageStart + 50);

  return (
    <div className="grid gap-4 rounded-xl border border-border p-3" aria-label="CSV import setup">
      <p className="font-medium">CSV preview</p>
      <p className="text-sm text-muted">Check the matched products before importing.</p>
      <p className="text-xs text-muted" aria-label="CSV formats used">
        {kind === "sales" &&
          `Dates: ${CSV_DATE_FORMATS.find((format) => format.value === options.dateFormat)?.label}. `}
        Numbers: {CSV_NUMBER_FORMATS.find((format) => format.value === options.numberFormat)?.label}
        .
      </p>
      {guide.reusedInventoryRows > 0 && (
        <p className="text-sm text-muted">
          {options.inventoryDetails === "all"
            ? `${guide.reusedInventoryRows.toLocaleString()} existing products keep saved details for columns missing from this file.`
            : `Saved details are kept for ${guide.reusedInventoryRows.toLocaleString()} existing products; their stock counts are updated.`}
        </p>
      )}
      <details
        className="rounded-lg border border-border p-3"
        open={adjustOpen}
        onToggle={(event) => onAdjust(event.currentTarget.open)}
      >
        <summary className="cursor-pointer text-sm font-medium">Adjust import</summary>
        <div className="mt-3 grid gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={options.header}
              disabled={locked || cancelled}
              onChange={(event) => onOptions({ ...options, header: event.target.checked })}
            />
            First row contains column names
          </label>
          {kind === "inventory" && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={options.inventoryDetails === "all"}
                disabled={locked || cancelled}
                onChange={(event) =>
                  onOptions({
                    ...options,
                    inventoryDetails: event.target.checked ? "all" : "new-only",
                  })
                }
              />
              Update existing product details from CSV
            </label>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Column separator
              <Select
                aria-label="Column separator"
                value={options.delimiter}
                disabled={locked || cancelled}
                onChange={(event) =>
                  onOptions({
                    ...options,
                    delimiter: event.target.value as CsvImportOptions["delimiter"],
                  })
                }
              >
                <option value="auto">Detect comma, semicolon, or tab</option>
                <option value=",">Comma</option>
                <option value=";">Semicolon</option>
                <option value={"\t"}>Tab</option>
              </Select>
            </label>
            <label className="grid gap-1 text-sm">
              Number format
              <Select
                aria-label="Number format"
                value={options.numberFormat}
                disabled={locked || cancelled}
                onChange={(event) =>
                  onOptions({
                    ...options,
                    numberFormat: event.target.value as CsvImportOptions["numberFormat"],
                    numberConfirmed: true,
                  })
                }
              >
                {CSV_NUMBER_FORMATS.map((format) => (
                  <option key={format.value} value={format.value}>
                    {format.label}
                  </option>
                ))}
              </Select>
            </label>
            {kind === "sales" && (
              <label className="grid gap-1 text-sm">
                Date format
                <Select
                  aria-label="Date format"
                  value={options.dateFormat}
                  disabled={locked || cancelled}
                  onChange={(event) =>
                    onOptions({
                      ...options,
                      dateFormat: event.target.value as CsvImportOptions["dateFormat"],
                      dateConfirmed: true,
                    })
                  }
                >
                  {CSV_DATE_FORMATS.map((format) => (
                    <option key={format.value} value={format.value}>
                      {format.label}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            {CSV_IMPORT_FIELDS[kind].map((field) => (
              <div key={field.key} className="grid gap-1 text-sm">
                {field.label}
                {field.required ? " *" : ""}
                <Select
                  aria-label={`${field.label}${field.required ? " *" : ""}`}
                  value={
                    options.mapping[field.key] ??
                    (Object.hasOwn(options.constants ?? {}, field.key) ? "fixed" : "")
                  }
                  disabled={locked || cancelled}
                  onChange={(event) => {
                    const constants = { ...options.constants };
                    if (event.target.value === "fixed") constants[field.key] = "";
                    else delete constants[field.key];
                    onOptions({
                      ...options,
                      mapping: {
                        ...options.mapping,
                        [field.key]: ["", "fixed"].includes(event.target.value)
                          ? null
                          : Number(event.target.value),
                      },
                      constants,
                    });
                  }}
                >
                  <option value="">
                    {kind === "inventory" && !["sku", "stock"].includes(field.key)
                      ? "Keep saved details (existing products)"
                      : field.required
                        ? "Choose a column from your file"
                        : "Do not use a column"}
                  </option>
                  {kind === "inventory" && CSV_INVENTORY_FIXED_FIELDS.includes(field.key) && (
                    <option value="fixed">Use one checked value for every row</option>
                  )}
                  {guide.columns.map((column, index) => (
                    <option key={guide.columnIndices[index]} value={guide.columnIndices[index]}>
                      {column}
                    </option>
                  ))}
                </Select>
                {Object.hasOwn(options.constants ?? {}, field.key) && (
                  <Input
                    aria-label={`Checked value for ${field.label}`}
                    value={options.constants?.[field.key] ?? ""}
                    disabled={locked || cancelled}
                    placeholder="Enter a value that is correct for every row"
                    onChange={(event) =>
                      onOptions({
                        ...options,
                        constants: {
                          ...options.constants,
                          [field.key]: event.target.value,
                        },
                      })
                    }
                  />
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted">
            Visible columns that will not be used:{" "}
            {guide.columns
              .filter(
                (_column, index) =>
                  !Object.values(options.mapping).includes(guide.columnIndices[index]),
              )
              .join("; ") || "none"}
            .
            {guide.sourceColumnCount > guide.columns.length &&
              ` Column choices show the first ${CSV_COLUMN_PREVIEW_LIMIT} source columns and any detected or selected columns from this ${guide.sourceColumnCount.toLocaleString()}-column file. Extra columns are ignored automatically.`}
            {kind === "inventory" &&
              " Existing products keep their saved details unless you turn on detail updates. New products need every required detail (*). You can enter one shared category, counting unit, delivery wait, extra stock quantity, or purchase cost only if it is correct for every new product."}
            {kind === "sales" &&
              " Choose a Sale line ID (Source Record Key) only if it identifies one sale line. A receipt can contain several lines, so its number alone may not be enough. Changing the product column, separator, or column-name setting clears your product matches so you can review them again."}
          </p>
          {guide.unresolvedProducts.length > 0 && (
            <div className="grid gap-3" aria-label="Resolve sales products">
              <p className="font-medium">Match the unrecognized products</p>
              <p className="text-xs text-muted">
                Choose the existing product with the same counting unit. If it is missing, add it in
                Products first, then return to the import. Matches apply to every row with that
                exact name or code from your file. The import will not add products or convert counting units automatically.
                {guide.unresolvedProductCount > guide.unresolvedProducts.length &&
                  ` Showing the first ${guide.unresolvedProducts.length} of ${guide.unresolvedProductCount} names or codes that need a match; more appear after you match these.`}
              </p>
              <PaginatedList
                items={guide.unresolvedProducts}
                resetKey={JSON.stringify([kind, options.mapping])}
                itemLabel="names or codes to match"
              >
                {(pageItems) => (
                  <div
                    className="record-scroll grid gap-3"
                    tabIndex={0}
                    role="region"
                    aria-label="Unrecognized product matches"
                  >
                    {pageItems.map((product) => (
                      <div key={product.source} className="grid gap-1 text-sm">
                        {product.source} · {product.reason} · {product.rows.toLocaleString()} rows
                        <ProductMatchControl
                          source={product.source}
                          products={products}
                          productId={
                            Object.hasOwn(options.productMatches, product.source)
                              ? options.productMatches[product.source]
                              : ""
                          }
                          disabled={locked || cancelled || preparing}
                          onChange={(id) =>
                            onOptions({
                              ...options,
                              productMatches: {
                                ...options.productMatches,
                                [product.source]: id,
                              },
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </PaginatedList>
            </div>
          )}
          {kind === "sales" && selectedMatches.length > 0 && (
            <div className="grid gap-3" role="region" aria-label="Selected product matches">
              <p className="font-medium">Selected product matches</p>
              <label className="grid gap-1 text-sm">
                Find selected product matches
                <Input
                  value={matchSearch}
                  disabled={locked || cancelled}
                  placeholder="Search a name or code from your file"
                  onChange={(event) => {
                    setMatchSearch(event.target.value);
                    setMatchPage(0);
                  }}
                />
              </label>
              <p className="text-xs text-muted" role="status">
                {filteredMatches.length
                  ? `Showing ${pageStart + 1}–${pageStart + visibleMatches.length} of ${filteredMatches.length.toLocaleString()} matches.`
                  : "No selected matches found."}{" "}
                Every selected match remains available for review, editing, or removal.
              </p>
              <div
                className="record-scroll grid gap-3"
                tabIndex={0}
                role="region"
                aria-label="Product match rows"
              >
                {visibleMatches.map(([source, productId]) => (
                  <div key={source} className="grid gap-1 text-sm">
                    {source}
                    <ProductMatchControl
                      source={source}
                      products={products}
                      productId={productId}
                      disabled={locked || cancelled || preparing}
                      onChange={(id) => {
                        const matches = { ...options.productMatches };
                        if (id) matches[source] = id;
                        else delete matches[source];
                        onOptions({ ...options, productMatches: matches });
                      }}
                    />
                  </div>
                ))}
              </div>
              {pageCount > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    disabled={locked || cancelled || currentPage === 0}
                    onClick={() => setMatchPage(currentPage - 1)}
                  >
                    Previous selected matches
                  </Button>
                  <span className="text-xs text-muted">
                    Page {currentPage + 1} of {pageCount}
                  </span>
                  <Button
                    variant="outline"
                    disabled={locked || cancelled || currentPage === pageCount - 1}
                    onClick={() => setMatchPage(currentPage + 1)}
                  >
                    Next selected matches
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </details>
      <p className="font-medium">Import preview</p>
      <p className="text-sm" aria-live="polite">
        {guide.configurationErrors.length
          ? "Some required information is missing. Open Problems to fix below."
          : guide.invalidRowCount
            ? `${guide.validRowCount.toLocaleString()} records passed the check; ${guide.invalidRowCount.toLocaleString()} records need corrections before you can import this file.`
            : `${guide.validRowCount.toLocaleString()} records ready to import.`}
        {preparing && " These counts will update when the file check finishes."}
      </p>
      {guide.convertedPreview.length > 0 && (
        <PaginatedList
          items={guide.convertedPreview}
          resetKey={JSON.stringify([kind, options.mapping])}
          itemLabel="preview rows"
        >
          {(pageItems) => (
            <div
              data-page-scroll
              className="max-h-72 overflow-auto rounded-lg border border-border"
            >
              <table className="w-full text-left text-xs" aria-label="Converted CSV preview">
                <thead>
                  <tr>
                    <th className="px-2 py-1">CSV record</th>
                    {guide.convertedHeaders.map((header) => (
                      <th className="px-2 py-1" key={header}>
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((record) => (
                    <tr key={record.record} className="border-t border-border">
                      <th className="px-2 py-1" scope="row">
                        {record.record}
                      </th>
                      {record.fields.map((field, index) => (
                        <td
                          className="min-w-24 max-w-xs break-words whitespace-pre-wrap px-2 py-1"
                          key={index}
                        >
                          {field || "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PaginatedList>
      )}
      <p className="text-xs text-muted">
        Preview shows up to 50 rows; long text is shortened. All rows are checked before upload.
      </p>
      {(guide.configurationErrors.length > 0 || guide.issueCount > 0) && (
        <details className="rounded-lg border border-border p-3">
          <summary className="cursor-pointer text-sm font-medium">Problems to fix</summary>
          <div className="mt-3 grid gap-3">
            {guide.configurationErrors.length > 0 && (
              <ul className="list-disc pl-5 text-sm text-muted">
                {guide.configurationErrors.map((message, index) => (
                  <li key={index}>{message}</li>
                ))}
              </ul>
            )}
            {guide.issueCount > 0 && (
              <>
                <PaginatedList
                  items={guide.issuePreview}
                  resetKey={JSON.stringify([kind, options.mapping])}
                  itemLabel="available issues"
                >
                  {(pageItems) => (
                    <div
                      data-page-scroll
                      className="max-h-72 overflow-auto rounded-lg border border-border"
                    >
                      <table className="w-full text-left text-xs" aria-label="CSV row errors">
                        <thead>
                          <tr>
                            {["CSV record / file line", "Field with problem", "Original value", "Problem"].map((name) => (
                              <th key={name} className="px-2 py-1">
                                {name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {pageItems.map((issue, index) => (
                            <tr key={index} className="border-t border-border">
                              <td className="px-2 py-1">
                                {issue.record} / {issue.line}
                              </td>
                              <td className="px-2 py-1">{csvIssueFieldLabel(issue.field)}</td>
                              <td className="max-w-xs break-words whitespace-pre-wrap px-2 py-1">
                                {issue.value}
                              </td>
                              <td className="px-2 py-1">{issue.message}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </PaginatedList>
                <p className="text-xs text-muted">
                  Showing at most 50 entries. Download the complete report for source record and
                  line details. Sales or stock records with missing required values must be
                  completed before import.
                </p>
                <Button
                  variant="outline"
                  disabled={locked || preparing || cancelled || downloading}
                  onClick={onDownload}
                >
                  {downloading ? "Preparing report…" : "Download complete error report"}
                </Button>
              </>
            )}
          </div>
        </details>
      )}
      <p className="text-sm text-muted">
        {kind === "inventory"
          ? "Importing stock counts replaces the current counts for matching SKUs."
          : "Importing historical sales does not deduct current stock."}
      </p>
    </div>
  );
}
