import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, Film as FilmIcon, Play, Search } from 'lucide-react'
import { useFeaturedFilm, useFilms, useMyVoteThisWeek } from '@/hooks/useFilms'
import { useDebounced } from '@/hooks/useDebounced'
import { useRecommendations } from '@/hooks/useRecommendations'
import { getWeekCountdown } from '@/lib/votingUtils'
import { timecode, weekNumber } from '@/lib/klaket'
import { plural } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { useSearchStore } from '@/store/searchStore'
import type { Film } from '@/types'
import { Band, SectionHeader } from '@/components/klaket/primitives'
import {
  FilmStill,
  PosterCard,
  PosterCardSkeleton,
} from '@/components/klaket/FilmCards'
import EmptyState from '@/components/ui/EmptyState'
import Button from '@/components/ui/Button'

const LATEST = 8
const POSTER_GRID = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3'

export default function HomePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const user = useAuthStore((s) => s.user)
  const isFilmmaker = useAuthStore((s) => s.role) === 'filmmaker'
  const { query: searchQuery, clear: clearSearch } = useSearchStore()

  const routeState = location.state as { publishedFilmId?: unknown } | null
  const publishedFilmId = typeof routeState?.publishedFilmId === 'string' ? routeState.publishedFilmId : undefined
  const [highlightedId, setHighlightedId] = useState<string | null>(null)

  // The newest films feed "Picked for you" and "Latest films".
  const { data: recentFilms, isPending: isLoading, isError, refetch } = useFilms({ limit: 100 })
  const { data: ballot } = useFilms({ week: 'current', sort: 'votes' })
  const { data: trailers, isPending: loadingTrailers } = useFilms({ trailer: 1, limit: 4 })
  const { data: featured } = useFeaturedFilm()
  const { data: myVote } = useMyVoteThisWeek()

  // Search runs on the server once typing pauses.
  const searchTerm = useDebounced(searchQuery.trim(), 300)
  const search = useFilms({ q: searchTerm, limit: 60 }, { enabled: !!searchTerm })
  const searching = !!searchQuery.trim() && (searchTerm !== searchQuery.trim() || search.isPending)

  const allFilms: Film[] = useMemo(() => recentFilms ?? [], [recentFilms])
  const recommendations = useRecommendations(user, allFilms, 4, myVote?.filmId)
  const week = weekNumber()

  // Search: exact title → title starts with → title contains → genre → filmmaker → anything else
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    const scored: Array<{ film: Film; score: number }> = []
    for (const film of search.data ?? []) {
      const title = film.title.toLowerCase()
      const name = (film.uploader?.name ?? '').toLowerCase()
      const desc = (film.description ?? '').toLowerCase()
      const genres = film.genre.map((g) => g.toLowerCase())
      let score = 0
      if (title === q) score = 100
      else if (title.startsWith(q)) score = 80
      else if (title.includes(q)) score = 60
      else if (genres.some((g) => g.startsWith(q))) score = 40
      else if (name.startsWith(q)) score = 30
      else if (name.includes(q) || genres.some((g) => g.includes(q)) || desc.includes(q)) score = 10
      if (score) scored.push({ film, score })
    }
    return scored.sort((a, b) => b.score - a.score).map((s) => s.film)
  }, [search.data, searchQuery])

  // After publishing, scroll to the new film in "Latest films" and ring it for a moment.
  useEffect(() => {
    if (!publishedFilmId) return
    if (searchQuery) {
      clearSearch()
      return
    }
    if (!allFilms.some((f) => f.id === publishedFilmId)) return
    const frame = requestAnimationFrame(() => {
      document.getElementById(`published-film-${publishedFilmId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setHighlightedId(publishedFilmId)
      navigate(location.pathname, { replace: true, state: null })
    })
    return () => cancelAnimationFrame(frame)
  }, [publishedFilmId, allFilms, searchQuery, clearSearch, navigate, location.pathname])

  useEffect(() => {
    if (!highlightedId) return
    const t = window.setTimeout(() => setHighlightedId(null), 3500)
    return () => window.clearTimeout(t)
  }, [highlightedId])

  const weekBand = <Band left={`Week ${week}`} />

  /* ─── Search mode ────────────────────────────────────────────────────── */
  if (searchQuery) {
    return (
      <div className="min-h-full">
        <Band tone="solid" left={`Results for “${searchQuery}”`} right={searching ? 'Searching…' : plural(searchResults.length, 'film')} />
        <div className="max-w-6xl mx-auto px-4 py-4">
          {searching ? (
            <div className={POSTER_GRID}>{Array.from({ length: 4 }).map((_, i) => <PosterCardSkeleton key={i} />)}</div>
          ) : search.isError ? (
            <EmptyState
              icon={AlertCircle}
              title="Search didn’t go through"
              subtitle="Something went wrong reaching the server."
              action={<Button variant="solid" size="sm" onClick={() => search.refetch()}>Retry</Button>}
            />
          ) : searchResults.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No films found"
              subtitle={`Nothing matches “${searchQuery}”. Try a title, a scene (genre) or a filmmaker’s name.`}
              action={<Button variant="outline" size="sm" onClick={clearSearch}>Clear search</Button>}
            />
          ) : (
            <div className={POSTER_GRID}>{searchResults.map((f) => <PosterCard key={f.id} film={f} />)}</div>
          )}
        </div>
      </div>
    )
  }

  /* ─── Couldn't reach the server ──────────────────────────────────────── */
  if (isError) {
    return (
      <div className="min-h-full">
        {weekBand}
        <EmptyState
          icon={AlertCircle}
          title="Couldn’t load films"
          subtitle="Something went wrong reaching the server. Check your connection and try again."
          action={<Button variant="solid" size="sm" onClick={() => refetch()}>Retry</Button>}
        />
      </div>
    )
  }

  /* ─── Nothing uploaded yet ───────────────────────────────────────────── */
  if (!isLoading && allFilms.length === 0) {
    return (
      <div className="min-h-full">
        {weekBand}
        <EmptyState
          icon={FilmIcon}
          title="Empty slate"
          subtitle="No films yet. Be the first to put one in front of the community."
          action={
            isFilmmaker ? (
              <Link to="/upload" className="press inline-flex items-center min-h-[48px] px-4 bg-k-red text-k-paper font-extrabold text-[14px]">
                UPLOAD YOUR FILM
              </Link>
            ) : undefined
          }
        />
      </div>
    )
  }


  return (
    <div className="min-h-full">
      {weekBand}

      <div className="max-w-6xl mx-auto px-4 pt-4 lg:pt-8 grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
        {isLoading ? (
          <div className="skeleton h-[480px]" aria-hidden="true" />
        ) : featured ? (
          <FilmOfTheWeekPoster film={featured} />
        ) : (
          <NoWinnerYet />
        )}

        <div className="flex flex-col gap-8">
          <VoteStrip films={ballot} voted={!!myVote?.filmId} votedFor={ballot?.find((f) => f.id === myVote?.filmId)?.title} />
          <NewTrailers films={trailers} loading={loadingTrailers} isFilmmaker={isFilmmaker} />
        </div>
      </div>

      {!isLoading && recommendations.films.length > 0 && (
        <section aria-label="Picked for you" className="max-w-6xl mx-auto px-4 mt-10 flex flex-col gap-3">
          <SectionHeader title="PICKED FOR YOU" />
          <div className="flex flex-wrap items-center gap-1.5">
            {recommendations.interestGenres.length > 0 ? (
              <>
                <span className="k-label text-[12px] text-muted-foreground">Because you like</span>
                {recommendations.interestGenres.slice(0, 5).map((g) => (
                  <span key={g} className="k-label text-[12px] font-semibold px-1.5 py-0.5 bg-k-mustard text-k-ink">{g}</span>
                ))}
              </>
            ) : (
              <span className="k-label text-[12px] text-muted-foreground">{recommendations.reason}</span>
            )}
          </div>
          <div className={POSTER_GRID}>{recommendations.films.map((f) => <PosterCard key={f.id} film={f} />)}</div>
          {!recommendations.hasPreferences && (
            <Link to="/profile/me/edit" className="k-label text-[12.5px] underline underline-offset-4 self-start min-h-[32px] flex items-center">
              Pick your favourite scenes for better picks →
            </Link>
          )}
        </section>
      )}

      <section aria-label="Latest films" className="max-w-6xl mx-auto px-4 mt-10 flex flex-col gap-3">
        <SectionHeader title="LATEST FILMS" action={{ to: '/explore?tab=posters', label: 'See all films →' }} />
        <div className={POSTER_GRID}>
          {isLoading
            ? Array.from({ length: 4 }).map((_, i) => <PosterCardSkeleton key={i} />)
            : allFilms.slice(0, LATEST).map((f) => (
                <PosterCard key={f.id} film={f} domId={`published-film-${f.id}`} highlighted={highlightedId === f.id} />
              ))}
        </div>
      </section>
    </div>
  )
}

/* ─── This week's vote, in one strip ────────────────────────────────────── */

function VoteStrip({ films, voted, votedFor }: { films?: Film[]; voted: boolean; votedFor?: string }) {
  const count = films?.length ?? 0
  return (
    <Link to="/events" className="press block bg-k-ink text-k-paper border-[1.5px] border-foreground">
      {count > 0 && (
        <span className="flex gap-px bg-k-smoke border-b-[1.5px] border-k-smoke" aria-hidden="true">
          {films!.slice(0, 4).map((f) => <FilmStill key={f.id} film={f} className="flex-1 h-[76px] lg:h-[96px]" />)}
        </span>
      )}
      <span className="p-4 flex flex-wrap items-end justify-between gap-3">
        <span className="min-w-0">
          <b className="k-display block text-[24px]">{voted ? 'YOUR VOTE IS IN' : 'THIS WEEK’S VOTE'}</b>
          <span className="block text-[14px] mt-1.5">
            {voted && votedFor
              ? `You voted for ${votedFor}.`
              : count
                ? `${plural(count, 'film')} in the running. One vote each.`
                : 'No films entered yet this week.'}
          </span>
          <span className="block text-[14px] font-bold text-k-mustard mt-0.5">Closes in {getWeekCountdown()}</span>
        </span>
        <span className="shrink-0 min-h-[44px] px-3 inline-flex items-center bg-k-red font-extrabold text-[14px]">
          {voted || !count ? 'See events' : 'Vote now'} →
        </span>
      </span>
    </Link>
  )
}

/* ─── New trailers, on the way to Explore ───────────────────────────────── */

function NewTrailers({ films, loading, isFilmmaker }: { films?: Film[]; loading: boolean; isFilmmaker: boolean }) {
  return (
    <section aria-label="New trailers" className="flex flex-col gap-3">
      <SectionHeader title="NEW TRAILERS" action={{ to: '/explore', label: 'Explore clips →' }} />
      {loading ? (
        <div className="grid grid-cols-2 gap-3" aria-hidden="true">
          {Array.from({ length: 2 }).map((_, i) => <div key={i} className="skeleton aspect-video" />)}
        </div>
      ) : films?.length ? (
        <ul className="grid grid-cols-2 gap-3">
          {films.map((f) => (
            <li key={f.id} className="min-w-0">
              <Link to={`/explore?film=${f.id}`} className="press group block">
                <span className="relative block border-[1.5px] border-foreground">
                  <FilmStill film={f} className="aspect-video" />
                  <span className="absolute start-1.5 bottom-1.5 w-8 h-8 flex items-center justify-center bg-k-ink text-k-paper">
                    <Play size={14} aria-hidden="true" />
                  </span>
                </span>
                <b className="block text-[14px] mt-1.5 truncate group-hover:text-hot">{f.title}</b>
                <span className="block text-[12.5px] text-muted-foreground truncate">{f.uploader?.name ?? 'Unknown'}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14px] text-muted-foreground">
          No trailers yet. {isFilmmaker ? 'Open one of your films and choose Edit details to add one.' : 'They show up here as filmmakers add them.'}
        </p>
      )}
    </section>
  )
}

/* ─── Film of the week as an Egyptian-style poster ──────────────────────── */

function FilmOfTheWeekPoster({ film }: { film: Film }) {
  return (
    <section aria-label="Film of the week" className="flex flex-col">
      <div className="bg-k-red text-k-paper border-[1.5px] border-foreground overflow-hidden">
        <div className="flex justify-between gap-2 px-3 py-2.5 k-label text-[12.5px]">
          <span className="font-semibold">★ Film of the week</span>
          <span>{plural(film.winningVotes ?? film.votes ?? 0, 'vote')}</span>
        </div>
        <FilmStill film={film} className="mx-3 h-[250px] sm:h-[300px] border-[1.5px] border-k-ink" />
        <div className="px-3 pt-3 pb-1">
          <span lang="ar" className="k-poster block text-[26px] text-k-mustard">فيلم الأسبوع</span>
          <h2 className="k-display text-[30px] sm:text-[38px] uppercase">{film.title}</h2>
          {film.description && <p className="text-[13.5px] mt-2 line-clamp-2 opacity-90 max-w-[50ch]">{film.description}</p>}
        </div>
        <div className="grid grid-cols-3 border-t-[1.5px] border-k-paper mt-3">
          <div className="slate-cell border-e-[1.5px] border-k-paper">Directed by<b>{film.uploader?.name ?? '—'}</b></div>
          <div className="slate-cell border-e-[1.5px] border-k-paper">School<b>{film.uploader?.school ?? '—'}</b></div>
          <div className="slate-cell">Runtime<b>{film.runtime ? `${film.runtime} min` : '—'}</b></div>
        </div>
      </div>
      <Link
        to={`/film/${film.id}`}
        className="press mt-2.5 flex items-center justify-between min-h-[50px] px-4 bg-solid text-solid-foreground font-extrabold text-[15px]"
        style={{ fontStretch: '110%' }}
      >
        <span>WATCH THE WINNER</span>
        <span className="k-label text-[13px] font-normal">▶ {film.runtime ? timecode(film.runtime * 60) : 'Play'}</span>
      </Link>
    </section>
  )
}

function NoWinnerYet() {
  return (
    <section aria-label="Film of the week" className="border-[1.5px] border-foreground bg-k-red text-k-paper flex flex-col">
      <div className="clap-fixed h-3" aria-hidden="true" />
      <div className="p-4 flex flex-col gap-2">
        <span className="k-label text-[12.5px] font-semibold">★ Film of the week</span>
        <span lang="ar" className="k-poster text-[30px] text-k-mustard">لسه ما فيش فايز</span>
        <h2 className="k-display text-[26px] uppercase">No winner yet</h2>
        <p className="text-[14px] max-w-[40ch]">The first winner is announced when this week’s vote closes. Circle your pick before then.</p>
        <Link to="/events" className="press self-start mt-1 inline-flex items-center min-h-[44px] px-4 bg-k-ink text-k-paper font-extrabold text-[13px]">
          GO TO THE VOTE →
        </Link>
      </div>
    </section>
  )
}
