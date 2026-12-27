import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertCircle, Check } from 'lucide-react'
import { useEvent, useEvents, useEventVote } from '@/hooks/useEvents'
import { pickEvent, timeLeft, type FestivalEventDetail } from '@/lib/events'
import { cn, plural } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { useAccountGate } from '@/hooks/useAccountGate'
import { FilmStill, TrailerTag } from '@/components/klaket/FilmCards'
import { SectionHeader, VoteCircle } from '@/components/klaket/primitives'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const LINK = 'k-label text-[13px] font-semibold underline underline-offset-4 min-h-[44px] inline-flex items-center'

/** The current festival event: vote for its awards, or see who won them. */
export default function Festival() {
  const isAdmin = useAuthStore((s) => !!s.user?.isAdmin)
  const [params, setParams] = useSearchParams()
  const events = useEvents()
  const shown = pickEvent(events.data ?? [], params.get('event'))
  const event = useEvent(shown?.id)

  if (events.isPending) return <div className="max-w-5xl mx-auto px-4 pt-4"><div className="skeleton h-[220px]" aria-hidden="true" /></div>
  if (events.isError || event.isError) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="Couldn’t load the event"
        subtitle="Something went wrong reaching the server."
        action={<Button variant="solid" size="sm" onClick={() => { events.refetch(); event.refetch() }}>Retry</Button>}
      />
    )
  }
  if (!shown) {
    return (
      <section aria-label="Festival" className="max-w-5xl mx-auto px-4 pt-4 pb-6 flex flex-col gap-2">
        <SectionHeader title="FESTIVAL" />
        <p className="text-[14px] text-muted-foreground">No festival on right now. When one opens, you vote for its awards here.</p>
        {isAdmin && <Link to="/admin" className={cn(LINK, 'self-start')}>Set up an event →</Link>}
      </section>
    )
  }

  return (
    <section aria-label={shown.name} className="pb-8">
      <header className="bg-k-red text-k-paper border-b-[1.5px] border-foreground">
        <div className="max-w-5xl mx-auto px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-5 flex flex-col gap-1.5">
          <span className="k-label text-[13px] font-semibold">
            {shown.status === 'open'
              ? `Voting closes in ${timeLeft(shown.endsAt)}`
              : shown.status === 'closed'
                ? `The winners · voting closed ${day(shown.endsAt)}`
                : `Voting opens ${day(shown.startsAt)}`}
          </span>
          <h1 className="k-display text-[30px] sm:text-[40px] uppercase break-words">{shown.name}</h1>
          <span lang="ar" className="k-poster text-[24px] text-k-mustard">المهرجان</span>
          {shown.tagline && <p className="text-[14px] max-w-[52ch]">{shown.tagline}</p>}
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 pt-4 flex flex-col gap-4">
        {(events.data?.length ?? 0) > 1 && (
          <div className="scroll-x flex gap-1.5 -mx-4 px-4" role="group" aria-label="Events">
            {events.data!.map((e) => (
              <button
                key={e.id}
                type="button"
                aria-pressed={e.id === shown.id}
                onClick={() => setParams({ event: e.id }, { replace: true })}
                className={cn('press shrink-0 min-h-[44px] px-3 border-[1.5px] border-foreground k-label text-[13px] font-semibold rounded-full', e.id === shown.id ? 'bg-solid text-solid-foreground' : 'hover:bg-foreground/5')}
              >
                {e.name}
              </button>
            ))}
          </div>
        )}
        {!event.data ? (
          <div className="skeleton h-[260px]" aria-hidden="true" />
        ) : event.data.status === 'closed' ? (
          <Winners event={event.data} />
        ) : (
          <Ballot key={event.data.id} event={event.data} />
        )}
      </div>
    </section>
  )
}

