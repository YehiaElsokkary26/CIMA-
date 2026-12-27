import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react'
import { useAutoplay } from '@/hooks/useMediaQuery'
import type { Film } from '@/types'
import { clipSource } from '@/lib/klaket'
import ClipMedia from './ClipMedia'
import { TrailerTag } from '@/components/klaket/FilmCards'
import { ClipActions, ClipInfo } from './ClipInfo'

/** Computer view: a wall of stills that play when pointed at. Click to open one large. */
export default function ClipWall({ films, onOpen }: { films: Film[]; onOpen: (id: string) => void }) {
  const [playing, setPlaying] = useState<string | null>(null)
  const autoplay = useAutoplay()
  const wait = useRef<number>()
  useEffect(() => () => window.clearTimeout(wait.current), [])

  // A short pause, so crossing the wall with the pointer doesn't start every clip.
  const point = (id: string) => {
    window.clearTimeout(wait.current)
    if (autoplay) wait.current = window.setTimeout(() => setPlaying(id), 150)
  }
  const leave = () => {
    window.clearTimeout(wait.current)
    setPlaying(null)
  }

  return (
    <ul className="grid grid-cols-2 xl:grid-cols-3 gap-4">
      {films.map((film) => (
        <li key={film.id} className="min-w-0">
          <button
            type="button"
            onClick={() => { leave(); onOpen(film.id) }}
            onMouseEnter={() => point(film.id)}
            onMouseLeave={leave}
            onFocus={() => point(film.id)}
            onBlur={leave}
            className="press group w-full text-start border-[1.5px] border-foreground bg-card flex flex-col rounded-2xl overflow-hidden"
          >
            <span className="relative block w-full aspect-video border-b-[1.5px] border-foreground">
              <ClipMedia film={film} active={playing === film.id} fit="fill" className="absolute inset-0" />
              {film.trailerOnly && <TrailerTag className="absolute end-2 top-2" />}
              {clipSource(film) && playing !== film.id && (
                <span className="absolute start-2 bottom-2 w-9 h-9 flex items-center justify-center bg-k-ink text-k-paper">
                  <Play size={16} aria-hidden="true" />
                </span>
              )}
            </span>
            <span className="px-3 py-2.5 flex flex-col gap-0.5 min-w-0 w-full">
              <b className="text-[16px] leading-tight truncate group-hover:text-hot">{film.title}</b>
              <span className="text-[13px] text-muted-foreground truncate">
                {[film.uploader?.name ?? 'Unknown filmmaker', ...(film.looks ?? []).slice(0, 2)].join(' · ')}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

interface ClipViewerProps {
  films: Film[]
  filmId: string
  savedIds: Set<string>
  muted: boolean
  onSound: () => void
  onLook: (look: string) => void
  onMove: (id: string) => void
  onClose: () => void
}

/** One clip, large, with its notes beside it. Arrow keys move, Escape closes. */
export function ClipViewer({ films, filmId, savedIds, muted, onSound, onLook, onMove, onClose }: ClipViewerProps) {
  const dialog = useRef<HTMLDivElement>(null)
  const [broken, setBroken] = useState<string[]>([])
  const i = films.findIndex((f) => f.id === filmId)
  const film = films[i]
  const prev = films[i - 1]
  const next = films[i + 1]

  // Focus moves in on open and back to the still on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialog.current?.focus()
    return () => before?.focus?.()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight' && next) onMove(next.id)
      else if (e.key === 'ArrowLeft' && prev) onMove(prev.id)
      else if (e.key === 'Tab' && dialog.current) {
        const items = dialog.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev, onMove, onClose])

  if (!film) return null
  const square = 'press w-12 h-12 flex items-center justify-center border-[1.5px] border-k-paper hover:text-k-mustard disabled:opacity-40 rounded-xl'
  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={film.title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1200px] h-[min(78vh,680px)] grid grid-cols-[minmax(0,1fr)_340px] border-[1.5px] border-k-paper bg-k-ink text-k-paper outline-none rounded-2xl overflow-hidden"
      >
        <ClipMedia key={film.id} film={film} active muted={muted} controls onFail={() => setBroken((b) => [...b, film.id])} />
        <div className="border-s-[1.5px] border-k-paper flex flex-col min-h-0">
          <div className="flex justify-between p-4">
            <div className="flex gap-2">
              <button type="button" onClick={() => prev && onMove(prev.id)} disabled={!prev} aria-label="Previous clip" className={square}>
                <ChevronLeft size={20} className="rtl:rotate-180" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => next && onMove(next.id)} disabled={!next} aria-label="Next clip" className={square}>
                <ChevronRight size={20} className="rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className={square}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-4">
            <ClipInfo film={film} onLook={onLook} />
          </div>
          <ClipActions key={film.id} film={film} saved={savedIds.has(film.id)} hasSound={!!clipSource(film) && !broken.includes(film.id)} muted={muted} onSound={onSound} className="p-4" />
        </div>
      </div>
    </div>
  )
}
