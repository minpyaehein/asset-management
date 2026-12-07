BEGIN;
ALTER TABLE software_management_records
  ADD COLUMN IF NOT EXISTS purchased_date date;
COMMIT;
