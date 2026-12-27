import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCreateEvent, useDeleteEvent, useEvents } from '@/hooks/useEvents'
import { useFilms } from '@/hooks/useFilms'
import { DEFAULT_AWARDS, type FestivalEvent } from '@/lib/events'
import { plural } from '@/lib/utils'
import { toast } from '@/store/toastStore'
import { SectionHeader } from '@/components/klaket/primitives'
import Button from '@/components/ui/Button'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Input from '@/components/ui/Input'

/** The value a datetime-local field expects, in this computer's time. */
const localValue = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

export default function EventsAdmin() {
  const events = useEvents()
  const films = useFilms({ limit: 100 })
  const create = useCreateEvent()
  const remove = useDeleteEvent()
  const [deleting, setDeleting] = useState<FestivalEvent | null>(null)
  const [name, setName] = useState('')
  const [tagline, setTagline] = useState('')
  const [starts, setStarts] = useState(() => localValue(new Date()))
  const [ends, setEnds] = useState(() => localValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)))
  const [awards, setAwards] = useState(DEFAULT_AWARDS.join('\n'))
  const [picked, setPicked] = useState<string[]>([])

  const awardList = [...new Set(awards.split('\n').map((a) => a.trim()).filter(Boolean))]
  const missing =
    name.trim().length < 2 ? 'Give the event a name.'
      : !(new Date(ends) > new Date(starts)) ? 'Voting has to end after it starts.'
        : !awardList.length || awardList.length > 10 || awardList.some((a) => a.length < 2) ? 'List 1 to 10 awards, one a line.'
          : picked.length < 2 ? 'Pick at least 2 films.'
            : ''

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (missing || create.isPending) return
    create.mutate(
      { name: name.trim(), tagline: tagline.trim() || undefined, startsAt: new Date(starts).toISOString(), endsAt: new Date(ends).toISOString(), categories: awardList, filmIds: picked },
      {
        onSuccess: () => {
          toast.success(`${name.trim()} is set up.`)
          setName('')
          setTagline('')
          setPicked([])
        },
      },
    )
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Festival events">
      <SectionHeader title="EVENTS" meta={events.data ? plural(events.data.length, 'event') : undefined} />
      {!!events.data?.length && (
        <ul className="border-[1.5px] border-foreground rounded-2xl overflow-hidden">
          {events.data.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 p-3 border-b border-rule last:border-b-0">
              <Link to={`/events?event=${e.id}`} className="min-w-0 flex flex-col min-h-[44px] justify-center">
                <b className="text-[14px] truncate">{e.name}</b>
                <span className="text-[13px] text-muted-foreground">{e.status} · {plural(e.filmCount, 'film')}</span>
              </Link>
              <button type="button" onClick={() => setDeleting(e)} className="press shrink-0 min-h-[44px] px-3 border-[1.5px] border-foreground k-label text-[13px] font-semibold hover:bg-foreground/5 rounded-full">
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={submit} className="flex flex-col gap-3 border-[1.5px] border-foreground bg-card p-3 rounded-2xl overflow-hidden">
        <h3 className="font-black text-[16px]">New event</h3>
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Klaket Winter Festival" />
        <Input label="One line about it" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={200} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Voting opens" type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} />
          <Input label="Voting closes" type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="k-label text-[13px] font-semibold">Awards, one a line</span>
          <textarea className="input-k min-h-[130px]" value={awards} onChange={(e) => setAwards(e.target.value)} />
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="k-label text-[13px] font-semibold mb-1">Films in the event · {picked.length} picked</legend>
          <div className="max-h-[280px] overflow-y-auto border-[1.5px] border-foreground bg-field rounded-2xl">
            {(films.data ?? []).map((f) => (
              <label key={f.id} className="flex items-center gap-3 min-h-[44px] px-3 border-b border-rule last:border-b-0">
                <input
                  type="checkbox"
                  className="w-5 h-5 shrink-0"
                  checked={picked.includes(f.id)}
                  onChange={(e) => setPicked((p) => (e.target.checked ? [...p, f.id] : p.filter((id) => id !== f.id)))}
                />
                <span className="min-w-0 truncate text-[14px]"><b>{f.title}</b> · {f.uploader?.name ?? 'Unknown'}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {missing && <p className="text-[13px] text-muted-foreground">{missing}</p>}
        <Button type="submit" variant="solid" disabled={!!missing || create.isPending}>
          {create.isPending ? 'Creating…' : 'Create event'}
        </Button>
      </form>

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          body="The event, its awards and every vote in it are removed for good. The films stay."
          confirm="DELETE"
          busy={remove.isPending}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
        />
      )}
    </section>
  )
}
