/** Supabase's sign-in and email errors, in words people can act on. */
export function authErrorMessage(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : ''
  if (/failed to fetch|fetch failed|network|load failed/i.test(msg)) return 'Can’t reach Klaket right now. Check your connection and try again.'
  if (/rate limit|only request this after|too many/i.test(msg)) return 'Too many emails were asked for. Wait a few minutes, then try again.'
  // The project's email service isn't set up, or it refused to send.
  if (/not authorized|error sending/i.test(msg)) return 'We couldn’t send the email just now. Try again later, or continue with Google.'
  return msg && msg !== '{}' ? msg : fallback
}

/** Set only by `npm run dev:local`, where no real email is ever sent. */
export const localInbox: string | undefined = import.meta.env.DEV ? import.meta.env.VITE_LOCAL_INBOX : undefined
