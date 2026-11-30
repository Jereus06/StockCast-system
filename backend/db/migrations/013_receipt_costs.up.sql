BEGIN;

-- Record actual delivery costs from this point forward. Historical receipts
-- remain unknown; current catalog costs are not evidence of past purchases.
ALTER TABLE inventory_movements ADD COLUMN purchase_unit_cost numeric(18,4)
    CHECK (purchase_unit_cost >= 0);
ALTER TABLE inventory_movements ADD COLUMN purchase_amount numeric(36,7)
    CHECK (purchase_amount >= 0);
ALTER TABLE inventory_movements ADD CONSTRAINT inventory_receipt_cost_consistent CHECK (
    (purchase_unit_cost IS NULL AND purchase_amount IS NULL) OR
    (movement_type = 'receipt' AND quantity_delta > 0
     AND purchase_unit_cost IS NOT NULL AND purchase_amount IS NOT NULL
     AND purchase_amount = quantity_delta * purchase_unit_cost)
);

COMMIT;
