import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Bookmark, Loader2, Trash2 } from 'lucide-react'
import { useBoard, useBoards, useCreateBoard, useDeleteBoard } from '@/hooks/useBoards'
import { pinShape } from '@/lib/wall'
import { plural } from '@/lib/utils'
import PinWall from '@/components/home/PinWall'
import { FilmPin } from '@/components/home/pins'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import EmptyState from '@/components/ui/EmptyState'

/** Your Saved tab: boards on top, everything saved underneath. */
export default function SavedPanel({ children }: { children: ReactNode }) {
  const [params, setParams] = useSearchParams()
  const openId = params.get('board')
  const open = (id: string | null) => setParams(id ? { tab: 'saved', board: id } : { tab: 'saved' }, { replace: !id })

  if (openId) return <OneBoard id={openId} onBack={() => open(null)} />

  return (
    <div className="flex flex-col gap-5">
      <Boards onOpen={open} />
      <div className="flex flex-col gap-2">
        <h2 className="k-label text-[13px] font-semibold">All saved</h2>
        {children}
      </div>
    </div>
  )
}

function Boards({ onOpen }: { onOpen: (id: string) => void }) {
  const { data: boards, isPending, isError, refetch } = useBoards()
  const create = useCreateBoard()
  const [name, setName] = useState('')

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || create.isPending) return
    create.mutate({ name: name.trim() }, { onSuccess: () => setName('') })
  }

  return (
    <div className="flex flex-col gap-2">
      <h2 className="k-label text-[13px] font-semibold">Boards</h2>
      {isPending ? (
        <div className="skeleton h-28" aria-hidden="true" />
      ) : isError ? (
        <p className="text-[13px] text-muted-foreground">
          Couldn’t load your boards. <button type="button" onClick={() => refetch()} className="underline underline-offset-4 min-h-[44px]">Try again</button>
        </p>
      ) : boards.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Group saved films into boards: a mood, a shoot, a lighting idea. Only you can see them.</p>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {boards.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => onOpen(b.id)} className="press group block w-full text-start">
                <span className="grid grid-cols-[2fr_1fr] grid-rows-2 gap-px h-28 border-[1.5px] border-foreground bg-foreground overflow-hidden rounded-2xl" aria-hidden="true">
                  {[0, 1, 2].map((i) => b.covers[i]
                    ? <img key={i} src={b.covers[i]} alt="" className={i === 0 ? 'row-span-2 w-full h-full object-cover min-h-0' : 'w-full h-full object-cover min-h-0'} />
                    : <span key={i} className={i === 0 ? 'row-span-2 bg-field' : 'bg-field'} />)}
                </span>
                <b className="block text-[14px] leading-tight mt-1.5 truncate group-hover:text-hot">{b.name}</b>
                <span className="block text-[13px] text-muted-foreground">{plural(b.films, 'film')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="flex gap-1.5">
        <label htmlFor="new-board" className="sr-only">New board name</label>
        <input
          id="new-board"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="New board name"
          className="flex-1 min-w-0 min-h-[48px] px-3 bg-field border-[1.5px] border-foreground text-[16px] outline-none placeholder:text-muted-foreground rounded-xl"
        />
        <button type="submit" disabled={!name.trim() || create.isPending} className="press min-h-[48px] px-4 bg-solid text-solid-foreground text-[13px] font-semibold disabled:opacity-50 rounded-xl">
          Create
        </button>
      </form>
    </div>
  )
}

function OneBoard({ id, onBack }: { id: string; onBack: () => void }) {
  const { data: board, isPending, isError } = useBoard(id)
  const remove = useDeleteBoard()
  const [confirm, setConfirm] = useState(false)

  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={onBack} className="press self-start inline-flex items-center gap-1.5 min-h-[44px] text-[13px] font-semibold">
        <ArrowLeft size={16} aria-hidden="true" /> All boards
      </button>
      {isPending ? (
        <div className="flex justify-center py-10" role="status" aria-label="Loading board">
          <Loader2 size={22} className="animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      ) : isError || !board ? (
        <EmptyState icon={AlertCircle} title="Couldn’t open this board" subtitle="It may have been deleted." />
      ) : (
        <>
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="k-display text-[24px] uppercase break-words">{board.name}</h2>
              <p className="text-[13px] text-muted-foreground">{plural(board.films.length, 'film')} · only you can see this</p>
            </div>
            <button type="button" onClick={() => setConfirm(true)} aria-label={`Delete the board ${board.name}`} className="press w-11 h-11 shrink-0 flex items-center justify-center border-[1.5px] border-foreground rounded-xl">
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
          {board.films.length === 0 ? (
            <EmptyState icon={Bookmark} title="Empty board" subtitle="Press Save on a film and pick this board." />
          ) : (
            <PinWall pins={board.films.map((film) => ({ key: film.id, height: pinShape(film.id).height + 0.3, node: <FilmPin film={film} saved /> }))} />
          )}
          {confirm && (
            <ConfirmDialog
              title="Delete this board?"
              body="The films stay in your saved list."
              confirm="Delete board"
              busy={remove.isPending}
              onCancel={() => setConfirm(false)}
              onConfirm={() => remove.mutate(board.id, { onSuccess: () => { setConfirm(false); onBack() } })}
            />
          )}
        </>
      )}
    </div>
  )
}
