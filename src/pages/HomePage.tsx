import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, Bookmark, Film as FilmIcon, Search } from 'lucide-react'
import { useFeaturedFilm, useFilms, useMyVoteThisWeek, useSavedFilms } from '@/hooks/useFilms'
import { useDebounced } from '@/hooks/useDebounced'
import { useEvents } from '@/hooks/useEvents'
import { plural } from '@/lib/utils'
import { pinShape } from '@/lib/wall'
import { useAuthStore } from '@/store/authStore'
import { useSearchStore } from '@/store/searchStore'
import type { Film } from '@/types'
import { Band } from '@/components/klaket/primitives'
import { Chips } from '@/components/explore/Filters'
import PinWall, { type Pin } from '@/components/home/PinWall'
import { FestivalPin, FilmPin, PinSkeleton, VotePin, WinnerPin } from '@/components/home/pins'
import EmptyState from '@/components/ui/EmptyState'
import Button from '@/components/ui/Button'

/** The wall in its ranked order: yours when signed in, everyone’s likes when not. */
const FOR_YOU = 'For you'
const POPULAR = 'Popular'
const NEWEST = 'New'
/** Picture plus the two lines under it. */
const TEXT_HEIGHT = 0.3

/** A wall of films to browse, with the week's winner and vote pinned among them. */
export default function HomePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const user = useAuthStore((s) => s.user)
  const isFilmmaker = useAuthStore((s) => s.role) === 'filmmaker'
  const { query: searchQuery, clear: clearSearch } = useSearchStore()

  const routeState = location.state as { publishedFilmId?: unknown } | null
  const publishedFilmId = typeof routeState?.publishedFilmId === 'string' ? routeState.publishedFilmId : undefined
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [picked, setFilter] = useState<string | null>(null)
  const ranked = user ? FOR_YOU : POPULAR
  // Signing in or out swaps the first chip, so an old pick of it means the new one.
  const filter = picked === null || picked === FOR_YOU || picked === POPULAR ? ranked : picked

  const { data: rankedFilms, isPending: isLoading, isError, refetch } = useFilms({ limit: 100, sort: 'foryou' })
  const { data: ballot } = useFilms({ week: 'current', sort: 'votes' })
  const { data: featured } = useFeaturedFilm()
  const { data: myVote } = useMyVoteThisWeek()
  const { data: events } = useEvents()
  const festival = events?.find((e) => e.status === 'open')
  const { data: savedFilms } = useSavedFilms()
  const savedIds = useMemo(() => new Set((savedFilms ?? []).map((f) => f.id)), [savedFilms])

  // Search runs on the server once typing pauses.
  const searchTerm = useDebounced(searchQuery.trim(), 300)
  const search = useFilms({ q: searchTerm, limit: 60 }, { enabled: !!searchTerm })
  const searching = !!searchQuery.trim() && (searchTerm !== searchQuery.trim() || search.isPending)

  const allFilms: Film[] = useMemo(() => rankedFilms ?? [], [rankedFilms])
  const genres = useMemo(() => {
    const count = new Map<string, number>()
    allFilms.forEach((f) => f.genre.forEach((g) => count.set(g, (count.get(g) ?? 0) + 1)))
    return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)!)
  }, [allFilms])

  // Search: exact title → title starts with → title contains → genre → filmmaker → anything else
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    const scored: Array<{ film: Film; score: number }> = []
    for (const film of search.data ?? []) {
      const title = film.title.toLowerCase()
      const name = (film.uploader?.name ?? '').toLowerCase()
      const desc = `${film.logline ?? ''} ${film.description ?? ''}`.toLowerCase()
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

  // After publishing, scroll to the new film on the wall and ring it for a moment.
  useEffect(() => {
    if (!publishedFilmId) return
    if (searchQuery || filter !== ranked) {
      clearSearch()
      setFilter(null)
      return
    }
    if (!allFilms.some((f) => f.id === publishedFilmId)) return
    const frame = requestAnimationFrame(() => {
      document.getElementById(`published-film-${publishedFilmId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setHighlightedId(publishedFilmId)
      navigate(location.pathname, { replace: true, state: null })
    })
    return () => cancelAnimationFrame(frame)
  }, [publishedFilmId, allFilms, searchQuery, filter, ranked, clearSearch, navigate, location.pathname])

  useEffect(() => {
    if (!highlightedId) return
    const t = window.setTimeout(() => setHighlightedId(null), 3500)
    return () => window.clearTimeout(t)
  }, [highlightedId])


  const filmPin = (film: Film): Pin => ({
    key: film.id,
    height: pinShape(film.id).height + TEXT_HEIGHT,
    node: <FilmPin film={film} saved={savedIds.has(film.id)} highlighted={highlightedId === film.id} />,
  })
  const skeletons: Pin[] = Array.from({ length: 8 }, (_, i) => {
    const shape = pinShape(`skeleton-${i}`)
    return { key: `skeleton-${i}`, height: shape.height, node: <PinSkeleton shape={shape.className} /> }
  })

  /* ─── Search mode ────────────────────────────────────────────────────── */
  if (searchQuery) {
    return (
      <div className="min-h-full">
        <Band tone="solid" left={`Results for “${searchQuery}”`} right={searching ? 'Searching…' : plural(searchResults.length, 'film')} />
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4">
          {searching ? (
            <PinWall pins={skeletons} />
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
            <PinWall pins={searchResults.map(filmPin)} />
          )}
        </div>
      </div>
    )
  }

  /* ─── Couldn't reach the server ──────────────────────────────────────── */
  if (isError) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="Couldn’t load films"
        subtitle="Something went wrong reaching the server. Check your connection and try again."
        action={<Button variant="solid" size="sm" onClick={() => refetch()}>Retry</Button>}
      />
    )
  }

  /* ─── Nothing uploaded yet ───────────────────────────────────────────── */
  if (!isLoading && allFilms.length === 0) {
    return (
      <EmptyState
        icon={FilmIcon}
        title="Empty slate"
        subtitle="No films yet. Be the first to put one in front of the community."
        action={
          isFilmmaker ? (
            <Link to="/upload" className="press inline-flex items-center min-h-[48px] px-4 bg-k-red text-k-paper font-extrabold text-[14px] rounded-xl">
              UPLOAD YOUR FILM
            </Link>
          ) : undefined
        }
      />
    )
  }

  const shown = filter === ranked
    ? allFilms.filter((f) => f.id !== featured?.id)
    : filter === NEWEST
      ? [...allFilms].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : allFilms.filter((f) => f.genre.includes(filter))
  const pins = shown.map(filmPin)
  if (filter === ranked) {
    // The films that suit you come first; the week's cards sit just under them.
    const cards: Pin[] = []
    if (festival) cards.push({ key: 'festival', height: 0.9, node: <FestivalPin event={festival} /> })
    if (featured) cards.push({ key: 'winner', height: 2.1, node: <WinnerPin film={featured} /> })
    cards.push({
      key: 'vote',
      height: 1.9,
      node: <VotePin films={ballot ?? []} voted={!!myVote?.filmId} votedFor={ballot?.find((f) => f.id === myVote?.filmId)?.title} />,
    })
    pins.splice(2, 0, ...cards)
  }

  return (
    <div className="min-h-full">
      <h1 className="sr-only">Home</h1>
      <div className="max-w-7xl mx-auto px-3 sm:px-4 pt-1 lg:pt-6 pb-4 flex flex-col gap-3">
        <Chips
          label="What to show"
          options={[ranked, NEWEST, ...genres]}
          value={filter}
          onChange={setFilter}
          lead={user && (
            <Link to="/profile/me?tab=saved" className="shrink-0 inline-flex items-center gap-1.5 k-label text-[13px] font-semibold px-3 min-h-[44px] border-[1.5px] border-foreground bg-k-mustard text-k-ink press rounded-full">
              <Bookmark size={15} aria-hidden="true" /> Saved
            </Link>
          )}
        />
        {filter === FOR_YOU && (
          <p className="text-[13px] text-muted-foreground">
            Ordered by what you make, save, vote for and rate, then by what others like.
            {!user?.favoriteGenres?.length && (
              <> · <Link to="/profile/me/edit" className="underline underline-offset-4 py-3.5">Pick your favourite scenes</Link></>
            )}
          </p>
        )}
        {isLoading ? (
          <PinWall pins={skeletons} />
        ) : pins.length ? (
          <PinWall pins={pins} />
        ) : (
          <EmptyState icon={FilmIcon} title="Nothing here yet" subtitle="Films show up here as more are released." />
        )}
      </div>
    </div>
  )
}
