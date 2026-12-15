-- Apply only after resolving existing duplicate open records.
-- One active unfinished maintenance record per asset (case-insensitive).
BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS uq_maintenance_one_open_per_asset
ON maintenance_records (LOWER(BTRIM(asset_tag)))
WHERE is_active = TRUE
  AND LOWER(BTRIM(COALESCE(status, ''))) NOT IN ('completed', 'cancelled', 'canceled');
COMMIT;
