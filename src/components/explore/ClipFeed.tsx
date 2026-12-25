import { useEffect, useRef, useState } from 'react'
import type { Film } from '@/types'
import { clipSource } from '@/lib/klaket'
import ClipMedia from './ClipMedia'
import { ClipActions, ClipInfo } from './ClipInfo'

interface ClipFeedProps {
  films: Film[]
  savedIds: Set<string>
  /** Open on this film, when coming back or following a link. */
  startId?: string
  muted: boolean
  onSound: () => void
  onLook: (look: string) => void
  onSeen: (filmId: string) => void
  onNearEnd: () => void
}

/** Phone view: one clip fills the screen, swipe up for the next. */
export default function ClipFeed({ films, savedIds, startId, muted, onSound, onLook, onSeen, onNearEnd }: ClipFeedProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(() => Math.max(0, films.findIndex((f) => f.id === startId)))
  const startIndex = useRef(current)
  const [broken, setBroken] = useState<string[]>([])

  useEffect(() => {
    const el = scroller.current
    if (el && startIndex.current > 0) el.scrollTop = startIndex.current * el.clientHeight
  }, [])

  // Every clip is exactly one screen tall, so the position says which one is showing.
  const onScroll = () => {
    const el = scroller.current
    if (!el || !el.clientHeight) return
    const i = Math.min(films.length - 1, Math.max(0, Math.round(el.scrollTop / el.clientHeight)))
    if (i !== current) setCurrent(i)
  }

  const currentId = films[current]?.id
  useEffect(() => {
    if (currentId) onSeen(currentId)
  }, [currentId, onSeen])
  useEffect(() => {
    if (current >= films.length - 3) onNearEnd()
  }, [current, films.length, onNearEnd])

  return (
    <div
      ref={scroller}
      onScroll={onScroll}
      tabIndex={0}
      role="region"
      aria-label="Clips. Swipe up for the next one."
      className="flex-1 min-h-0 overflow-y-auto overscroll-contain snap-y snap-mandatory outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {films.map((film, i) => (
        <article key={film.id} aria-label={film.title} className="h-full snap-start snap-always flex flex-col">
          <div className="relative flex-1 min-h-0">
            <ClipMedia film={film} active={i === current} near={i === current + 1} muted={muted} controls onFail={() => setBroken((b) => [...b, film.id])} className="absolute inset-0" />
            <ClipActions film={film} saved={savedIds.has(film.id)} hasSound={!!clipSource(film) && !broken.includes(film.id)} muted={muted} onSound={onSound} className="absolute end-3 bottom-4 flex-col" />
          </div>
          <ClipInfo film={film} onLook={onLook} className="shrink-0 px-4 pt-3 pb-4" />
        </article>
      ))}
    </div>
  )
}
