import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import AuthFrame, { FormError } from '@/components/klaket/AuthFrame'
import { Clap } from '@/components/klaket/primitives'
import GoogleButton, { useGoogleOn } from '@/components/klaket/GoogleButton'
import LocalInbox from '@/components/klaket/LocalInbox'
import { authErrorMessage } from '@/lib/authErrors'
import { useAuthReturn } from '@/lib/authReturn'
import Input from '@/components/ui/Input'

export default function LoginPage() {
  const location = useLocation()
  const { login, resendConfirmation } = useAuth()
  const prefill = (location.state as { email?: unknown } | null)?.email

  const [email, setEmail] = useState(typeof prefill === 'string' ? prefill : '')
  const [password, setPassword] = useState('')
  const arrival = useAuthReturn()
  const googleOn = useGoogleOn().data !== false
  const [error, setError] = useState('')
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [resent, setResent] = useState(false)

  // Came back from Google or an email link with a problem: show it once.
  useEffect(() => {
    if (!arrival.error) return
    setError(arrival.error)
    setUnconfirmed(/expired/.test(arrival.error))
    arrival.finish()
    window.history.replaceState(window.history.state, '', '/login')
  }, [arrival])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setUnconfirmed(false)
    setResent(false)
    try {
      // Signed in: the route guard (PublicOnlyRoute) opens the next screen.
      await login.mutateAsync({ email, password })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      if (/not confirmed|confirm/i.test(msg)) {
        setUnconfirmed(true)
        setError('Confirm your email first. Click the link we sent you, then sign in.')
        return
      }
      if (/banned|suspended/i.test(msg)) {
        setError('This account has been suspended for breaking the community rules.')
        return
      }
      setError(
        /credential|invalid/i.test(msg)
          ? 'That email and password don’t match. Check them and try again. If you joined with Google, use Continue with Google.'
          : authErrorMessage(err, 'Couldn’t sign you in. Check your connection and try again.'),
      )
    }
  }

  const resend = async () => {
    try {
      await resendConfirmation.mutateAsync(email)
      setResent(true)
    } catch (err: unknown) {
      setError(authErrorMessage(err, 'Couldn’t resend the email. Try again in a minute.'))
    }
  }

  if (arrival.pending) {
    return (
      <AuthFrame eyebrow="Almost there" heading="Signing you in…">
        <div className="flex justify-center py-16" role="status" aria-label="Signing you in">
          <Loader2 size={24} className="animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      </AuthFrame>
    )
  }

  return (
    <AuthFrame mode="in" eyebrow="Welcome back" heading="Back on set.">
      <form onSubmit={submit} className="flex flex-col gap-3.5 pt-5" noValidate>
        {error && <FormError message={error} />}
        {unconfirmed && (
          <div className="-mt-1.5 flex items-center gap-3">
            <button
              type="button"
              onClick={resend}
              disabled={resendConfirmation.isPending || !email}
              className="press min-h-[44px] px-3 border-[1.5px] border-foreground font-extrabold text-[13px] hover:bg-foreground/5 disabled:opacity-60 rounded-xl"
            >
              {resendConfirmation.isPending ? 'SENDING…' : 'RESEND CONFIRMATION EMAIL'}
            </button>
            {resent && <span className="k-label text-[13px] font-semibold" role="status">✓ Sent</span>}
          </div>
        )}
        {resent && <LocalInbox />}
        <GoogleButton onError={setError} />
        <Input label="Email" type="email" autoComplete="email" placeholder="you@school.edu" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Input label="Password" type="password" autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Link to="/forgot-password" state={{ email }} className="-mt-1.5 self-end text-[13px] font-semibold underline underline-offset-4 min-h-[44px] flex items-center">
          Forgot password?
        </Link>

        <div className="mt-3 flex flex-col">
          <Clap className="h-2.5 border-[1.5px] border-b-0 border-foreground rounded-t-xl" />
          <button
            type="submit"
            disabled={login.isPending || !email || !password}
            className="press flex justify-between items-center min-h-[52px] px-4 bg-solid text-solid-foreground font-black text-[16px] disabled:opacity-60 rounded-b-xl"
            style={{ fontStretch: '115%' }}
          >
            <span>{login.isPending ? 'SIGNING IN…' : 'SIGN IN'}</span>
            {login.isPending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <span aria-hidden="true">→</span>}
          </button>
        </div>
        <p className="text-[13.5px] text-muted-foreground">
          New here?{' '}
          <Link to="/register" className="font-semibold text-foreground underline underline-offset-4">
            Create an account
          </Link>
        </p>
        {googleOn && <p className="text-[13px] text-muted-foreground">
          If you’re new, continuing with Google creates your account. You confirm you’re 13 or older and agree to the{' '}
          <Link to="/terms" className="font-semibold text-foreground underline underline-offset-2">terms</Link>,{' '}
          <Link to="/rules" className="font-semibold text-foreground underline underline-offset-2">community rules</Link> and{' '}
          <Link to="/privacy" className="font-semibold text-foreground underline underline-offset-2">privacy page</Link>.
        </p>}
      </form>
    </AuthFrame>
  )
}
