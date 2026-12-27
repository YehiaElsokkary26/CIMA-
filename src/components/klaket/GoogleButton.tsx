import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { supabase, supabaseAnonKey, supabaseUrl } from '@/lib/supabase'
import { useAuthReturn } from '@/lib/authReturn'

async function googleIsOn(): Promise<boolean> {
  const res = await fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseAnonKey } })
  if (!res.ok) throw new Error(`settings ${res.status}`)
  return !!(await res.json())?.external?.google
}

/** Whether Google is switched on in Supabase. `data` is false only when it is known to be off. */
export const useGoogleOn = () =>
  useQuery({ queryKey: ['auth', 'google-on'], queryFn: googleIsOn, staleTime: 5 * 60 * 1000, retry: 1 })

// With a client ID, Google draws its own button and hands back a signed token
// that Supabase checks, so no client secret is needed anywhere. Without one (the
// local test copy) the browser is sent through Supabase instead.
const clientId: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID

const CANT_REACH = 'Can’t reach Google sign-in right now. Check your connection and try again.'

/**
 * "Continue with Google", with an "or" line under it. It hides itself while
 * Google is switched off in Supabase, so nobody meets a button that can't work.
 */
export default function GoogleButton({ onError }: { onError: (message: string) => void }) {
  const on = useGoogleOn()

  if (on.data === false) return null

  return (
    <div className="flex flex-col gap-3.5">
      {clientId ? <TokenButton clientId={clientId} onError={onError} /> : <RedirectButton onError={onError} />}
      <div className="flex items-center gap-3 text-[13px] text-muted-foreground">
        <span className="h-px flex-1 bg-foreground/30" aria-hidden="true" />
        or use your email
        <span className="h-px flex-1 bg-foreground/30" aria-hidden="true" />
      </div>
    </div>
  )
}

interface GoogleId {
  initialize(config: { client_id: string; nonce: string; callback: (response: { credential: string }) => void }): void
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void
}

declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

let script: Promise<GoogleId> | null = null

/** Loads Google's sign-in script once, and only on pages that show the button. */
function loadGoogle() {
  script ??= new Promise<GoogleId>((resolve, reject) => {
    const el = document.createElement('script')
    const fail = () => {
      el.remove()
      script = null // Try again next time.
      reject(new Error('Google did not load'))
    }
    el.src = 'https://accounts.google.com/gsi/client'
    el.async = true
    el.onload = () => (window.google ? resolve(window.google.accounts.id) : fail())
    el.onerror = fail
    document.head.append(el)
  })
  return script
}

/** Google is given the hash and Supabase the original, so a stolen token can't be replayed. */
async function newNonce() {
  const raw = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  return { raw, hashed }
}

function TokenButton({ clientId, onError }: { clientId: string; onError: (message: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const report = useRef(onError)
  report.current = onError
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // It didn't work: give the button back and say why.
  const failure = useAuthReturn((state) => state.error)
  useEffect(() => {
    if (!failure) return
    setBusy(false)
    setAttempt((n) => n + 1) // A fresh nonce for the next try.
    report.current(failure)
    useAuthReturn.getState().finish()
  }, [failure])

  useEffect(() => {
    let gone = false
    const draw = async () => {
      const [google, nonce] = await Promise.all([loadGoogle(), newNonce()])
      if (gone || !box.current) return
      google.initialize({
        client_id: clientId,
        nonce: nonce.hashed,
        callback: async ({ credential }) => {
          report.current('')
          setBusy(true)
          // Treated like coming back from a redirect, so App finishes it the same
          // way: it loads the profile, or signs out again and says what went wrong.
          useAuthReturn.setState({ pending: true, error: '' })
          const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: credential, nonce: nonce.raw })
          if (!error) return
          useAuthReturn.getState().finish(/banned|suspended/i.test(error.message)
            ? 'This account has been suspended for breaking the community rules.'
            : 'Google sign-in didn’t work. Try again, or use your email.')
        },
      })
      box.current.replaceChildren()
      google.renderButton(box.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'rectangular',
        text: 'continue_with',
        logo_alignment: 'center',
        width: Math.min(400, box.current.clientWidth), // Google's widest.
      })
    }
    draw().catch(() => { if (!gone) report.current(CANT_REACH) })
    return () => { gone = true }
  }, [clientId, attempt])

  return (
    <>
      <div ref={box} className={busy ? 'hidden' : 'flex justify-center min-h-[44px]'} />
      {busy && (
        <p className="flex items-center justify-center gap-3 min-h-[44px] text-[14px] font-semibold" role="status">
          <Loader2 size={18} className="animate-spin" aria-hidden="true" /> Signing you in…
        </p>
      )}
    </>
  )
}

function RedirectButton({ onError }: { onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false)
  const on = useGoogleOn()

  // Pressing Back from Google can restore this page exactly as it was left.
  useEffect(() => {
    const reset = () => setBusy(false)
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  const go = async () => {
    onError('')
    setBusy(true)
    // Ask again first: if Supabase can't be reached, stay here and say so.
    const check = await on.refetch()
    if (check.data === false) return setBusy(false)
    const { error } = check.isError
      ? { error: check.error }
      : await supabase.auth.signInWithOAuth({
          provider: 'google',
          // Must be listed in Supabase → Authentication → URL Configuration.
          options: { redirectTo: `${window.location.origin}/login`, queryParams: { prompt: 'select_account' } },
        })
    if (error) {
      setBusy(false)
      onError(CANT_REACH)
    }
  }

  return (
    <button
      type="button"
      onClick={go}
      disabled={busy}
      className="press flex items-center justify-center gap-3 min-h-[52px] px-4 border-[1.5px] border-foreground bg-white text-[#1f1f1f] font-bold text-[15px] disabled:opacity-60 rounded-xl"
    >
      {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <GoogleMark />}
      {busy ? 'Opening Google…' : 'Continue with Google'}
    </button>
  )
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}
