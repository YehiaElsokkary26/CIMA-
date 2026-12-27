import { useState } from 'react'
import { Link } from 'react-router-dom'
import { cn, formatRuntime } from '@/lib/utils'
import { artSeed, posterColors, stillKindFor } from '@/lib/klaket'
import type { Film } from '@/types'
import Still from './Still'

/* ─── Film still: the real thumbnail with a halftone screen, or an illustration ─ */

export function FilmStill({ film, className, eager = false }: {
  film: Pick<Film, 'id' | 'title' | 'thumbnailUrl'>
  className?: string
  /** Fetch the picture now instead of when it scrolls into view. */
  eager?: boolean
}) {
  // A dead or blocked image link shows the illustration instead of a broken box.
  // Keyed by URL, so a new thumbnail gets a fresh try.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = !!film.thumbnailUrl && failedSrc !== film.thumbnailUrl
  return (
    <div className={cn('relative overflow-hidden bg-k-ink', className)}>
      {showImage ? (
        <>
          <img
            src={film.thumbnailUrl}
            alt=""
            loading={eager ? 'eager' : 'lazy'}
            onError={() => setFailedSrc(film.thumbnailUrl ?? null)}
            className="absolute inset-0 w-full h-full object-cover"
            style={{ filter: 'contrast(1.08) saturate(0.85)' }}
          />
          <div className="halftone absolute inset-0 opacity-30 mix-blend-multiply" aria-hidden="true" />
        </>
      ) : (
        <Still kind={stillKindFor(artSeed(film))} className="absolute inset-0" />
      )}
    </div>
  )
}

/** Marks a release that has only its trailer so far. */
export function TrailerTag({ className }: { className?: string }) {
  return <span className={cn('k-label text-[13px] font-semibold bg-k-mustard text-k-ink px-1 py-px rounded-md', className)}>Trailer only</span>
}

/* ─── Poster card: vertical afeesh for grids (Home, Explore, Profile) ────────── */

export function PosterCard({
  film,
  className,
  domId,
  highlighted = false,
}: {
  film: Film
  className?: string
  /** DOM id so the page can scroll to it (e.g. right after publishing) */
  domId?: string
  /** Mustard ring to point out a just-published film */
  highlighted?: boolean
}) {
  const c = posterColors(artSeed(film))
  return (
    <Link
      id={domId}
      to={`/film/${film.id}`}
      className={cn(
        'press flex flex-col border-[1.5px] border-foreground hover:-translate-y-0.5 transition-transform rounded-2xl overflow-hidden',
        highlighted && 'outline outline-4 outline-k-mustard outline-offset-2',
        className,
      )}
      style={{ background: c.bg, color: c.fg }}
    >
      <div className="relative m-2 mb-0 border-[1.5px] border-k-ink aspect-[4/5] rounded-xl overflow-hidden">
        <FilmStill film={film} className="absolute inset-0" />
        {film.genre?.[0] && (
          <span className="k-label absolute end-1 top-1 text-[13px] bg-k-ink text-k-paper px-1 py-px rounded-md">
            {film.genre[0]}
          </span>
        )}
        {film.isFilmOfTheWeek && (
          <span className="k-label absolute start-1 top-1 text-[13px] bg-k-mustard text-k-ink px-1 py-px font-semibold rounded-md">
            ★ FOTW
          </span>
        )}
        {film.trailerOnly && <TrailerTag className="absolute start-1 bottom-1" />}
      </div>
      <div className="px-2 pt-1.5 pb-2 flex flex-col gap-0.5 min-w-0">
        <span className="k-display text-[14px] leading-[1.05] line-clamp-2 uppercase" style={{ fontStretch: '115%' }}>
          {film.title}
        </span>
        <span className="k-label text-[13px] mt-1 truncate">
          {[film.uploader?.name ?? 'Unknown', film.runtime ? formatRuntime(film.runtime) : film.year].filter(Boolean).join(' · ')}
        </span>
      </div>
    </Link>
  )
}

/* ─── Skeletons that match the cards ────────────────────────────────────── */

export function PosterCardSkeleton() {
  return (
    <div className="border-[1.5px] border-rule p-2 flex flex-col gap-2 rounded-2xl overflow-hidden" aria-hidden="true">
      <div className="skeleton aspect-[4/5]" />
      <div className="skeleton h-3 w-3/4" />
      <div className="skeleton h-2.5 w-1/2" />
    </div>
  )
}
