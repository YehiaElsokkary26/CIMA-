import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, Film as FilmIcon } from 'lucide-react'
import { useFeaturedFilm, useFilms, useMyVoteThisWeek, usePastWinners, useVoteFilm } from '@/hooks/useFilms'
import { getCurrentWeekKey, getMsUntilNextWeek, getWeekCountdown, previousWeekKey } from '@/lib/votingUtils'
import { timecode, weekNumber } from '@/lib/klaket'
import { cn, plural } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { useAccountGate } from '@/hooks/useAccountGate'
import { toast } from '@/store/toastStore'
import type { Film } from '@/types'
import { FilmStill, TrailerTag } from '@/components/klaket/FilmCards'
import { Clap, SectionHeader, VoteCircle } from '@/components/klaket/primitives'
import EmptyState from '@/components/ui/EmptyState'
import Festival from '@/components/events/Festival'

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** What's on: the festival, this week's vote, then the winners so far. */
export default function EventsPage() {
  return (
    <div className="min-h-full">
      <Festival />
      <WeeklyVote />
      <Winners />
    </div>
  )
}

// The week's films laid out as a contact sheet. Tap a frame to circle it,
// then lock the vote. One vote per person per week (enforced by the server).
function WeeklyVote() {
  const user = useAuthStore((s) => s.user)
  const signedIn = useAccountGate()
  // Only this week's films are on the ballot (the server enforces this too).
  const { data: serverFilms, isPending: isLoading, isError, refetch } = useFilms({ week: 'current' })
  const { data: myVote, isLoading: checkingVote } = useMyVoteThisWeek()
  const vote = useVoteFilm()

  const films: Film[] = useMemo(() => {
    const all = serverFilms ?? []
    const wk = getCurrentWeekKey()
    const thisWeek = all.filter((f) => f.weekKey === wk)
    return [...(thisWeek.length ? thisWeek : all)].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  }, [serverFilms])

  const locked = myVote?.filmId ?? null
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => {
    if (locked) setPicked(locked)
  }, [locked])

  const totalVotes = films.reduce((n, f) => n + (f.votes ?? 0), 0)
  const pickedFilm = films.find((f) => f.id === picked)
  const lockedFilm = films.find((f) => f.id === locked)
  const sweep = Math.round((1 - getMsUntilNextWeek() / WEEK_MS) * 360)
  const [count, unit] = getWeekCountdown().split(' ')

  const lockVote = () => {
    if (!signedIn() || !picked || locked || vote.isPending) return
    vote.mutate(picked, {
      onSuccess: () => toast.success('Vote locked. The envelope opens when the week ends.'),
    })
  }

  return (
    <section aria-label="This week’s vote" className="bg-k-ink text-k-paper">
      <div className="max-w-5xl mx-auto px-4 pt-5 pb-8 flex flex-col gap-4">
        <header className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="k-label text-[13px] text-k-mustard font-semibold">Week {weekNumber()} vote</span>
            <h1 className="k-display text-[30px] sm:text-[40px]" style={{ fontStretch: '120%' }}>
              CIRCLE
              <br />
              YOUR PICK
            </h1>
            <span lang="ar" className="k-poster text-[26px] text-k-coral">اختار فيلمك</span>
          </div>
          <div
            role="img"
            aria-label={`Voting closes in ${getWeekCountdown()}`}
            className="relative w-[104px] h-[104px] shrink-0 rounded-full border-2 border-k-paper"
            style={{ background: `conic-gradient(#F1B51C 0 ${sweep}deg, transparent ${sweep}deg)` }}
          >
            <div className="absolute inset-2 rounded-full bg-k-ink border border-k-paper flex flex-col items-center justify-center">
              <span className="k-display text-[24px] leading-none">{count}</span>
              <span className="k-label text-[13px]">{unit ?? 'left'}</span>
            </div>
            <div className="absolute left-1/2 inset-y-0 w-px bg-k-paper/50" aria-hidden="true" />
            <div className="absolute top-1/2 inset-x-0 h-px bg-k-paper/50" aria-hidden="true" />
          </div>
        </header>

        {isError ? (
          <EmptyState
            icon={AlertCircle}
            title="Couldn’t load the sheet"
            subtitle="Something went wrong reaching the server."
            action={
              <button type="button" onClick={() => refetch()} className="press min-h-[44px] px-4 bg-k-mustard text-k-ink font-extrabold text-[13px] rounded-xl">
                RETRY
              </button>
            }
            className="[&_h3]:text-k-paper [&_p]:text-k-sand"
          />
        ) : isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 p-4 bg-[#221E18]" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[180px] bg-k-smoke animate-pulse" />)}
          </div>
        ) : films.length === 0 ? (
          <EmptyState
            icon={FilmIcon}
            title="Nothing to vote on"
            subtitle="No films were entered this week. A film joins the vote the week it’s released."
            className="[&_h3]:text-k-paper [&_p]:text-k-sand [&_svg]:text-foreground"
          />
        ) : (
          <section aria-label="This week’s films" className="bg-[#221E18] border border-k-smoke rounded-2xl overflow-hidden">
            <Sprockets />
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3.5 gap-y-5 p-4">
              {films.map((f, i) => {
                const selected = f.id === picked
                // You can't vote for your own film (the server refuses it too).
                const own = f.uploaderId === user?.id
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={!!locked || own}
                    onClick={() => setPicked(f.id)}
                    aria-pressed={selected}
                    aria-label={own ? `${f.title}: your film, you can't vote for it` : `Vote for ${f.title} by ${f.uploader?.name ?? 'unknown'}`}
                    className={cn('relative flex flex-col gap-1 text-start disabled:cursor-default focus-visible:outline-k-mustard', own && !locked && 'opacity-60')}
                  >
                    <span className="relative block">
                      <FilmStill film={f} className="h-[112px] sm:h-[140px]" />
                      {f.trailerOnly && <TrailerTag className="absolute start-1 bottom-1" />}
                      {selected && <VoteCircle className="-left-2 -top-2 w-[calc(100%+16px)] h-[calc(100%+16px)]" />}
                    </span>
                    <span className="flex justify-between k-label text-[13px]">
                      <span className="text-[#E9842B]">▸ {String(i + 1).padStart(2, '0')}A</span>
                      <span className="text-k-sand">{f.runtime ? timecode(f.runtime * 60).slice(3, 8) : ''}</span>
                    </span>
                    <span className="font-extrabold text-[14px] leading-tight line-clamp-2">{f.title}</span>
                    <span className="text-[13px] text-k-sand truncate">{own ? 'Your film' : f.uploader?.name ?? 'Unknown'}</span>
                  </button>
                )
              })}
            </div>
            <Sprockets />
          </section>
        )}

        <div className="flex flex-col gap-2 lg:max-w-md lg:self-end lg:w-full">
          <span className={cn('k-label text-[13px]', pickedFilm || locked ? 'text-k-mustard' : 'text-k-sand')}>
            {locked
              ? `You voted for ${lockedFilm?.title ?? 'a film'} this week.`
              : pickedFilm
                ? `Your pick: ${pickedFilm.title}`
                : 'Tap a frame to circle it. You get one vote a week.'}
          </span>
          <button
            type="button"
            onClick={lockVote}
            disabled={!!user && (!picked || !!locked || vote.isPending || checkingVote)}
            className={cn(
              'press flex items-center justify-between min-h-[52px] px-4 font-black text-[16px] text-k-ink disabled:cursor-not-allowed',
              locked ? 'bg-k-paper' : 'bg-k-mustard disabled:opacity-60',
            )}
            style={{ fontStretch: '115%' }}
          >
            <span>{!user ? 'SIGN IN TO VOTE' : locked ? 'VOTE LOCKED ✓' : vote.isPending ? 'LOCKING…' : 'LOCK MY VOTE'}</span>
            <span className="k-label text-[13px] font-normal">
              {plural(films.length, 'film')} · {plural(totalVotes, 'vote')}
            </span>
          </button>
        </div>
      </div>
      <Clap variant="fixed" />
    </section>
  )
}

