import { create } from 'zustand'

/**
 * Coming back from Google or from the link in a confirmation email. Supabase
 * puts the result in the address, then its client reads and clears it, so this
 * file is imported before that client is made (see supabase.ts).
 */
function readAddress(): { pending: boolean; error: string } {
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const query = new URLSearchParams(window.location.search)
  // The reset-password page reads its own link.
  if (window.location.pathname === '/reset-password') return { pending: false, error: '' }
  const get = (key: string) => hash.get(key) ?? query.get(key) ?? ''
  if (!get('error') && !get('error_code')) return { pending: hash.has('access_token'), error: '' }

  const about = `${get('error')} ${get('error_code')} ${get('error_description')}`
  if (/banned|suspended/i.test(about)) return { pending: false, error: 'This account has been suspended for breaking the community rules.' }
  if (/otp_expired|expired|invalid.*link/i.test(about)) {
    return { pending: false, error: 'That link has expired or was already used. Try signing in. If your email isn’t confirmed yet, you can ask for a new link here.' }
  }
  if (/access_denied/i.test(about)) return { pending: false, error: 'Google sign-in was cancelled. Try again, or use your email.' }
  return { pending: false, error: 'Couldn’t finish signing you in. Try again, or use your email.' }
}

interface AuthReturn {
  /** The address held a sign-in that is still being read. */
  pending: boolean
  error: string
  finish: (error?: string) => void
}

export const useAuthReturn = create<AuthReturn>()((set) => ({
  ...readAddress(),
  finish: (error = '') => set({ pending: false, error }),
}))
