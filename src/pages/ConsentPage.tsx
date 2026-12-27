import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import AuthFrame, { FormError } from '@/components/klaket/AuthFrame'
import ConsentBoxes, { NO_CONSENTS, allAgreed } from '@/components/klaket/ConsentBoxes'
import { useAuth } from '@/hooks/useAuth'
import { usersApi } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'

/** Shown once to anyone who hasn't agreed to the current terms: Google sign-ups and older accounts. */
export default function ConsentPage() {
  const agreed = useAuthStore((s) => s.agreed)
  const { logout } = useAuth()
  const [boxes, setBoxes] = useState(NO_CONSENTS)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!allAgreed(boxes) || saving) return
    setSaving(true)
    setError('')
    try {
      await usersApi.agree()
      agreed() // the route guard then opens the screen they were after
    } catch {
      setError('Couldn’t save that. Check your connection and try again.')
      setSaving(false)
    }
  }

  return (
    <AuthFrame eyebrow="Before you roll" heading="One quick check." back={false}>
      <form onSubmit={submit} className="flex flex-col gap-3.5 pt-5">
        {error && <FormError message={error} />}
        <p className="text-[15px]">Klaket is for people aged 18 and over. Tick all three to continue.</p>
        <ConsentBoxes value={boxes} onChange={setBoxes} />
        <button
          type="submit"
          disabled={!allAgreed(boxes) || saving}
          className="press flex justify-between items-center min-h-[52px] px-4 bg-k-red text-k-paper font-black text-[16px] disabled:opacity-60 rounded-xl"
          style={{ fontStretch: '115%' }}
        >
          <span>{saving ? 'SAVING…' : 'CONTINUE'}</span>
          {saving ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <span aria-hidden="true">→</span>}
        </button>
        <button type="button" onClick={() => logout()} className="self-start min-h-[44px] k-label text-[13px] underline underline-offset-4">
          Sign out instead
        </button>
      </form>
    </AuthFrame>
  )
}
