import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertCircle, Clapperboard, Loader2, X } from 'lucide-react'
import { useExploreClips, useFilm, useSavedFilms } from '@/hooks/useFilms'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { CLIP_SECONDS, LOOKS } from '@/lib/looks'
import { cn } from '@/lib/utils'
import type { Film } from '@/types'
import { PageTitle } from '@/components/klaket/primitives'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import ClipFeed from '@/components/explore/ClipFeed'
import ClipWall, { ClipViewer } from '@/components/explore/ClipWall'
import { Chips, LoadMore } from '@/components/explore/Filters'
import PeopleDirectory from '@/components/explore/PeopleDirectory'
import PosterWall from '@/components/explore/PosterWall'

const TABS = [['clips', 'Clips'], ['posters', 'Posters'], ['people', 'People']] as const
type Tab = (typeof TABS)[number][0]
const EVERY_LOOK = 'Every look'

/** The clip last on screen, so coming back from a film lands on it. */
let lastSeenId: string | undefined
const remember = (id: string) => { lastSeenId = id }

export default function ExplorePage() {
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab')
  const tab: Tab = asked === 'posters' || asked === 'people' ? asked : 'clips'
  const setTab = (t: Tab) => setParams(t === 'clips' ? {} : { tab: t }, { replace: true })

  if (tab === 'clips') return <Clips setTab={setTab} />
  return (
    <div className="min-h-full flex flex-col gap-4">
      <div className="w-full max-w-6xl mx-auto px-4 pt-2 lg:pt-8 flex flex-col gap-3">
        <PageTitle en="EXPLORE" ar="استكشف" />
        <Tabs tab={tab} setTab={setTab} />
      </div>
      {tab === 'posters' ? <PosterWall initialQuery={params.get('q') ?? ''} /> : <PeopleDirectory />}
    </div>
  )
}

function Tabs({ tab, setTab, onInk = false }: { tab: Tab; setTab: (t: Tab) => void; onInk?: boolean }) {
  return (
    <div role="group" aria-label="What to explore" className={cn('grid grid-cols-3 border-[1.5px] w-full sm:max-w-md rounded-xl overflow-hidden', onInk ? 'border-k-paper' : 'border-foreground')}>
      {TABS.map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={tab === id}
          onClick={() => setTab(id)}
          className={cn(
            'min-h-[44px] font-extrabold text-[14px]',
            tab === id
              ? onInk ? 'bg-k-paper text-k-ink' : 'bg-solid text-solid-foreground'
              : onInk ? 'hover:text-k-mustard' : 'hover:bg-foreground/5',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function Clips({ setTab }: { setTab: (t: Tab) => void }) {
  const wide = useMediaQuery('(min-width: 1024px)')
  const [params, setParams] = useSearchParams()
  const look = params.get('look') ?? ''
  const filmId = params.get('film') ?? ''
  const [muted, setMuted] = useState(true)

  const clips = useExploreClips(look)
  const loaded = useMemo(() => clips.data?.pages.flat() ?? [], [clips.data])
  // A film someone linked to may sit pages away: fetch it and put it first.
  const farAway = !!filmId && !clips.isPending && !loaded.some((f) => f.id === filmId)
  const linked = useFilm(farAway ? filmId : '')
  const { data: savedFilms } = useSavedFilms()
  const savedIds = useMemo(() => new Set((savedFilms ?? []).map((f) => f.id)), [savedFilms])

  const films = useMemo(() => {
    const first = farAway && linked.data ? [linked.data] : []
    const seen = new Set<string>()
    return [...first, ...loaded].filter((f: Film) => !seen.has(f.id) && !!seen.add(f.id))
  }, [loaded, linked.data, farAway])

  const setLook = (l: string) => setParams(l ? { look: l } : {})
  const openClip = useCallback((id: string) => setParams((p) => {
    const next = new URLSearchParams(p)
    if (id) next.set('film', id)
    else next.delete('film')
    return next
  }, { replace: true }), [setParams])
  const closeClip = useCallback(() => openClip(''), [openClip])
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = clips
  const more = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])
  const toggleSound = () => setMuted((m) => !m)

  const waiting = clips.isPending || (farAway && linked.isPending)
  const problem = clips.isError ? (
    <EmptyState
      icon={AlertCircle}
      title="Couldn’t load clips"
      subtitle="Something went wrong reaching the server."
      action={<Button variant="solid" size="sm" onClick={() => clips.refetch()}>Retry</Button>}
    />
  ) : !waiting && !films.length ? (
    <EmptyState
      icon={Clapperboard}
      title={look ? 'Nothing with this look yet' : 'No films yet'}
      subtitle={look ? `No film is tagged “${look}”.` : 'Clips appear here as filmmakers release their films.'}
      action={look ? <Button variant="solid" size="sm" onClick={() => setLook('')}>Show every look</Button> : undefined}
    />
  ) : null

  if (!wide) {
    return (
      <div className="fixed inset-x-0 top-0 bottom-[calc(var(--tabbar)+env(safe-area-inset-bottom))] bg-k-ink text-k-paper flex flex-col">
        <h1 className="sr-only">Explore</h1>
        <div className="shrink-0 px-4 py-2 safe-area-top flex flex-col gap-2">
          <Tabs tab="clips" setTab={setTab} onInk />
          {look && (
            <button
              type="button"
              onClick={() => setLook('')}
              aria-label={`Stop showing only ${look}`}
              className="press self-start inline-flex items-center gap-2 min-h-[44px] px-2.5 bg-k-mustard text-k-ink font-bold text-[13px] rounded-xl"
            >
              {look} <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
        {problem ? (
          <div className="flex-1 bg-background text-foreground flex items-center justify-center">{problem}</div>
        ) : waiting ? (
          <div className="flex-1 flex items-center justify-center" role="status" aria-label="Loading clips">
            <Loader2 size={28} className="animate-spin" aria-hidden="true" />
          </div>
        ) : (
          <ClipFeed
            key={`${look}|${filmId}`}
            films={films}
            savedIds={savedIds}
            startId={filmId || lastSeenId}
            muted={muted}
            onSound={toggleSound}
            onLook={setLook}
            onSeen={remember}
            onNearEnd={more}
          />
        )}
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto px-4 pt-8 flex flex-col gap-4">
      <PageTitle en="EXPLORE" ar="استكشف" sub={`${CLIP_SECONDS} seconds from each film. Point at one to play it.`} />
      <Tabs tab="clips" setTab={setTab} />
      <Chips label="Filter by look" options={[EVERY_LOOK, ...LOOKS]} value={look || EVERY_LOOK} onChange={(l) => setLook(l === EVERY_LOOK ? '' : l)} />
      {problem ?? (waiting ? (
        <div className="grid grid-cols-2 xl:grid-cols-3 gap-4" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton aspect-video" />)}
        </div>
      ) : (
        <>
          <ClipWall films={films} onOpen={openClip} />
          {hasNextPage && <LoadMore busy={isFetchingNextPage} onClick={more} />}
        </>
      ))}
      {filmId && films.some((f) => f.id === filmId) && (
        <ClipViewer
          films={films}
          filmId={filmId}
          savedIds={savedIds}
          muted={muted}
          onSound={toggleSound}
          onLook={setLook}
          onMove={openClip}
          onClose={closeClip}
        />
      )}
    </div>
  )
}
