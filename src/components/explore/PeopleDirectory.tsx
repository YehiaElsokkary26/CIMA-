import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, Users } from 'lucide-react'
import { useFilmmakers } from '@/hooks/useFilms'
import { crewStatusFor, useAcceptCimaRequest, useCima, useSendCimaRequest } from '@/hooks/useCima'
import { plural } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { useAccountGate } from '@/hooks/useAccountGate'
import { toast } from '@/store/toastStore'
import type { User } from '@/types'
import Avatar from '@/components/ui/Avatar'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { CallSheetSkeleton } from '@/components/ui/Skeleton'
import { Chips, SearchBox } from './Filters'

/** Filmmakers to meet, with a call sheet button on each. */
export default function PeopleDirectory() {
  const me = useAuthStore((s) => s.user)
  const signedIn = useAccountGate()
  const [query, setQuery] = useState('')
  const [scene, setScene] = useState('All')
  const people = useFilmmakers()
  const sendRequest = useSendCimaRequest()
  const acceptRequest = useAcceptCimaRequest()
  const { data: crewData } = useCima()
  const busy = sendRequest.isPending || acceptRequest.isPending

  const allPeople = useMemo(() => (people.data ?? []).filter((p) => p.id !== me?.id), [people.data, me?.id])
  const scenes = useMemo(
    () => ['All', ...Array.from(new Set(allPeople.map((p) => p.topGenre ?? '').filter(Boolean))).slice(0, 10)],
    [allPeople],
  )

  const q = query.trim().toLowerCase()
  const peopleResults = allPeople.filter((p) => {
    const hay = [p.name, p.city, p.school, p.bio, p.topGenre, ...(p.crewRoles ?? [])].join(' ').toLowerCase()
    return (!q || hay.includes(q)) && (scene === 'All' || p.topGenre === scene)
  })
  const openToCrew = peopleResults.filter((p) => p.lookingForCollaborators || p.openToCollab)

  const ask = (p: User) => {
    if (!signedIn() || busy) return
    const { status, requestId } = crewStatusFor(crewData, p.id, me?.id)
    if (status === 'received' && requestId) {
      acceptRequest.mutate(requestId, {
        onSuccess: () => toast.success(`Signed on. ${p.name} is in your crew.`),
        onError: () => toast.error('Couldn’t accept the call sheet. Try again.'),
      })
      return
    }
    if (status !== 'none') return
    sendRequest.mutate(p.id, {
      onSuccess: () => toast.success(`Call sheet sent to ${p.name}.`),
      onError: () => toast.error('Couldn’t send the call sheet. Try again.'),
    })
  }

  const crewLabel = (p: User) => {
    const { status } = crewStatusFor(crewData, p.id, me?.id)
    if (status === 'crew') return '✓ IN YOUR CREW'
    if (status === 'sent') return 'CALL SHEET SENT ✓'
    if (status === 'received') return 'ACCEPT THEIR CALL SHEET'
    return 'SEND A CALL SHEET'
  }
  const canAsk = (p: User) => {
    const { status } = crewStatusFor(crewData, p.id, me?.id)
    return !!crewData && !busy && (status === 'none' || status === 'received')
  }

  return (
    <div className="w-full max-w-6xl mx-auto px-4 pb-4 flex flex-col gap-4">
      <SearchBox id="people-q" label="Search people, crew roles, schools, cities" placeholder="Try “editor” or “Tunis”" value={query} onChange={setQuery} />
      {scenes.length > 1 && <Chips label="Filter by scene (genre)" options={scenes} value={scene} onChange={setScene} />}
      <p className="k-label text-[13px] text-muted-foreground min-h-[18px]" aria-live="polite">
        {people.data && plural(peopleResults.length, 'person', 'people')}
      </p>

      {people.isError ? (
        <EmptyState
          icon={AlertCircle}
          title="Couldn’t load filmmakers"
          subtitle="Something went wrong reaching the server."
          action={<Button variant="solid" size="sm" onClick={() => people.refetch()}>Retry</Button>}
        />
      ) : people.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <CallSheetSkeleton key={i} />)}</div>
      ) : peopleResults.length === 0 ? (
        <EmptyState icon={Users} title="No matches" subtitle="Try a different word or scene." />
      ) : (
        <div className="flex flex-col gap-6">
          {openToCrew.length > 0 && !q && scene === 'All' && (
            <section aria-label="Open to crew" className="flex flex-col gap-2">
              <span className="k-label text-[13px] font-semibold">Open to crew right now · {openToCrew.length}</span>
              <div className="scroll-x flex gap-2 -mx-4 px-4 pb-1">
                {openToCrew.map((p) => (
                  <Link
                    key={p.id}
                    to={`/profile/${p.id}`}
                    className="press shrink-0 w-40 border-[1.5px] border-foreground bg-k-teal text-k-paper p-2.5 flex flex-col gap-1.5 rounded-2xl overflow-hidden"
                  >
                    <Avatar name={p.name} src={p.avatarUrl} size="md" className="border-k-paper" />
                    <b className="text-[13.5px] leading-tight truncate">{p.name}</b>
                    <span className="k-label text-[13px] truncate">{p.crewRoles?.join(' · ') || p.topGenre || 'Filmmaker'}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <ul className="grid gap-3 sm:grid-cols-2">
            {peopleResults.map((p) => (
              <li key={p.id} className="border-[1.5px] border-foreground bg-card flex flex-col rounded-2xl overflow-hidden">
                <div className="flex items-start gap-3 p-3">
                  <Link to={`/profile/${p.id}`} aria-label={`${p.name}’s profile`}>
                    <Avatar name={p.name} src={p.avatarUrl} size="lg" />
                  </Link>
                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link to={`/profile/${p.id}`} className="font-bold text-[16px] hover:text-hot relative after:absolute after:content-[''] after:inset-x-0 after:-inset-y-3.5">{p.name}</Link>
                      {(p.lookingForCollaborators || p.openToCollab) && <Badge variant="crew">Open to crew</Badge>}
                    </div>
                    {p.bio && <p className="text-[13.5px] text-muted-foreground line-clamp-2">{p.bio}</p>}
                  </div>
                </div>
                <div className="grid grid-cols-3 border-t-[1.5px] border-foreground">
                  <div className="slate-cell border-e-[1.5px] border-foreground">Role<b>{p.crewRoles?.[0] ?? '—'}</b></div>
                  <div className="slate-cell border-e-[1.5px] border-foreground">City<b>{p.city ?? '—'}</b></div>
                  <div className="slate-cell">Films<b>{p.filmsCount ?? 0}</b></div>
                </div>
                <button
                  type="button"
                  onClick={() => ask(p)}
                  disabled={!canAsk(p)}
                  className="press min-h-[46px] border-t-[1.5px] border-foreground font-extrabold text-[13px] bg-k-red text-k-paper disabled:bg-k-teal hover:brightness-110 rounded-xl"
                >
                  {crewLabel(p)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
