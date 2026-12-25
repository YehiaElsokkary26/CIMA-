/**
 * The demo seed creates accounts whose password is published in this repo, so
 * it may only write to a database and a Supabase running on this computer.
 * There is deliberately no switch to turn this off.
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

function isLocal(address: string | undefined): boolean {
  try {
    const url = new URL(address ?? '')
    // pg lets "?host=" replace the host in the address.
    return LOCAL_HOSTS.has(url.hostname) && !url.searchParams.has('host')
  } catch {
    return false
  }
}

/** The name of the first setting that points somewhere else, or null if both are local. */
export function remoteSeedTarget(env: Record<string, string | undefined>): 'DATABASE_URL' | 'SUPABASE_URL' | null {
  if (!isLocal(env.DATABASE_URL)) return 'DATABASE_URL'
  if (!isLocal(env.SUPABASE_URL)) return 'SUPABASE_URL'
  return null
}
