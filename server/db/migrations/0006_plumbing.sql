-- Shared plumbing for what comes next, plus the database half of the security
-- leftovers. Nothing here removes data.
--
-- Undo: drop the trigger klaket_forget_person, the new tables and the
-- klaket_private schema (CASCADE); recreate "Klaket: upload to own folder" and
-- the read policies from 0001_baseline.sql. The wider notification and report
-- lists can stay.

-- Nothing in the browser reads these. Drop the "anyone can read" rules, so that a
-- mistaken GRANT can't expose them (profiles holds email addresses).
DROP POLICY IF EXISTS "Profiles are publicly readable"    ON public.profiles;
DROP POLICY IF EXISTS "Films are publicly readable"       ON public.films;
DROP POLICY IF EXISTS "Ratings are publicly readable"     ON public.ratings;
DROP POLICY IF EXISTS "Reviews are publicly readable"     ON public.reviews;
DROP POLICY IF EXISTS "Featured films are public"         ON public.featured_films;
DROP POLICY IF EXISTS "Users see own votes"               ON public.votes;
DROP POLICY IF EXISTS "Cima requests visible to involved" ON public.cima_requests;
DROP POLICY IF EXISTS "Cima members visible to owner"     ON public.cima_members;
DROP POLICY IF EXISTS "Users see own notifications"       ON public.notifications;
CREATE POLICY "Users see own notifications" ON public.notifications
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

-- Database functions live here, out of reach of the public web API.
CREATE SCHEMA IF NOT EXISTS klaket_private;
REVOKE ALL ON SCHEMA klaket_private FROM PUBLIC, anon, authenticated;

ALTER TABLE public.notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN
  ('review','cima_request','cima_accepted','rating','follower','moderation',
   'comment','film_won','followed_won','application','application_result'));

ALTER TABLE public.reports DROP CONSTRAINT reports_target_type_check;
ALTER TABLE public.reports ADD CONSTRAINT reports_target_type_check CHECK (target_type IN
  ('film','note','user','board','review','comment','project','application'));
ALTER TABLE public.reports DROP CONSTRAINT reports_reason_check;
ALTER TABLE public.reports ADD CONSTRAINT reports_reason_check CHECK (reason IN
  ('stolen','harassment','sexual','violence','spam','unsafe','other'));

-- ---- new tables -------------------------------------------------------------

CREATE TABLE public.audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action      text NOT NULL CHECK (action IN ('dismiss','remove','suspend','restore','disqualify')),
  target_type text NOT NULL,
  target_id   uuid,
  note        text CHECK (char_length(note) <= 500),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_actor ON public.audit_log(actor_id);

CREATE TABLE public.legal_consents (
  user_id      uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document     text NOT NULL CHECK (document IN ('terms','privacy','rules','uploader','age','transfer','marketing')),
  version      text NOT NULL,
  accepted_at  timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  PRIMARY KEY (user_id, document, version)
);

-- No link to profiles: the record must survive the account.
CREATE TABLE public.account_deletion_requests (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       uuid NOT NULL,
  requested_at  timestamptz NOT NULL DEFAULT now(),
  completed_at  timestamptz,
  files_removed integer
);

-- No address is stored: it is looked up when the email is sent.
CREATE TABLE public.email_outbox (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind       text NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  data       jsonb NOT NULL DEFAULT '{}',
  send_after timestamptz NOT NULL DEFAULT now(),
  sent_at    timestamptz,
  attempts   smallint NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_outbox_due  ON public.email_outbox(send_after) WHERE sent_at IS NULL;
CREATE INDEX idx_outbox_user ON public.email_outbox(user_id);

CREATE TABLE public.email_opt_outs (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind    text NOT NULL,
  PRIMARY KEY (user_id, kind)
);

-- ---- uploading straight to storage (audit M3 and M5) ------------------------

-- A suspended person's sign-in lasts until it expires, and nothing capped how
-- much one person could store. Runs with owner rights because the browser role
-- can't read profiles.
CREATE OR REPLACE FUNCTION klaket_private.can_upload()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.suspended_at IS NOT NULL)
     AND (SELECT COALESCE(SUM((o.metadata->>'size')::bigint), 0) FROM storage.objects o
          WHERE o.name LIKE auth.uid()::text || '/%') < 5368709120  -- 5 GB
$$;
REVOKE ALL ON FUNCTION klaket_private.can_upload() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION klaket_private.can_upload() TO authenticated;

DROP POLICY IF EXISTS "Klaket: upload to own folder" ON storage.objects;
CREATE POLICY "Klaket: upload to own folder" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('films','thumbnails','trailers','avatars','banners')
              AND (storage.foldername(name))[1] = auth.uid()::text
              AND (select klaket_private.can_upload()));

-- ---- copied names and words (audit M8) --------------------------------------

-- A trigger, so it also covers an account deleted from the Supabase dashboard.
CREATE OR REPLACE FUNCTION klaket_private.forget_person()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.notifications WHERE from_user_id = OLD.id;
  UPDATE public.reports SET label = '(deleted)', details = NULL WHERE target_user_id = OLD.id;
  UPDATE public.reports SET details = NULL WHERE reporter_id = OLD.id;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION klaket_private.forget_person() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER klaket_forget_person BEFORE DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION klaket_private.forget_person();

-- ---- access -----------------------------------------------------------------

-- Row-level security on with no rule means "nobody from the browser". Supabase
-- grants new tables to the browser roles by default, so take that back.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  END LOOP;
  GRANT SELECT ON public.notifications TO authenticated;
END $$;
