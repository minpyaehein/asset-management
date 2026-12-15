BEGIN;
ALTER TABLE maintenance_records
  ADD COLUMN IF NOT EXISTS previous_asset_status varchar(30);
COMMIT;
