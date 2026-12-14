const messages = new Map<string, string>([
  ["Owner role required", "Only the store owner can do this."],
  ["Sign in is required", "Sign in to continue."],
  ["CSRF token is missing or invalid", "Your page needs to reconnect before saving. Reload the page and sign in again if asked."],
  ["You do not belong to this business", "Your account does not have access to this store."],
  ["Database unavailable", "Store records are temporarily unavailable. Try again shortly."],
  ["Invalid business, email, or password", "The store, email, or password does not match. Check your sign-in details."],
  ["fromDate must not be after toDate", "The start date must be on or before the end date."],
  ["Idempotency-Key must contain 1 to 200 characters", "The save request could not be identified. Close and reopen the form, then try again."],
  ["Idempotency key was already used for another request", "This save request was already used for different details. Check the saved records before starting a new entry."],
  ["An identical request is still being processed", "This entry is still being saved. Wait a moment, then check the records."],
  ["This recorded sale was deleted; record a new sale with a new idempotency key", "This sale was deleted. Close the form and choose Record sale if you need to enter a new sale."],
  ["This product was deleted; create a new product with a new idempotency key", "This product was deleted. Close the form and add it again as a new product if needed."],
  ["Sale quantity exceeds current stock", "The quantity sold is more than the stock available. Check the quantity and stock count."],
  ["Movement would make stock negative", "This change would remove more stock than is available. Check the quantity."],
  ["Invalid movement type or quantity", "Check the type of stock change and the quantity."],
  ["Receipt and return quantities must increase stock", "Deliveries and returns must add stock. Enter a quantity greater than zero."],
  ["Write-off quantity must decrease stock", "Removing damaged or lost items must reduce stock."],
  ["Sales cannot be dated after the business's current date", "Choose today's date or an earlier date for the sale."],
  ["Stock movements cannot be dated after the business's current date", "Choose today's date or an earlier date for the stock change."],
  ["Recorded sale stock audit is inconsistent; review it before deletion", "The sale and its saved stock change do not match. Ask the person managing StockCast to review them before deleting the sale."],
  ["A forecast run is already queued or running", "A forecast update is already waiting or running. Wait for it to finish."],
  ["Forecast evaluation cannot include future dates", "Past forecast checks must use today's date or an earlier date."],
  ["Forecast history cannot include future-dated sales", "Sales dated in the future cannot be used to check a forecast."],
  ["Choose demo or partner data provenance", "Choose whether this store uses sample data or business records."],
  ["Reset link is invalid or expired", "This password reset link no longer works. Request a new link."],
  ["Invitation is invalid or expired", "This invitation no longer works. Ask the store owner for a new invitation."],
  ["Google sign-in has not been configured", "Google sign-in is not available yet. Sign in with your email and password."],
  ["Google linking requires the initiating session", "Sign in to the same account before connecting Google."],
]);

/** Translate known server wording without changing error codes or server rules. */
export function userMessage(message: string): string {
  const text = message.replace(/^Value error, /, "");
  return messages.get(text.replace(/\.$/, "")) ?? text;
}

const fieldLabels = new Map<string, string>([
  ["sku", "Product code (SKU)"], ["productId", "Product"],
  ["businessId", "Store"], ["business_id", "Store"],
  ["displayName", "Your name"], ["businessName", "Store name"],
  ["businessLocation", "Store location"], ["dataOrigin", "Type of records"],
  ["saleDate", "Sale date"], ["movementDate", "Date of stock change"],
  ["movementType", "Type of stock change"], ["quantityDelta", "Quantity added or removed"],
  ["quantity", "Quantity"], ["currentStock", "Current stock"],
  ["sellingPrice", "Selling price"], ["salesAmount", "Sales amount"],
  ["purchaseUnitCost", "Purchase cost per unit"], ["unitCost", "Purchase cost per unit"],
  ["safetyStock", "Extra stock to keep"], ["leadTimeDays", "Delivery wait in days"],
  ["sourceRecordKey", "Sale reference from the original file"],
  ["currentPassword", "Current password"], ["newPassword", "New password"],
  ["fromDate", "From date"], ["toDate", "To date"],
]);

export function inputErrorMessage(issue: { loc?: (string | number)[]; msg?: string }): string {
  const path = (issue.loc ?? []).filter((part) => !["body", "query", "path"].includes(String(part)));
  const field = [...path].reverse().find((part) => typeof part === "string" && part !== "rows");
  const name = field == null ? "Entry" : fieldLabels.get(String(field)) ?? String(field)
    .replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ");
  const rowIndex = path[0] === "rows" && typeof path[1] === "number" ? path[1] + 1 : null;
  const message = issue.msg === "Field required" ? "Please fill this in." : userMessage(issue.msg ?? "Check this value.");
  return `${rowIndex == null ? "" : `Row ${rowIndex} · `}${name}: ${message}`;
}
