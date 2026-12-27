import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { clipSource, clipStartFor } from '@/lib/klaket'
import { CLIP_SECONDS } from '@/lib/looks'
import { useAutoplay } from '@/hooks/useMediaQuery'
import type { Film } from '@/types'
import { FilmStill } from '@/components/klaket/FilmCards'

interface ClipMediaProps {
  film: Film
  /** On screen now: play it. */
  active: boolean
  /** Next in line: fetch just enough to start quickly. */
  near?: boolean
  muted?: boolean
  /** 'frame' shows the whole picture; 'fill' crops it to the box. */
  fit?: 'frame' | 'fill'
  /** Show the tap-to-pause layer and the progress line. */
  controls?: boolean
  /** Nothing to play here, so there is no sound to offer. */
  onFail?: () => void
  className?: string
}

/**
 * A short clip on a loop: the trailer from the moment its maker chose, or a
 * piece of the film when there is no trailer. With neither, the poster drifts.
 */
export default function ClipMedia({ film, active, near = false, muted = true, fit = 'frame', controls = false, onFail, className }: ClipMediaProps) {
  const autoplay = useAutoplay()
  const video = useRef<HTMLVideoElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const startAt = useRef(0)
  const [failed, setFailed] = useState<string[]>([])
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [upright, setUpright] = useState(false)

  const source = clipSource(film, failed)
  const src = source?.src
  const mounted = !!src && (active || near)

  const play = () => {
    const v = video.current
    if (!v) return
    v.play().catch((err: DOMException) => {
      // Browsers block sound until the first tap: carry on silently.
      if (err?.name === 'NotAllowedError' && !v.muted) {
        v.muted = true
        v.play().catch(() => {})
      }
    })
  }

  // React doesn't keep the muted attribute in step, so set it here.
  useEffect(() => {
    if (video.current) video.current.muted = muted
  }, [muted, mounted])

  useEffect(() => {
    const v = video.current
    if (!v) return
    if (active && autoplay) play()
    if (!active) {
      v.pause()
      if (v.readyState >= 1) v.currentTime = startAt.current
    }
  }, [active, autoplay, mounted, src])

  // Don't keep talking from a background tab.
  useEffect(() => {
    if (!active || !mounted) return
    let resume = false
    const onChange = () => {
      const v = video.current
      if (!v) return
      if (document.hidden) {
        resume = !v.paused
        v.pause()
      } else if (resume) play()
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [active, mounted])

  useEffect(() => {
    if (!mounted) {
      setReady(false)
      setPlaying(false)
    }
  }, [mounted])

  const onMeta = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget
    setUpright(v.videoHeight > v.videoWidth)
    startAt.current = clipStartFor(source?.from ?? 'trailer', film.clipStart, v.duration)
    if (startAt.current) v.currentTime = startAt.current
  }

  const onTime = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget
    const length = Math.min(CLIP_SECONDS, isFinite(v.duration) ? v.duration - startAt.current : CLIP_SECONDS) || CLIP_SECONDS
    const at = v.currentTime - startAt.current
    if (at >= CLIP_SECONDS) v.currentTime = startAt.current
    if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, Math.max(0, at / length))})`
  }

  const frame = fit === 'frame'
  return (
    <div className={cn('relative overflow-hidden bg-k-ink', className)}>
      <FilmStill
        film={film}
        eager={active || near}
        className={cn(
          'absolute inset-0',
          !src && active && 'poster-drift',
          // Behind a wide clip, the poster becomes a soft backdrop.
          src && frame && ready && 'scale-110 blur-lg brightness-50',
        )}
      />
      {source?.from !== 'trailer' && (
        <span className="absolute start-2 top-2 px-2 py-0.5 bg-k-ink text-k-paper text-[13px] font-semibold rounded-md">
          {source ? 'From the film' : 'No clip yet'}
        </span>
      )}
      {mounted && (
        <video
          ref={video}
          src={src}
          muted
          playsInline
          preload={active && autoplay ? 'auto' : 'metadata'}
          tabIndex={-1}
          aria-hidden="true"
          onLoadedMetadata={onMeta}
          onLoadedData={() => setReady(true)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={onTime}
          onEnded={(e) => {
            e.currentTarget.currentTime = startAt.current
            if (active) play()
          }}
          onError={() => {
            if (!src) return
            const next = [...failed, src]
            setFailed(next)
            if (!clipSource(film, next)) onFail?.()
          }}
          className={cn(
            'absolute inset-0 w-full h-full transition-opacity duration-200',
            frame && !upright ? 'object-contain' : 'object-cover',
            ready && (active || playing) ? 'opacity-100' : 'opacity-0',
          )}
        />
      )}
      {controls && src && (
        <>
          <button
            type="button"
            onClick={() => (video.current?.paused ? play() : video.current?.pause())}
            aria-label={playing ? `Pause the ${film.title} clip` : `Play the ${film.title} clip`}
            className="absolute inset-0 flex items-center justify-center focus-visible:outline-offset-[-4px]"
          >
            {active && !playing && (
              <span className="w-16 h-16 flex items-center justify-center bg-k-ink text-k-paper border-[1.5px] border-k-paper rounded-xl">
                <Play size={28} aria-hidden="true" />
              </span>
            )}
          </button>
          <div className="absolute inset-x-0 bottom-0 h-1 bg-k-smoke pointer-events-none" aria-hidden="true">
            <div ref={bar} className="h-full bg-k-mustard origin-left rtl:origin-right" style={{ transform: 'scaleX(0)' }} />
          </div>
        </>
      )}
    </div>
  )
}
