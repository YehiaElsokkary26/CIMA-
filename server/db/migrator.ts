/**
 * Database changes live in db/migrations as numbered .sql files. Each one runs
 * once, in order, in its own transaction, and is recorded in klaket_migrations.
 * Never edit a file that has been applied: add the next number instead.
 */
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'

interface Queryable { query(text: string, params?: unknown[]): Promise<{ rows: any[] }> }
export interface Migration { name: string; sql: string; checksum: string }

/** Next to this file in development; the compiled server runs from server/dist/db. */
const DIRS = [path.join(__dirname, 'migrations'), path.join(__dirname, '..', '..', 'db', 'migrations')]

export function loadMigrations(dir = DIRS.find((d) => fs.existsSync(d))): Migration[] {
  if (!dir) throw new Error('db/migrations not found')
  return fs.readdirSync(dir).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort().map((name) => {
    // Windows and Linux checkouts differ in line endings; the checksum must not.
    const sql = fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n')
    return { name, sql, checksum: crypto.createHash('sha256').update(sql).digest('hex') }
  })
}

/** Applies what is missing and returns the names it ran. Needs one connection, not a pool. */
export async function runMigrations(client: Queryable, migrations = loadMigrations()): Promise<string[]> {
  const ran: string[] = []
  for (const m of migrations) {
    await client.query('BEGIN')
    try {
      // Two people migrating at once take turns. Tied to the transaction, so it
      // also works through Supabase's transaction pooler.
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('klaket_migrations'))`)
      // Give up instead of queueing behind a busy table and blocking the app.
      await client.query(`SET LOCAL lock_timeout = '10s'`)
      await client.query(`
        CREATE TABLE IF NOT EXISTS public.klaket_migrations (
          name       TEXT        PRIMARY KEY,
          checksum   TEXT        NOT NULL,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE public.klaket_migrations ENABLE ROW LEVEL SECURITY;
        REVOKE ALL ON public.klaket_migrations FROM anon, authenticated;`)
      const done = (await client.query('SELECT checksum FROM public.klaket_migrations WHERE name = $1', [m.name])).rows[0]
      if (done && done.checksum !== m.checksum) {
        throw new Error(`${m.name} was edited after it was applied. Undo the edit and add a new numbered file instead.`)
      }
      if (!done) {
        await client.query(m.sql)
        await client.query('INSERT INTO public.klaket_migrations (name, checksum) VALUES ($1, $2)', [m.name, m.checksum])
        ran.push(m.name)
      }
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      throw err
    }
  }
  return ran
}

/** Names not applied yet, for a warning when the API starts. */
export async function pendingMigrations(client: Queryable): Promise<string[]> {
  const all = loadMigrations().map((m) => m.name)
  const exists = (await client.query(`SELECT to_regclass('public.klaket_migrations') IS NOT NULL AS ok`)).rows[0]?.ok
  if (!exists) return all
  const done = new Set((await client.query('SELECT name FROM public.klaket_migrations')).rows.map((r) => r.name))
  return all.filter((name) => !done.has(name))
}
