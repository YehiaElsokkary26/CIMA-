import { useEffect, useId, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { CLIP_SECONDS, LOOKS, MAX_LOOKS, MAX_SHOT_NOTE } from '@/lib/looks'
import { uploadLimitMB } from '@/lib/storage'
import { cn } from '@/lib/utils'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

interface TrailerFieldProps {
  /** The trailer to show: a saved one or a preview of the picked file. */
  src?: string | null
  clipStart: number
  onClipStart: (seconds: number) => void
  onPick: (file: File) => void
  onRemove: () => void
  disabled?: boolean
  /** When the trailer is the whole release, it isn't optional. */
  label?: string
  /** A trailer-only post's trailer stays as it was released. */
  locked?: boolean
}

/** Add, replace or remove a trailer, and choose the half minute Explore plays. */
export function TrailerField({ src, clipStart, onClipStart, onPick, onRemove, disabled, label = 'Trailer (optional)', locked = false }: TrailerFieldProps) {
  const id = useId()
  const picker = (
    <label
      htmlFor={id}
      className={cn(
        'press self-start inline-flex items-center gap-2 min-h-[44px] px-3 border-[1.5px] border-foreground k-label text-[13px] font-semibold cursor-pointer hover:bg-foreground/5 focus-within:outline focus-within:outline-2 focus-within:outline-hot rounded-full',
        disabled && 'opacity-60 pointer-events-none',
      )}
    >
      {src ? 'Replace trailer' : 'Add trailer'}
      <input
        id={id}
        type="file"
        disabled={disabled}
        accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // so picking the same file again still counts
          if (file) onPick(file)
        }}
        className="sr-only"
      />
    </label>
  )

  return (
    <div className="flex flex-col gap-2">
      <b className="text-[15px]">{label}</b>
      <p className="text-[13px] text-muted-foreground">
        Explore plays {CLIP_SECONDS} seconds of it to other filmmakers. MP4, MOV or WebM. Over {uploadLimitMB('trailers')} MB, we can shrink it.
      </p>
      {src && <ClipStartPicker key={src} src={src} start={clipStart} onStart={onClipStart} disabled={disabled} />}
      {locked ? (
        <p className="text-[13px] text-muted-foreground">The trailer stays as released, so votes and notes still match it.</p>
      ) : <div className="flex gap-2">
        {picker}
        {src && (
          <button type="button" onClick={onRemove} disabled={disabled} className="press inline-flex items-center gap-2 min-h-[44px] px-3 k-label text-[13px] font-semibold hover:text-hot disabled:opacity-60">
            <Trash2 size={15} aria-hidden="true" /> Remove
          </button>
        )}
      </div>}
    </div>
  )
}

function ClipStartPicker({ src, start, onStart, disabled }: { src: string; start: number; onStart: (s: number) => void; disabled?: boolean }) {
  const id = useId()
  const video = useRef<HTMLVideoElement>(null)
  const [duration, setDuration] = useState(0)
  const [failed, setFailed] = useState(false)
  // A trailer that fits in one clip plays whole, so there's nothing to choose.
  const latest = Math.max(0, Math.floor(duration - CLIP_SECONDS))
  const from = Math.min(start, latest)

  useEffect(() => {
    if (video.current && duration) video.current.currentTime = from
  }, [from, duration])

  return (
    <div className="border-[1.5px] border-foreground bg-card rounded-2xl overflow-hidden">
      <video
        ref={video}
        src={src}
        muted
        playsInline
        controls
        preload="metadata"
        aria-label="Trailer preview"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          if (isFinite(d)) setDuration(d)
        }}
        onError={() => setFailed(true)}
        className="w-full max-h-[260px] bg-black"
      />
      <div className="px-3 py-2.5 text-[13px] flex flex-col gap-1">
        {failed ? (
          <span>This browser can’t play the file. It may not play for everyone: an MP4 (H.264) is the safest choice.</span>
        ) : latest > 0 ? (
          <>
            <label htmlFor={id} className="flex justify-between gap-3">
              <span className="font-semibold">Clip starts at</span>
              <b>{clock(from)} to {clock(from + CLIP_SECONDS)}</b>
            </label>
            <input
              id={id}
              type="range"
              min={0}
              max={latest}
              step={1}
              value={from}
              disabled={disabled}
              onChange={(e) => onStart(Number(e.target.value))}
              aria-valuetext={`${clock(from)} to ${clock(from + CLIP_SECONDS)}`}
              className="w-full h-8 accent-k-red cursor-pointer"
            />
          </>
        ) : duration ? (
          <span>{clock(duration)} long, so Explore plays all of it.</span>
        ) : (
          <span>Explore plays it from the start.</span>
        )}
      </div>
    </div>
  )
}

/** What the film looks like and how it was shot: what other filmmakers come to Explore for. */
export function LookFields({ looks, onLooks, shotNote, onShotNote }: {
  looks: string[]
  onLooks: (looks: string[]) => void
  shotNote: string
  onShotNote: (note: string) => void
}) {
  const id = useId()
  const full = looks.length >= MAX_LOOKS
  return (
    <>
      <fieldset className="flex flex-col gap-2 min-w-0">
        <legend className="text-[15px] font-bold mb-1">Look (optional)</legend>
        <p className="text-[13px] text-muted-foreground">Pick up to {MAX_LOOKS}. People browse Explore by these.</p>
        <div className="flex flex-wrap gap-1.5">
          {LOOKS.map((l) => {
            const on = looks.includes(l)
            return (
              <button
                key={l}
                type="button"
                aria-pressed={on}
                disabled={!on && full}
                onClick={() => onLooks(on ? looks.filter((x) => x !== l) : [...looks, l])}
                className={cn(
                  'press min-h-[44px] px-2.5 border-[1.5px] border-foreground k-label text-[13px] font-semibold disabled:opacity-40 rounded-full',
                  on ? 'bg-solid text-solid-foreground' : 'hover:bg-foreground/5',
                )}
              >
                {l}
              </button>
            )
          })}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-[15px] font-bold">How we shot it (optional)</label>
        <textarea
          id={id}
          value={shotNote}
          onChange={(e) => onShotNote(e.target.value.replace(/\n/g, ' '))}
          rows={2}
          maxLength={MAX_SHOT_NOTE}
          placeholder="e.g. One desk lamp, a 35mm lens and a borrowed tripod."
          className="input-k py-3 resize-none leading-relaxed"
        />
        <span className="k-label text-[13px] text-muted-foreground self-end">{shotNote.length}/{MAX_SHOT_NOTE}</span>
      </div>
    </>
  )
}