function Winners() {
  const { data: latest, isPending: loadingLatest } = useFeaturedFilm()
  const { data: past, isPending: loadingPast, isError, refetch } = usePastWinners()

  return (
    <div className="max-w-5xl mx-auto px-4 pt-8 grid gap-10 lg:grid-cols-2 lg:items-start">
      <section aria-label="Latest winner" className="flex flex-col gap-3">
        <SectionHeader title="LATEST WINNER" meta={latest ? `Week ${weekNumber(previousWeekKey())} vote` : undefined} />
        {loadingLatest ? (
          <div className="skeleton h-[220px]" aria-hidden="true" />
        ) : latest ? (
          <Link to="/reveal" className="press block border-[1.5px] border-foreground bg-k-red text-k-paper rounded-2xl overflow-hidden">
            <FilmStill film={latest} className="h-[200px] sm:h-[240px] border-b-[1.5px] border-k-ink" />
            {latest.trailerOnly && <TrailerTag className="inline-block mx-3 mt-3" />}
            <div className="p-3 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <h3 className="k-display text-[24px] uppercase break-words">{latest.title}</h3>
                <p className="text-[13px] mt-1 truncate">{latest.uploader?.name ?? 'Unknown'} · {plural(latest.winningVotes ?? 0, 'vote')}</p>
              </div>
              <span className="shrink-0 min-h-[44px] px-3 inline-flex items-center bg-k-ink text-k-paper font-extrabold text-[13px] rounded-xl">Watch the reveal →</span>
            </div>
          </Link>
        ) : (
          <p className="text-[14px] text-muted-foreground">The first winner is announced when this week’s vote closes.</p>
        )}
      </section>

      <section aria-label="Past winners" className="flex flex-col gap-1">
        <SectionHeader title="PAST WINNERS" />
        {loadingPast ? (
          <div className="flex flex-col gap-2 pt-2" aria-hidden="true">
            {Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-[68px]" />)}
          </div>
        ) : isError ? (
          <div className="flex items-center justify-between gap-3 py-3 text-[14px]">
            <span>Couldn’t load past winners.</span>
            <button type="button" onClick={() => refetch()} className="press min-h-[44px] px-3 border-[1.5px] border-foreground font-bold text-[13px] rounded-xl">Retry</button>
          </div>
        ) : past?.length ? (
          <ol>
            {past.map(({ weekKey, winningVotes, film }) => (
              <li key={weekKey} className="border-b border-rule">
                <Link to={`/film/${film.id}`} className="group grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                  <FilmStill film={film} className="h-[52px] border-[1.5px] border-foreground rounded-xl" />
                  <span className="min-w-0">
                    <b className="block text-[15px] truncate group-hover:text-hot">{film.title}</b>
                    <span className="block text-[13px] text-muted-foreground truncate">{film.uploader?.name ?? 'Unknown'} · {plural(winningVotes, 'vote')}</span>
                  </span>
                  <span className="k-label text-[13px] text-end">Week {weekNumber(previousWeekKey(weekKey))}<span className="block text-muted-foreground">{previousWeekKey(weekKey).slice(0, 4)}</span></span>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-[14px] text-muted-foreground pt-2">Winners from earlier weeks collect here.</p>
        )}
      </section>
    </div>
  )
}

function Sprockets() {
  return (
    <div
      aria-hidden="true"
      className="h-3.5 border-y border-k-smoke"
      style={{
        backgroundImage: 'repeating-linear-gradient(90deg, #F1E8D3 0 9px, transparent 9px 20px)',
        backgroundSize: '100% 6px',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: '6px center',
      }}
    />
  )
}
