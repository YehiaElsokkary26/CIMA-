-- Indexes for foreign keys that had none. Without them, deleting a film or an
-- account scans these whole tables.
-- Plain CREATE INDEX briefly blocks writes: fine at this size. On a busy table
-- with millions of rows, build it CONCURRENTLY by hand first.
-- Undo: drop these indexes and public.job_runs, recreate idx_notif_user.
CREATE INDEX IF NOT EXISTS idx_ratings_user        ON public.ratings(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_films_film    ON public.saved_films(film_id);
CREATE INDEX IF NOT EXISTS idx_notif_from_user     ON public.notifications(from_user_id);
CREATE INDEX IF NOT EXISTS idx_notif_film          ON public.notifications(film_id);
CREATE INDEX IF NOT EXISTS idx_reports_resolved_by ON public.reports(resolved_by);

-- The notifications screen asks for one person's newest rows. This also covers
-- everything the old index on user_id alone did.
CREATE INDEX IF NOT EXISTS idx_notif_user_recent   ON public.notifications(user_id, created_at DESC);
DROP INDEX IF EXISTS public.idx_notif_user;

-- When each background job last ran, so it runs once a day however many copies
-- of the API there are and however often they restart.
CREATE TABLE IF NOT EXISTS public.job_runs (
  name        TEXT        PRIMARY KEY,
  last_run_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE public.job_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.job_runs FROM anon, authenticated;
