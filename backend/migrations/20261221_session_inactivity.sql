BEGIN;
ALTER TABLE public.user_sessions
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz;
UPDATE public.user_sessions
  SET last_activity_at = NOW()
  WHERE last_activity_at IS NULL;
ALTER TABLE public.user_sessions
  ALTER COLUMN last_activity_at SET DEFAULT NOW(),
  ALTER COLUMN last_activity_at SET NOT NULL;
COMMIT;
