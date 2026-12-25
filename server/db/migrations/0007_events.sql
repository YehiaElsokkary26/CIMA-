-- Festival events: an admin picks films and awards, people vote once per award,
-- and the winners show when voting closes. New tables only.
--
-- Undo: DROP TABLE public.event_votes, public.event_films, public.event_categories, public.events;

CREATE TABLE public.events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  tagline    text CHECK (char_length(tagline) <= 200),
  starts_at  timestamptz NOT NULL,
  ends_at    timestamptz NOT NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX idx_events_creator ON public.events(created_by);
CREATE INDEX idx_events_starts  ON public.events(starts_at DESC);

CREATE TABLE public.event_categories (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name     text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  position smallint NOT NULL,
  UNIQUE (event_id, name),
  UNIQUE (id, event_id)
);

CREATE TABLE public.event_films (
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  film_id  uuid NOT NULL REFERENCES public.films(id)  ON DELETE CASCADE,
  PRIMARY KEY (event_id, film_id)
);
CREATE INDEX idx_event_films_film ON public.event_films(film_id);

-- One vote per person per award. The two foreign keys keep a vote inside its
-- own event: the award and the film must both belong to it.
CREATE TABLE public.event_votes (
  category_id uuid NOT NULL,
  user_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_id    uuid NOT NULL,
  film_id     uuid NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (category_id, user_id),
  FOREIGN KEY (category_id, event_id) REFERENCES public.event_categories(id, event_id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, film_id)     REFERENCES public.event_films(event_id, film_id) ON DELETE CASCADE
);
CREATE INDEX idx_event_votes_user ON public.event_votes(user_id);
CREATE INDEX idx_event_votes_film ON public.event_votes(event_id, film_id);
CREATE INDEX idx_event_votes_category ON public.event_votes(category_id, event_id);

-- Only the API reads or writes these.
ALTER TABLE public.events           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_films      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_votes      ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.events, public.event_categories, public.event_films, public.event_votes FROM anon, authenticated;
