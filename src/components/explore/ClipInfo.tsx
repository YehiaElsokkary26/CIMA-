import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bookmark, Share2, Volume2, VolumeX } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useToggleSave } from '@/hooks/useFilms'
import { useAccountGate } from '@/hooks/useAccountGate'
import { toast } from '@/store/toastStore'
import type { Film } from '@/types'
import { TrailerTag } from '@/components/klaket/FilmCards'

/** Title, filmmaker, how it was shot, looks to browse, and the way to the film. Paper on ink. */
export function ClipInfo({ film, onLook, className }: { film: Film; onLook: (look: string) => void; className?: string }) {
  return (
    <div className={cn('bg-k-ink text-k-paper flex flex-col gap-2.5', className)}>
      <div className="min-w-0">
        {film.trailerOnly && <TrailerTag className="inline-block mb-1.5" />}
        <h2 className="k-display text-[22px] lg:text-[32px] uppercase line-clamp-2 break-words">{film.title}</h2>
        <p className="text-[13.5px] truncate py-3.5 -mt-2.5 -mb-3.5">
          <Link to={`/profile/${film.uploaderId}`} className="py-3.5 font-bold underline underline-offset-4 decoration-k-smoke hover:text-k-mustard">
            {film.uploader?.name ?? 'Unknown filmmaker'}
          </Link>
          {film.uploader?.school && <span className="text-k-sand"> · {film.uploader.school}</span>}
        </p>
      </div>
      {film.shotNote ? (
        <p className="text-[14px] leading-snug">
          <b className="block text-k-mustard text-[13px]">How we shot it</b>
          <span className="line-clamp-3 lg:line-clamp-none">{film.shotNote}</span>
        </p>
      ) : film.logline || film.description ? (
        <p className="text-[13.5px] leading-snug text-k-sand line-clamp-2 lg:line-clamp-5">{film.logline || film.description}</p>
      ) : null}
      {!!film.looks?.length && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="More films that look like this">
          {film.looks.map((l) => (
            <button key={l} type="button" onClick={() => onLook(l)} className="press min-h-[44px] px-2.5 border border-k-sand text-[13px] font-semibold hover:border-k-mustard hover:text-k-mustard">
              {l}
            </button>
          ))}
        </div>
      )}
      <Link to={`/film/${film.id}`} className="press flex items-center justify-between min-h-[48px] px-3.5 bg-k-red text-k-paper font-extrabold text-[15px] hover:brightness-110">
        <span>{film.videoUrl ? 'Watch the film' : film.trailerOnly ? 'See the trailer' : 'See the film'}</span>
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  )
}

const SQUARE = 'press w-12 h-12 flex items-center justify-center bg-k-ink border-[1.5px] border-k-paper text-k-paper hover:text-k-mustard'

/** Save, share and sound: square buttons over the clip. */
export function ClipActions({ film, saved, hasSound, muted, onSound, className }: {
  film: Film
  saved: boolean
  hasSound: boolean
  muted: boolean
  onSound: () => void
  className?: string
}) {
  const toggle = useToggleSave(film.id)
  // Show the tap straight away; the saved list catches up.
  const [wanted, setWanted] = useState<boolean | null>(null)
  const on = wanted ?? saved
  const signedIn = useAccountGate()

  const save = () => {
    if (!signedIn()) return
    const next = !on
    setWanted(next)
    toggle.mutate(next, {
      onSuccess: () => toast.success(next ? 'Saved to your profile.' : 'Removed from saved.'),
      onError: () => setWanted(!next),
    })
  }
  const share = async () => {
    const url = `${window.location.origin}/film/${film.id}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied.')
    } catch {
      toast.info(url)
    }
  }

  return (
    <div className={cn('flex gap-2', className)}>
      {hasSound && (
        <button type="button" onClick={onSound} aria-pressed={!muted} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} className={SQUARE}>
          {muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        </button>
      )}
      <button type="button" onClick={save} disabled={toggle.isPending} aria-pressed={on} aria-label={on ? `Remove ${film.title} from saved` : `Save ${film.title}`} className={cn(SQUARE, on && 'bg-k-mustard text-k-ink hover:text-k-ink')}>
        <Bookmark size={20} fill={on ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>
      <button type="button" onClick={share} aria-label={`Copy a link to ${film.title}`} className={SQUARE}>
        <Share2 size={19} aria-hidden="true" />
      </button>
    </div>
  )
}
