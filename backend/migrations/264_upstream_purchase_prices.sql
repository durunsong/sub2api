ALTER TABLE upstream_suppliers
    ADD COLUMN IF NOT EXISTS purchase_paid_cny NUMERIC(20,2),
    ADD COLUMN IF NOT EXISTS purchase_points BIGINT,
    ADD COLUMN IF NOT EXISTS purchase_unit TEXT;

ALTER TABLE upstream_suppliers ADD CONSTRAINT upstream_supplier_purchase_pair CHECK (
    (purchase_paid_cny IS NULL AND purchase_points IS NULL AND purchase_unit IS NULL)
    OR (purchase_paid_cny IS NOT NULL AND purchase_paid_cny >= 0 AND purchase_paid_cny <> 'NaN'::numeric AND purchase_points IS NOT NULL
        AND purchase_points > 0 AND (purchase_unit IS NULL OR purchase_unit = 'kiro_credits'))
);
