-- Boards: named collections of saved films, private to their owner. New tables
-- and one index only, so the previous version of the app keeps working.
--
-- Undo: DROP TABLE public.board_films, public.boards; DROP INDEX public.idx_saved_films_film;

CREATE TABLE public.boards (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
-- One board of each name per person, whatever the capitals.
CREATE UNIQUE INDEX idx_boards_user_name ON public.boards (user_id, lower(name));

-- A film on a board is always a saved film too: unsaving it, or deleting the
-- film, takes it off every board.
CREATE TABLE public.board_films (
  board_id   uuid NOT NULL,
  user_id    uuid NOT NULL,
  film_id    uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board_id, film_id),
  FOREIGN KEY (board_id, user_id) REFERENCES public.boards (id, user_id)           ON DELETE CASCADE,
  FOREIGN KEY (user_id, film_id)  REFERENCES public.saved_films (user_id, film_id) ON DELETE CASCADE
);
CREATE INDEX idx_board_films_saved ON public.board_films (user_id, film_id);

-- How often a film has been saved, for ranking.
CREATE INDEX IF NOT EXISTS idx_saved_films_film ON public.saved_films (film_id);

-- Only the API reads or writes these.
ALTER TABLE public.boards      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.board_films ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.boards, public.board_films FROM anon, authenticated;