/** One award at a time: tap a frame to vote, tap another to move your vote. */
function Ballot({ event }: { event: FestivalEventDetail }) {
  const userId = useAuthStore((s) => s.user?.id)
  const signedIn = useAccountGate()
  const vote = useEventVote(event.id)
  const [awardId, setAwardId] = useState(event.categories[0]?.id)
  const open = event.status === 'open'
  const award = event.categories.find((c) => c.id === awardId) ?? event.categories[0]
  const picked = award ? event.myVotes[award.id] : undefined
  const done = event.categories.filter((c) => event.myVotes[c.id]).length
  if (!award) return null

  return (
    <>
      {open && (
        <>
          <div className="scroll-x flex gap-1.5 -mx-4 px-4" role="group" aria-label="Awards">
            {event.categories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.id === award.id}
                onClick={() => setAwardId(c.id)}
                className={cn('press shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 border-[1.5px] border-foreground font-extrabold text-[13px] rounded-full', c.id === award.id ? 'bg-k-mustard text-k-ink' : 'hover:bg-foreground/5')}
              >
                {c.name}
                {event.myVotes[c.id] && <Check size={15} aria-label="voted" />}
              </button>
            ))}
          </div>
          <p className="text-[14px]" role="status">
            {!userId
              ? 'Sign in to vote in the awards.'
              : done === event.categories.length
              ? 'You voted in every award. You can change a vote until voting closes.'
              : `Tap a film to give it ${award.name}. ${done} of ${plural(event.categories.length, 'award')} voted.`}
          </p>
        </>
      )}
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-4">
        {event.films.map((f) => {
          const own = f.uploaderId === userId
          const selected = f.id === picked
          return (
            <li key={f.id} className="min-w-0 flex flex-col gap-1">
              <button
                type="button"
                disabled={!open || own || vote.isPending}
                onClick={() => signedIn() && vote.mutate({ categoryId: award.id, filmId: f.id })}
                aria-pressed={selected}
                aria-label={own ? `${f.title}: your film, you can't vote for it` : `Give ${award.name} to ${f.title}`}
                className="press flex flex-col gap-1 text-start disabled:cursor-default"
              >
                <span className="relative block">
                  <FilmStill film={f} className={cn('aspect-[4/5] border-[1.5px] border-foreground rounded-xl overflow-hidden', own && open && 'opacity-60')} />
                  {f.trailerOnly && <TrailerTag className="absolute start-1 bottom-1" />}
                  {selected && <VoteCircle className="-left-2 -top-2 w-[calc(100%+16px)] h-[calc(100%+16px)]" />}
                </span>
                <b className="text-[14px] leading-tight line-clamp-2 break-words">{f.title}</b>
                <span className="text-[13px] text-muted-foreground truncate">{own ? 'Your film' : f.uploader?.name ?? 'Unknown'}</span>
              </button>
              <Link to={`/film/${f.id}`} className={LINK}>Watch →</Link>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Winners({ event }: { event: FestivalEventDetail }) {
  const byId = new Map(event.films.map((f) => [f.id, f]))
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {event.categories.map((c) => {
        const won = (event.results?.[c.id] ?? []).flatMap((r) => {
          const film = byId.get(r.filmId)
          return film ? [{ film, votes: r.votes }] : []
        })
        return (
          <li key={c.id} className="border-[1.5px] border-foreground bg-card flex flex-col rounded-2xl overflow-hidden">
            <h2 className="px-3 py-2 bg-k-mustard text-k-ink border-b-[1.5px] border-foreground font-black text-[15px] uppercase">
              ★ {c.name}{won.length > 1 && ' · tie'}
            </h2>
            {won.length ? won.map(({ film, votes }) => (
              <Link key={film.id} to={`/film/${film.id}`} className="press group grid grid-cols-[84px_minmax(0,1fr)] gap-3 items-center p-2.5 border-b border-rule last:border-b-0">
                <FilmStill film={film} className="aspect-[4/5] border-[1.5px] border-foreground rounded-xl overflow-hidden" />
                <span className="min-w-0">
                  <b className="block text-[16px] leading-tight break-words group-hover:text-hot">{film.title}</b>
                  <span className="block text-[13px] text-muted-foreground truncate">{film.uploader?.name ?? 'Unknown'}</span>
                  <span className="block k-label text-[13px]">{plural(votes, 'vote')}</span>
                </span>
              </Link>
            )) : <p className="p-3 text-[14px] text-muted-foreground">No votes.</p>}
          </li>
        )
      })}
    </ul>
  )
}
