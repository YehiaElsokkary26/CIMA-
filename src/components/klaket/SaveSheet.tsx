import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { Check, Loader2, Plus, X } from 'lucide-react'
import { useBoardFilm, useBoards, useCreateBoard } from '@/hooks/useBoards'
import { cn, plural } from '@/lib/utils'

/** Opens after Save: put the film on one of your boards, or make a new one. */
export default function SaveSheet({ film, onClose, onRemove }: {
  film: { id: string; title: string }
  onClose: () => void
  /** Unsaves the film, which also takes it off every board. */
  onRemove: () => void
}) {
  const id = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const [name, setName] = useState('')
  const boards = useBoards(film.id)
  const toggle = useBoardFilm(film.id)
  const create = useCreateBoard()

  useEffect(() => closeRef.current?.focus(), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || create.isPending) return
    create.mutate({ name: name.trim(), filmId: film.id }, { onSuccess: () => setName('') })
  }

  // In the body, so a card or a clip can't clip or catch it.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60"
      onClick={(e) => { e.stopPropagation(); onClose() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[85vh] overflow-y-auto border-[1.5px] border-foreground bg-background text-foreground rounded-2xl"
      >
        <div className="clap h-3" aria-hidden="true" />
        <div className="flex items-center justify-between px-4 pt-3 gap-3">
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="k-display text-[24px]">SAVED</h2>
            <p className="text-[13px] text-muted-foreground truncate">{film.title}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 shrink-0 flex items-center justify-center border-[1.5px] border-foreground press rounded-xl">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3">
          <p className="text-[13px] font-semibold">Add it to a board</p>
          {boards.isPending ? (
            <div className="flex justify-center py-4" role="status" aria-label="Loading your boards">
              <Loader2 size={20} className="animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
          ) : boards.isError ? (
            <p className="text-[13px] text-muted-foreground">
              Couldn’t load your boards. <button type="button" onClick={() => boards.refetch()} className="underline underline-offset-4 min-h-[44px]">Try again</button>
            </p>
          ) : boards.data.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">No boards yet. Name your first one below.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {boards.data.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    aria-pressed={b.has}
                    disabled={toggle.isPending}
                    onClick={() => toggle.mutate({ boardId: b.id, on: !b.has })}
                    className={cn('press w-full flex items-center gap-3 p-1.5 border-[1.5px] border-foreground text-start rounded-2xl overflow-hidden', b.has ? 'bg-k-mustard text-k-ink' : 'hover:bg-foreground/5')}
                  >
                    {b.covers[0]
                      ? <img src={b.covers[0]} alt="" className="w-11 h-11 object-cover shrink-0" />
                      : <span className="w-11 h-11 shrink-0 clap" aria-hidden="true" />}
                    <span className="flex-1 min-w-0">
                      <b className="block text-[14px] truncate">{b.name}</b>
                      <span className="block text-[13px] opacity-80">{plural(b.films, 'film')}</span>
                    </span>
                    {b.has ? <Check size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={submit} className="flex gap-1.5">
            <label htmlFor={`${id}-name`} className="sr-only">New board name</label>
            <input
              id={`${id}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder="New board, e.g. Night shots"
              className="flex-1 min-w-0 min-h-[48px] px-3 bg-field border-[1.5px] border-foreground text-[16px] outline-none placeholder:text-muted-foreground rounded-xl"
            />
            <button type="submit" disabled={!name.trim() || create.isPending} className="press min-h-[48px] px-4 bg-solid text-solid-foreground text-[13px] font-semibold disabled:opacity-50 rounded-xl">
              Create
            </button>
          </form>

          <div className="flex items-center justify-between gap-3">
            <Link to="/profile/me?tab=saved" onClick={onClose} className="min-h-[44px] inline-flex items-center text-[13px] font-semibold underline underline-offset-4">
              See your saved films
            </Link>
            <button type="button" onClick={onRemove} className="min-h-[44px] text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground">
              Remove from saved
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
