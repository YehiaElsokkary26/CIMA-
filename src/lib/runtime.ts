/**
 * The runtime field as the whole minutes the server accepts. Blank, zero and
 * nonsense give undefined; anything under a minute counts as one.
 */
export function runtimeMinutes(typed: string): number | undefined {
  const n = Number(typed.trim())
  return n > 0 ? Math.max(1, Math.round(n)) : undefined
}

export const MAX_RUNTIME_MIN = 600
