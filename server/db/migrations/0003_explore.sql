-- Explore: where a film's 30-second clip starts, what it looks like, and a
-- line on how it was shot. Existing films keep working with none of these set.
--
-- Undo: ALTER TABLE public.films DROP COLUMN clip_start_sec, DROP COLUMN look_tags,
--       DROP COLUMN shot_note; and set the trailers bucket back to 104857600.
ALTER TABLE public.films ADD COLUMN IF NOT EXISTS clip_start_sec INTEGER;
ALTER TABLE public.films ADD COLUMN IF NOT EXISTS look_tags      TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE public.films ADD COLUMN IF NOT EXISTS shot_note      TEXT;

ALTER TABLE public.films DROP CONSTRAINT IF EXISTS films_clip_start_sec_check;
ALTER TABLE public.films ADD  CONSTRAINT films_clip_start_sec_check CHECK (clip_start_sec BETWEEN 0 AND 36000);
ALTER TABLE public.films DROP CONSTRAINT IF EXISTS films_shot_note_check;
ALTER TABLE public.films ADD  CONSTRAINT films_shot_note_check CHECK (char_length(shot_note) <= 140);

-- Trailers play over and over in Explore, so new ones are capped at 20 MB to
-- keep data use down. Trailers already uploaded stay as they are.
DO $$
BEGIN
  UPDATE storage.buckets SET file_size_limit = 20971520 WHERE id = 'trailers';
EXCEPTION WHEN insufficient_privilege OR undefined_table OR undefined_column THEN
  RAISE NOTICE 'Skipped the trailer size limit: %', SQLERRM;
END $$;
