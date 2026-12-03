BEGIN;
UPDATE asset_transfers SET transfer_id = 'TRF-' || LPAD(id::text, 6, '0');
COMMIT;
