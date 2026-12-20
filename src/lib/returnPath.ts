/**
 * Remembers the screen someone opened before signing in (usually a shared film
 * link) so sign-in can take them there. Kept in localStorage because the
 * confirmation email opens a new tab, and forgotten after a day.
 */
const KEY = 'klaket-return'
const DAY = 24 * 60 * 60 * 1000

// Once someone has been signed in on this page load, being signed out means
// they left on purpose: the next person shouldn't land on their last screen.
let hasBeenSignedIn = false

export function rememberReturnPath(path: string) {
  if (hasBeenSignedIn || path === '/' || path === '/home') return
  try { localStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() })) } catch { /* storage off: go home instead */ }
}

/** Where to go after signing in. Only ever an address inside the app. */
export function returnPath(): string {
  try {
    const { path, at } = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (typeof path === 'string' && /^\/(?![/\\])/.test(path) && Date.now() - at < DAY) return path
  } catch { /* nothing usable saved */ }
  return '/home'
}

/** Call when a signed-in screen is showing. */
export function arrivedSignedIn() {
  hasBeenSignedIn = true
  try { localStorage.removeItem(KEY) } catch { /* storage off */ }
}
