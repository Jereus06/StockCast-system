type CsvValue = string | number | null | undefined;

/** Keep text as text when opened in a spreadsheet; missing values stay blank. */
function csvCell(value: CsvValue): string {
  let text = value == null || (typeof value === "number" && !Number.isFinite(value))
    ? ""
    : String(value);
  if (typeof value === "string") {
    let start = 0;
    while (start < text.length && (text.charCodeAt(start) <= 32 || /\s/.test(text[start]))) start++;
    if (["=", "+", "-", "@", "\uFF1D", "\uFF0B", "\uFF0D", "\uFF20"].includes(text[start])) {
      // Match the API exports. Importing trims this tab from product codes and sale references.
      text = `\t${text}`;
    }
  }
  return `"${text.replaceAll('"', '""')}"`;
}

/** Download all supplied rows, independently of the table's current page. */
export function downloadCsv(
  filename: string,
  columns: readonly string[],
  rows: readonly (readonly CsvValue[])[],
): void {
  const csv = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv, "\r\n"], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start saving before releasing the file.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
