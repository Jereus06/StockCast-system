BEGIN;

ALTER TABLE inventory_movements DROP CONSTRAINT inventory_receipt_cost_consistent;
ALTER TABLE inventory_movements DROP COLUMN purchase_amount;
ALTER TABLE inventory_movements DROP COLUMN purchase_unit_cost;

COMMIT;
