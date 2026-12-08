BEGIN;
ALTER TABLE acknowledgements ADD COLUMN IF NOT EXISTS assigned_user_id integer NULL;
ALTER TABLE asset_disposals ADD COLUMN IF NOT EXISTS assigned_user_id integer NULL;
ALTER TABLE asset_transfers ADD COLUMN IF NOT EXISTS assigned_user_id integer NULL;
ALTER TABLE maintenance_records ADD COLUMN IF NOT EXISTS assigned_user_id integer NULL;
ALTER TABLE asset_allocations ADD COLUMN IF NOT EXISTS assigned_user_id integer NULL;

DO $$ BEGIN
  ALTER TABLE acknowledgements ADD CONSTRAINT fk_acknowledgements_assigned_user FOREIGN KEY (assigned_user_id) REFERENCES users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE asset_disposals ADD CONSTRAINT fk_asset_disposals_assigned_user FOREIGN KEY (assigned_user_id) REFERENCES users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE asset_transfers ADD CONSTRAINT fk_asset_transfers_assigned_user FOREIGN KEY (assigned_user_id) REFERENCES users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE maintenance_records ADD CONSTRAINT fk_maintenance_records_assigned_user FOREIGN KEY (assigned_user_id) REFERENCES users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE asset_allocations ADD CONSTRAINT fk_asset_allocations_assigned_user FOREIGN KEY (assigned_user_id) REFERENCES users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_acknowledgements_assigned_user ON acknowledgements(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_asset_disposals_assigned_user ON asset_disposals(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_asset_transfers_assigned_user ON asset_transfers(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_records_assigned_user ON maintenance_records(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_asset_allocations_assigned_user ON asset_allocations(assigned_user_id);

UPDATE acknowledgements SET assigned_user_id = created_by_user_id WHERE assigned_user_id IS NULL AND created_by_user_id IS NOT NULL;
UPDATE asset_disposals SET assigned_user_id = created_by_user_id WHERE assigned_user_id IS NULL AND created_by_user_id IS NOT NULL;
UPDATE asset_transfers SET assigned_user_id = created_by_user_id WHERE assigned_user_id IS NULL AND created_by_user_id IS NOT NULL;
UPDATE maintenance_records SET assigned_user_id = created_by_user_id WHERE assigned_user_id IS NULL AND created_by_user_id IS NOT NULL;
UPDATE asset_allocations SET assigned_user_id = created_by_user_id WHERE assigned_user_id IS NULL AND created_by_user_id IS NOT NULL;

COMMIT;
