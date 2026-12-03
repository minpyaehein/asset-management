BEGIN;
UPDATE service_desk_tickets
SET requester = 'Unknown requester'
WHERE requester IS NULL OR BTRIM(requester) = '';
UPDATE service_desk_tickets
SET ticket_id = 'TKT-' || LPAD(id::text, 6, '0');
ALTER TABLE service_desk_tickets ALTER COLUMN requester SET NOT NULL;
COMMIT;
