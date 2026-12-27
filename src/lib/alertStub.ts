/** What the red stub in the phone header says. */
export function alertStub(unread: number): { count: string | null; word: string } {
  if (unread <= 0) return { count: null, word: 'alerts' }
  return { count: unread > 9 ? '9+' : String(unread), word: 'new' }
}
