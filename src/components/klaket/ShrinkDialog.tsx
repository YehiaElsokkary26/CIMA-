import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fileSize } from '@/lib/storage'
import { planCompression, ShrinkError, type CompressPlan } from '@/lib/compressPlan'
import { toast } from '@/store/toastStore'

type Stage =
  | { name: 'reading' }
  | { name: 'ask'; plan: CompressPlan }
  | { name: 'working'; done: number }
  | { name: 'failed'; why: string }

// Our own messages are shown as written; a library's technical ones are not.
const reason = (e: unknown) => (e instanceof ShrinkError ? e.message : 'Couldn’t shrink that video. Export a smaller version and try again.')

/** Says a video is over the limit, then shrinks it if the person agrees. */
export default function ShrinkDialog({ file, limitMB, onDone, onCancel }: {
  file: File
  limitMB: number
  onDone: (smaller: File) => void
  onCancel: () => void
}) {
  const id = useId()
  const [stage, setStage] = useState<Stage>({ name: 'reading' })
  const abort = useRef<AbortController | null>(null)
  const firstButton = useRef<HTMLButtonElement>(null)
  const limit = limitMB * 1024 * 1024

  useEffect(() => {
    let gone = false
    void (async () => {
      try {
        const { canShrinkHere, readVideo } = await import('@/lib/compress')
        if (!canShrinkHere()) {
          if (!gone) setStage({ name: 'failed', why: `This browser can’t shrink videos. Use Chrome or Edge, or export it under ${limitMB} MB.` })
          return
        }
        const plan = planCompression(await readVideo(file), limit)
        if (gone) return
        setStage(plan
          ? { name: 'ask', plan }
          : { name: 'failed', why: `This video is too long to fit in ${limitMB} MB and still be worth watching. Export a shorter version.` })
      } catch (e) {
        if (!gone) setStage({ name: 'failed', why: reason(e) })
      }
    })()
    return () => {
      gone = true
      abort.current?.abort()
    }
  }, [file, limit, limitMB])

  useEffect(() => firstButton.current?.focus(), [stage.name])
  // Captured first, so Escape closes this and not the form underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onCancel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  const start = async (plan: CompressPlan) => {
    abort.current = new AbortController()
    const { signal } = abort.current
    setStage({ name: 'working', done: 0 })
    try {
      const { shrinkVideo } = await import('@/lib/compress')
      const smaller = await shrinkVideo(file, plan, limit, (done) => setStage({ name: 'working', done }), signal)
      if (signal.aborted) return
      toast.success(`Shrunk from ${fileSize(file.size)} to ${fileSize(smaller.size)}.`)
      onDone(smaller)
    } catch (e) {
      if (!signal.aborted) setStage({ name: 'failed', why: reason(e) })
    }
  }

  const percent = stage.name === 'working' ? Math.round(stage.done * 100) : 0
  const quiet = 'press min-h-[50px] px-4 border-[1.5px] border-foreground text-[14px] font-semibold hover:bg-foreground/5 rounded-xl'

  // In the body; clicks stop here so they don't reach a dialog underneath.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/60" onClick={(e) => e.stopPropagation()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} className="w-full sm:max-w-md border-[1.5px] border-foreground bg-background text-foreground rounded-2xl">
        <div className="clap h-3" aria-hidden="true" />
        <div className="p-4 flex flex-col gap-3">
          <h2 id={`${id}-title`} className="k-display text-[24px]">{stage.name === 'working' ? 'SHRINKING' : 'TOO BIG'}</h2>
          <div id={`${id}-text`} className="flex flex-col gap-2 text-[14px] leading-relaxed">
            <p><b>{fileSize(file.size)}</b> video, and the limit is <b>{limitMB} MB</b>.</p>
            {stage.name === 'reading' && <p role="status">Checking the video…</p>}
            {stage.name === 'ask' && (
              <>
                <p>Klaket can shrink it by lowering the quality, to about {Math.min(stage.plan.width, stage.plan.height)}p. Your original file stays as it is.</p>
                <p className="text-muted-foreground">A long film can take a few minutes. Keep this page open while it works.</p>
              </>
            )}
            {stage.name === 'working' && <p>Lowering the quality. Keep this page open.</p>}
            {stage.name === 'failed' && <p role="alert">{stage.why}</p>}
          </div>
          {stage.name === 'working' && (
            <div className="flex flex-col gap-1">
              <div className="h-2.5 border-[1.5px] border-foreground bg-field rounded-xl" role="progressbar" aria-label="Shrinking progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                <div className="h-full bg-k-red transition-all" style={{ width: `${percent}%` }} />
              </div>
              <span className="text-[13px] text-muted-foreground">{percent}%</span>
            </div>
          )}
          <div className="flex justify-end gap-2 flex-wrap">
            <button ref={firstButton} type="button" onClick={onCancel} className={quiet}>
              {stage.name === 'working' ? 'Cancel' : 'Choose another file'}
            </button>
            {stage.name === 'ask' && (
              <button type="button" onClick={() => void start(stage.plan)} className="press min-h-[50px] px-4 bg-k-red text-k-paper text-[14px] font-extrabold rounded-xl">
                Shrink it
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
