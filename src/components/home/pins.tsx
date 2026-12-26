import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bookmark, Play } from 'lucide-react'
import { useToggleSave } from '@/hooks/useFilms'
import { useAccountGate } from '@/hooks/useAccountGate'
import { getWeekCountdown } from '@/lib/votingUtils'
import { cn, plural } from '@/lib/utils'
import { pinShape } from '@/lib/wall'
import { toast } from '@/store/toastStore'
import type { Film } from '@/types'
import { FilmStill, TrailerTag } from '@/components/klaket/FilmCards'
import { timeLeft, type FestivalEvent } from '@/lib/events'

/** A film on the wall: mostly picture, with a save button on it. */
export function FilmPin({ film, saved, highlighted = false }: { film: Film; saved: boolean; highlighted?: boolean }) {
  const shape = pinShape(film.id)
  return (
    <article id={`published-film-${film.id}`} className={cn('relative', highlighted && 'outline outline-4 outline-k-mustard outline-offset-2')}>
      <Link to={`/film/${film.id}`} className="press group block">
        <span className="relative block border-[1.5px] border-foreground">
          <FilmStill film={film} className={shape.className} />
          {film.trailerOnly ? (
            <TrailerTag className="absolute start-1.5 bottom-1.5" />
          ) : film.trailerUrl && (
            <span className="absolute start-1.5 bottom-1.5 w-8 h-8 flex items-center justify-center bg-k-ink text-k-paper">
              <Play size={14} aria-hidden="true" />
            </span>
          )}
        </span>
        <b className="block text-[14px] leading-tight mt-1.5 line-clamp-2 break-words group-hover:text-hot">{film.title}</b>
        <span className="block text-[13px] text-muted-foreground truncate">{film.uploader?.name ?? 'Unknown'}</span>
      </Link>
      <SaveButton film={film} saved={saved} />
    </article>
  )
}

function SaveButton({ film, saved }: { film: Film; saved: boolean }) {
  const toggle = useToggleSave(film.id)
  // Show the tap straight away; the saved list catches up.
  const [wanted, setWanted] = useState<boolean | null>(null)
  const on = wanted ?? saved
  const signedIn = useAccountGate()

  const save = () => {
    if (!signedIn()) return
    setWanted(!on)
    toggle.mutate(!on, {
      onSuccess: () => toast.success(!on ? 'Saved to your profile.' : 'Removed from saved.'),
      onError: () => setWanted(on),
    })
  }

  return (
    <button
      type="button"
      onClick={save}
      disabled={toggle.isPending}
      aria-pressed={on}
      aria-label={on ? `Remove ${film.title} from saved` : `Save ${film.title}`}
      className={cn(
        'press absolute top-1.5 end-1.5 w-11 h-11 flex items-center justify-center border-[1.5px] border-k-ink',
        on ? 'bg-k-mustard text-k-ink' : 'bg-k-paper text-k-ink hover:bg-k-mustard',
      )}
    >
      <Bookmark size={18} fill={on ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  )
}

/** Last week's winner, as a poster. */
export function WinnerPin({ film }: { film: Film }) {
  return (
    <Link to={`/film/${film.id}`} aria-label={`Film of the week: ${film.title}`} className="press block bg-k-red text-k-paper border-[1.5px] border-foreground">
      <span className="block px-2.5 py-2 k-label text-[13px] font-semibold">★ Film of the week</span>
      <FilmStill film={film} eager className="aspect-[2/3] mx-2 border-[1.5px] border-k-ink" />
      {film.trailerOnly && <TrailerTag className="inline-block mx-2.5 mt-2" />}
      <span className="block px-2.5 pt-2 pb-2.5">
        <span lang="ar" className="k-poster block text-[20px] text-k-mustard">فيلم الأسبوع</span>
        <b className="k-display block text-[20px] uppercase break-words">{film.title}</b>
        <span className="block text-[13px] mt-1">{film.uploader?.name ?? 'Unknown'} · {plural(film.winningVotes ?? film.votes ?? 0, 'vote')}</span>
      </span>
    </Link>
  )
}

/** The week's vote, one card among the films. */
export function VotePin({ films, votedFor, voted }: { films: Film[]; voted: boolean; votedFor?: string }) {
  // Two or four tiles, so the grid never has a hole in it.
  const tiles = films.slice(0, films.length >= 4 ? 4 : films.length >= 2 ? 2 : 1)
  return (
    <Link to="/events" className="press block bg-k-ink text-k-paper border-[1.5px] border-foreground">
      {films.length > 0 && (
        <span className={cn('grid gap-px bg-k-smoke', tiles.length > 1 && 'grid-cols-2')} aria-hidden="true">
          {tiles.map((f) => <FilmStill key={f.id} film={f} className="aspect-square" />)}
        </span>
      )}
      <span className="block p-3">
        <b className="k-display block text-[18px]">{voted ? 'YOUR VOTE IS IN' : 'THIS WEEK’S VOTE'}</b>
        <span className="block text-[13px] mt-1">
          {voted && votedFor ? `You voted for ${votedFor}.` : films.length ? `${plural(films.length, 'film')} in the running.` : 'No films entered yet this week.'}
        </span>
        <span className="block text-[13px] font-bold text-k-mustard">Closes in {getWeekCountdown()}</span>
        <span className="mt-2 flex items-center justify-center min-h-[44px] bg-k-red font-extrabold text-[13px]">
          {voted || !films.length ? 'See events' : 'Vote now'} →
        </span>
      </span>
    </Link>
  )
}

/** An open festival event, as one card among the films. */
export function FestivalPin({ event }: { event: FestivalEvent }) {
  return (
    <Link to={`/events?event=${event.id}`} className="press block bg-k-mustard text-k-ink border-[1.5px] border-foreground">
      <span className="block p-3">
        <span className="k-label block text-[13px] font-semibold">Festival · closes in {timeLeft(event.endsAt)}</span>
        <b className="k-display block text-[20px] uppercase break-words mt-1">{event.name}</b>
        <span className="mt-2 flex items-center justify-center min-h-[44px] bg-k-ink text-k-paper font-extrabold text-[13px]">
          Vote for the awards →
        </span>
      </span>
    </Link>
  )
}

export function PinSkeleton({ shape }: { shape: string }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-1.5">
      <div className={cn('skeleton', shape)} />
      <div className="skeleton h-3 w-3/4" />
    </div>
  )
}
