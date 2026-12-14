import type { InventoryMovement } from "./types";

/** A delivery records its actual purchase price; catalog changes never reprice it. */
export function receiptPricing(qty: number, purchaseUnitCost?: number | null) {
  if (
    !Number.isFinite(qty) ||
    qty <= 0 ||
    Number(qty.toFixed(3)) !== qty ||
    !Number.isSafeInteger(Math.round(qty * 1000))
  )
    throw new Error("Enter a delivery quantity greater than zero with up to three decimal places.");
  if (purchaseUnitCost == null) return { purchaseUnitCost: null, purchaseAmount: null };
  if (
    !Number.isFinite(purchaseUnitCost) ||
    purchaseUnitCost < 0 ||
    Number(purchaseUnitCost.toFixed(4)) !== purchaseUnitCost
  )
    throw new Error("Enter a purchase cost of zero or more with up to four decimal places.");
  if (!Number.isSafeInteger(Math.round(purchaseUnitCost * 10000)))
    throw new Error("This purchase cost is too large to save without rounding. Check the amount.");
  const scaled = BigInt(Math.round(qty * 1000)) * BigInt(Math.round(purchaseUnitCost * 10000));
  if (scaled > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error("This delivery cost is too large to save without rounding. Check the quantity and cost.");
  return { purchaseUnitCost, purchaseAmount: Number(scaled) / 1e7 };
}

export function receiptAmount(movement: InventoryMovement): number | null {
  if (
    movement.movementType !== "receipt" ||
    movement.purchaseUnitCost == null ||
    movement.purchaseAmount == null ||
    !Number.isFinite(movement.purchaseUnitCost) ||
    movement.purchaseUnitCost < 0 ||
    !Number.isFinite(movement.purchaseAmount) ||
    movement.purchaseAmount < 0
  )
    return null;
  return movement.purchaseAmount;
}

/** Unknown receipt costs remain unknown; no deliveries is an explicit zero deduction. */
export function summarizeReceiptCosts(
  movements: readonly InventoryMovement[],
  productIds: ReadonlySet<string>,
  from: string,
  to: string,
) {
  let scaledTotal = 0n;
  let receiptCount = 0;
  let unpricedCount = 0;
  const seen = new Set<string>();
  for (const movement of movements) {
    if (
      movement.movementType !== "receipt" ||
      !productIds.has(movement.productId) ||
      movement.movementDate < from ||
      movement.movementDate > to ||
      seen.has(movement.id)
    )
      continue;
    seen.add(movement.id);
    receiptCount++;
    const amount = receiptAmount(movement);
    if (amount == null || !Number.isSafeInteger(Math.round(amount * 1e7))) unpricedCount++;
    else scaledTotal += BigInt(Math.round(amount * 1e7));
  }
  const tooLarge = scaledTotal > BigInt(Number.MAX_SAFE_INTEGER);
  return {
    receiptCount,
    unpricedCount,
    tooLarge,
    totalAmount:
      tooLarge || (receiptCount > 0 && receiptCount === unpricedCount)
        ? null
        : Number(scaledTotal) / 1e7,
  };
}
