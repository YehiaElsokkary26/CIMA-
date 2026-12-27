import { useState } from 'react'
import SaveSheet from '@/components/klaket/SaveSheet'
import { useAccountGate } from '@/hooks/useAccountGate'
import { useToggleSave } from '@/hooks/useFilms'
import { toast } from '@/store/toastStore'

/**
 * Everything behind a Save button: the first press saves, and every press
 * opens the sheet with your boards. Render `sheet` next to the button.
 */
export function useSaveButton(film: { id: string; title: string }, saved: boolean) {
  const toggle = useToggleSave(film.id)
  // Show the tap straight away; the saved list catches up.
  const [wanted, setWanted] = useState<{ id: string; on: boolean } | null>(null)
  const [openFor, setOpenFor] = useState<string | null>(null)
  const signedIn = useAccountGate()
  const on = wanted?.id === film.id ? wanted.on : saved

  const set = (next: boolean) => {
    setWanted({ id: film.id, on: next })
    toggle.mutate(next, {
      onSuccess: () => { if (!next) toast.success('Removed from saved.') },
      onError: () => setWanted({ id: film.id, on: !next }),
    })
  }

  const press = () => {
    if (!signedIn()) return
    if (!on) set(true)
    setOpenFor(film.id)
  }

  const sheet = openFor === film.id ? (
    <SaveSheet
      film={film}
      onClose={() => setOpenFor(null)}
      onRemove={() => { setOpenFor(null); set(false) }}
    />
  ) : null

  return { on, press, busy: toggle.isPending, sheet }
}
