import { useMemo, useState } from 'react'
import { AlertCircle, Film as FilmIcon } from 'lucide-react'
import { useFilmPages } from '@/hooks/useFilms'
import { useDebounced } from '@/hooks/useDebounced'
import type { FilmListParams } from '@/lib/api'
import { LOOKS } from '@/lib/looks'
import { GENRES, cn, plural } from '@/lib/utils'
import { PosterCard, PosterCardSkeleton } from '@/components/klaket/FilmCards'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { Chips, LoadMore, SearchBox } from './Filters'

type SortOption = 'Latest' | 'Top rated' | 'Most discussed'
const SORT_PARAM: Record<SortOption, FilmListParams['sort']> = {
  Latest: 'newest',
  'Top rated': 'top',
  'Most discussed': 'discussed',
}
const SCENES = ['All', ...GENRES]
const GRID = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3'

/** Every film as a poster, searched and filtered on the server a page at a time. */
export default function PosterWall({ initialQuery = '' }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery)
  const [scene, setScene] = useState('All')
  const [look, setLook] = useState('')
  const [sort, setSort] = useState<SortOption>('Latest')
  const q = useDebounced(query.trim(), 300)
  const films = useFilmPages(
    { q: q || undefined, genre: scene === 'All' ? undefined : scene, look: look || undefined, sort: SORT_PARAM[sort] },
    24,
  )
  const results = useMemo(() => films.data?.pages.flat() ?? [], [films.data])

  return (
    <div className="w-full max-w-6xl mx-auto px-4 pb-4 flex flex-col gap-4">
      <SearchBox id="posters-q" label="Search films, directors, schools" placeholder="Try “documentary” or “Cairo”" value={query} onChange={setQuery} />
      <Chips label="Filter by scene (genre)" options={SCENES} value={scene} onChange={setScene} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex border-[1.5px] border-foreground rounded-2xl overflow-hidden" role="group" aria-label="Sort">
          {(Object.keys(SORT_PARAM) as SortOption[]).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={sort === s}
              onClick={() => setSort(s)}
              className={cn('k-label text-[13px] font-semibold px-2.5 min-h-[44px]', sort === s ? 'bg-solid text-solid-foreground' : 'hover:bg-foreground/5')}
            >
              {s}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 k-label text-[13px] font-semibold">
          Look
          <select
            value={look}
            onChange={(e) => setLook(e.target.value)}
            className="border-[1.5px] border-foreground bg-field text-foreground px-2 min-h-[44px] text-[16px] rounded-xl"
          >
            <option value="">Any</option>
            {LOOKS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
      </div>
      <p className="k-label text-[13px] text-muted-foreground min-h-[18px]" aria-live="polite">
        {films.data && (films.hasNextPage ? `${results.length}+ films` : plural(results.length, 'film'))}
      </p>

      {films.isPending ? (
        <div className={GRID}>{Array.from({ length: 8 }).map((_, i) => <PosterCardSkeleton key={i} />)}</div>
      ) : films.isError ? (
        <EmptyState
          icon={AlertCircle}
          title="Couldn’t load films"
          subtitle="Something went wrong reaching the server."
          action={<Button variant="solid" size="sm" onClick={() => films.refetch()}>Retry</Button>}
        />
      ) : results.length === 0 ? (
        <EmptyState icon={FilmIcon} title="No matches" subtitle="Try a different word, scene or look." />
      ) : (
        <>
          <div className={GRID}>{results.map((f) => <PosterCard key={f.id} film={f} />)}</div>
          {films.hasNextPage && <LoadMore busy={films.isFetchingNextPage} onClick={() => films.fetchNextPage()} />}
        </>
      )}
    </div>
  )
}
