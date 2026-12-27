import { useEffect, useId, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { GENRES, cn } from '@/lib/utils'
import { useUpdateFilm } from '@/hooks/useFilms'
import { useShrinkVideo } from '@/hooks/useShrinkVideo'
import { LookFields, TrailerField } from '@/components/explore/ClipFields'
import { toast } from '@/store/toastStore'
import type { Film } from '@/types'
import { FormError } from './AuthFrame'
import Input from '@/components/ui/Input'

const THIS_YEAR = new Date().getFullYear()

/**
 * Edit a film's details and trailer. What was released stays; a trailer-only
 * post can get its full film, once.
 */
export default function EditFilmDialog({ film, onClose }: { film: Film; onClose: () => void }) {
  const update = useUpdateFilm(film.id)
  const id = useId()
  const firstRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState(film.title)
  const [logline, setLogline] = useState(film.logline ?? '')
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [rights, setRights] = useState(false)
  const [description, setDescription] = useState(film.description ?? '')
  const [genres, setGenres] = useState<string[]>(film.genre ?? [])
  const [runtime, setRuntime] = useState(film.runtime ? String(film.runtime) : '')
  const [year, setYear] = useState(film.year ? String(film.year) : '')
  const [credit, setCredit] = useState(film.uploaderRole ?? '')
  const [looks, setLooks] = useState<string[]>(film.looks ?? [])
  const [shotNote, setShotNote] = useState(film.shotNote ?? '')
  // The trailer shown: the saved one, a new file's preview, or none.
  const [trailerFile, setTrailerFile] = useState<File | null>(null)
  const [trailerSrc, setTrailerSrc] = useState<string | null>(film.trailerUrl ?? null)
  const [clipStart, setClipStart] = useState(film.clipStart ?? 0)
  const [sent, setSent] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => () => {
    if (trailerSrc?.startsWith('blob:')) URL.revokeObjectURL(trailerSrc)
  }, [trailerSrc])
  // A video over the limit is offered a shrink before it is taken.
  const shrink = useShrinkVideo()
  const pickTrailer = (picked: File) =>
    shrink.offer(picked, 'trailers', (file) => {
      setTrailerFile(file)
      setTrailerSrc(URL.createObjectURL(file))
      setClipStart(0)
    })
  const pickFilm = (file: File) => shrink.offer(file, 'films', setVideoFile)
  const removeTrailer = () => {
    setTrailerFile(null)
    setTrailerSrc(null)
    setClipStart(0)
  }

  useEffect(() => {
    firstRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !update.isPending && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, update.isPending])

  const toggleGenre = (g: string) => setGenres((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const runtimeNum = runtime.trim() ? parseInt(runtime, 10) : null
    const yearNum = year.trim() ? parseInt(year, 10) : null
    if (!title.trim()) return setError('Give the film a title.')
    if (film.logline && !logline.trim()) return setError('Keep a logline: one line that says what the film is about.')
    if (videoFile && !rights) return setError('Confirm you have the rights to everything in the film.')
    if (!genres.length) return setError('Pick at least one genre.')
    if (runtimeNum !== null && (!(runtimeNum > 0) || runtimeNum > 600)) return setError('Length should be between 1 and 600 minutes.')
    if (yearNum !== null && (!(yearNum >= 1888) || yearNum > THIS_YEAR + 1)) return setError(`Year should be between 1888 and ${THIS_YEAR + 1}.`)
    try {
      await update.mutateAsync({
        title: title.trim(),
        ...(logline.trim() ? { logline: logline.trim() } : {}),
        ...(videoFile ? { videoFile, rights, onProgress: setSent } : {}),
        description: description.trim(),
        genre: genres,
        runtime: runtimeNum,
        year: yearNum,
        uploaderRole: credit.trim(),
        looks,
        shotNote: shotNote.trim(),
        ...(trailerFile
          ? { trailerFile, clipStart, onProgress: setSent }
          : trailerSrc
            ? { clipStart }
            : film.trailerUrl
              ? { trailerUrl: null }
              : {}),
      })
      toast.success('Film details saved.')
      onClose()
    } catch {
      // The hook shows the error toast; keep the form open.
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60" onClick={() => !update.isPending && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onClick={(e) => e.stopPropagation()}
        onSubmit={save}
        noValidate
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto border-[1.5px] border-foreground bg-background rounded-2xl"
      >
        <div className="clap h-3" aria-hidden="true" />
        <div className="flex items-center justify-between px-4 pt-3">
          <h2 id={`${id}-title`} className="k-display text-[24px]">EDIT DETAILS</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 flex items-center justify-center border-[1.5px] border-foreground press rounded-xl">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="p-4 flex flex-col gap-3.5">
          {error && <FormError message={error} />}
          <Input ref={firstRef} label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
          <label className="flex flex-col gap-1.5">
            <span className="k-label text-[13px] font-semibold">Logline</span>
            <textarea dir="auto" value={logline} onChange={(e) => setLogline(e.target.value)} rows={2} maxLength={200} placeholder="One line. Don’t give away the ending." className="input-k py-3 resize-none leading-relaxed" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="k-label text-[13px] font-semibold">Synopsis</span>
            <textarea dir="auto" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={2000} className="input-k py-3 resize-none leading-relaxed" />
          </label>
          <fieldset className="flex flex-col gap-2">
            <legend className="k-label text-[13px] font-semibold mb-1">Genre</legend>
            <div className="flex flex-wrap gap-1.5">
              {GENRES.map((g) => {
                const on = genres.includes(g)
                return (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleGenre(g)}
                    className={cn('press min-h-[44px] px-2.5 border-[1.5px] border-foreground k-label text-[13px] font-semibold rounded-full', on ? 'bg-solid text-solid-foreground' : 'hover:bg-foreground/5')}
                  >
                    {g}
                  </button>
                )
              })}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Length (min)" inputMode="numeric" value={runtime} onChange={(e) => setRuntime(e.target.value.replace(/\D/g, ''))} placeholder="—" />
            <Input label="Year" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="—" />
          </div>
          <Input label="Your credit" value={credit} onChange={(e) => setCredit(e.target.value)} maxLength={100} placeholder="e.g. Directed by" />
          <div className="border-t border-rule pt-4 flex flex-col gap-5">
            {film.trailerOnly && (
              <div className="flex flex-col gap-2">
                <b className="text-[15px]">Add the full film</b>
                <p className="text-[13px] text-muted-foreground">
                  Once, when you’re ready. Saves and notes stay, and it doesn’t enter a second vote.
                </p>
                <label className="press self-start inline-flex items-center gap-2 min-h-[44px] px-3 border-[1.5px] border-foreground k-label text-[13px] font-semibold cursor-pointer hover:bg-foreground/5 focus-within:outline focus-within:outline-2 focus-within:outline-hot rounded-full">
                  {videoFile ? 'Change film file' : 'Choose the film file'}
                  <input
                    type="file"
                    disabled={update.isPending}
                    accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) pickFilm(file)
                    }}
                    className="sr-only"
                  />
                </label>
                {videoFile && (
                  <>
                    <span className="text-[13px] break-all">{videoFile.name}</span>
                    <label className="flex items-start gap-3 text-[14px] min-h-[44px] cursor-pointer">
                      <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} disabled={update.isPending} className="mt-0.5 w-5 h-5 shrink-0 accent-[#C42320]" />
                      <span>I have the rights to everything in this film: the footage, the music and the people in it.</span>
                    </label>
                  </>
                )}
              </div>
            )}
            <TrailerField
              src={trailerSrc}
              clipStart={clipStart}
              onClipStart={setClipStart}
              onPick={pickTrailer}
              onRemove={removeTrailer}
              disabled={update.isPending}
              label={film.trailerOnly ? 'Trailer' : undefined}
              locked={film.trailerOnly}
            />
            <LookFields looks={looks} onLooks={setLooks} shotNote={shotNote} onShotNote={setShotNote} />
          </div>
          <p className="text-[13px] text-muted-foreground">To change what’s already uploaded or its poster, delete the film and upload it again.</p>
        </div>
        <div className="grid grid-cols-2 border-t-[1.5px] border-foreground">
          <button type="button" onClick={onClose} disabled={update.isPending} className="min-h-[50px] font-extrabold text-[13px] border-e-[1.5px] border-foreground hover:bg-foreground/5">
            CANCEL
          </button>
          <button type="submit" disabled={update.isPending} className="min-h-[50px] font-extrabold text-[13px] bg-solid text-solid-foreground disabled:opacity-60 flex items-center justify-center gap-2 rounded-xl">
            {update.isPending && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            {update.isPending && (videoFile || trailerFile) ? `SENDING · ${Math.round(sent * 100)}%` : 'SAVE'}
          </button>
        </div>
      </form>
      {shrink.dialog}
    </div>
  )
}
