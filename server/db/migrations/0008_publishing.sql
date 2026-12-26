-- Trailer-only films, loglines and the rights tick. Only adds columns, so the
-- previous version of the app keeps working on the new shape.
--
-- Undo: ALTER TABLE public.films DROP COLUMN logline, DROP COLUMN rights_confirmed_at,
-- DROP COLUMN film_added_at.
--
-- The API (not a constraint) requires a film or a trailer: the sample films
-- have neither.

ALTER TABLE public.films
  -- Required by the app for new films; older rows may have none.
  ADD COLUMN logline             text CHECK (char_length(logline) <= 200),
  -- When the maker last confirmed they have the rights to what they uploaded.
  ADD COLUMN rights_confirmed_at timestamptz,
  -- Set when a trailer-only film gets its full film: notes written before this
  -- were about the trailer.
  ADD COLUMN film_added_at       timestamptz;
