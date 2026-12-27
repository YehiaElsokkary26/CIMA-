import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, X } from 'lucide-react'
import { reportErrorMessage, useReport } from '@/hooks/useModeration'
import { REPORT_REASONS, type ReportReason, type ReportTarget } from '@/lib/reportReasons'
import { cn } from '@/lib/utils'
import { toast } from '@/store/toastStore'
import { FormError } from './AuthFrame'

const WHAT: Record<ReportTarget, string> = { film: 'FILM', note: 'NOTE', user: 'PERSON' }

/** Report a film, a note or a person to the admins. */
export default function ReportDialog({ target, targetId, name, onClose }: {
  target: ReportTarget
  targetId: string
  /** What is being reported, in words: a title or a name. */
  name: string
  onClose: () => void
}) {
  const report = useReport()
  const id = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')

  useEffect(() => closeRef.current?.focus(), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !report.isPending && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, report.isPending])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!reason) return
    report.mutate(
      { targetType: target, targetId, reason, details: details.trim() || undefined },
      {
        onSuccess: () => {
          toast.success('Report sent. Thanks for looking out.')
          onClose()
        },
      },
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60" onClick={() => !report.isPending && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto border-[1.5px] border-foreground bg-background rounded-2xl"
      >
        <div className="clap h-3" aria-hidden="true" />
        <div className="flex items-center justify-between px-4 pt-3 gap-3">
          <h2 id={`${id}-title`} className="k-display text-[24px]">REPORT THIS {WHAT[target]}</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 shrink-0 flex items-center justify-center border-[1.5px] border-foreground press rounded-xl">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="p-4 flex flex-col gap-3.5">
          <p className="text-[14px] text-muted-foreground line-clamp-2">“{name}”</p>
          {report.isError && <FormError message={reportErrorMessage(report.error)} />}
          <fieldset className="flex flex-col">
            <legend className="k-label text-[13px] font-semibold mb-2">What’s wrong?</legend>
            {REPORT_REASONS.map((r, i) => (
              <label
                key={r.id}
                className={cn(
                  'flex items-center gap-3 min-h-[44px] px-3 border-[1.5px] border-foreground cursor-pointer text-[14px] font-semibold rounded-xl',
                  i > 0 && 'border-t-0',
                  reason === r.id ? 'bg-solid text-solid-foreground' : 'hover:bg-foreground/5',
                )}
              >
                <input type="radio" name={`${id}-reason`} checked={reason === r.id} onChange={() => setReason(r.id)} className="w-4 h-4 accent-[#C42320]" />
                {r.label}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1.5">
            <span className="k-label text-[13px] font-semibold">Anything we should know? (optional)</span>
            <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3} maxLength={1000} className="input-k py-3 resize-none leading-relaxed" />
          </label>
          <p className="text-[13px] text-muted-foreground">
            Only Klaket’s admins see this. See the{' '}
            <Link to="/rules" className="font-semibold text-foreground underline underline-offset-2">community rules</Link>.
          </p>
        </div>
        <div className="grid grid-cols-2 border-t-[1.5px] border-foreground">
          <button type="button" onClick={onClose} disabled={report.isPending} className="min-h-[50px] font-extrabold text-[13px] border-e-[1.5px] border-foreground hover:bg-foreground/5">
            CANCEL
          </button>
          <button type="submit" disabled={!reason || report.isPending} className="min-h-[50px] font-extrabold text-[13px] bg-k-red text-k-paper disabled:opacity-50 flex items-center justify-center gap-2 rounded-xl">
            {report.isPending && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            SEND REPORT
          </button>
        </div>
      </form>
    </div>
  )
}
