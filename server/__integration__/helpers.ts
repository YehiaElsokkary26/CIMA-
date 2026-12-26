import request from 'supertest'
import { Client } from 'pg'
import { randomUUID } from 'crypto'
import { createApp } from '../app'
import { LEGAL_VERSION } from '../lib/consentVersion'
import { tokens } from './setup'

export const app = createApp()
export const api = () => request(app)

const URL = process.env.DATABASE_URL!
if (!/127\.0\.0\.1:54329/.test(URL)) throw new Error('Integration tests must use the local embedded Postgres')

/** Superuser connection, like the API's own pool (bypasses RLS). */
export async function sql<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const c = new Client({ connectionString: URL })
  await c.connect()
  try { return (await c.query(text, params)).rows } finally { await c.end() }
}

/**
 * Run statements as a browser client would reach PostgREST:
 * as the anon or authenticated role, with auth.uid() = sub.
 */
export async function asRole(role: 'anon' | 'authenticated', sub: string | null, text: string, params: unknown[] = []) {
  const c = new Client({ connectionString: URL })
  await c.connect()
  try {
    await c.query('BEGIN')
    await c.query(`SET LOCAL ROLE ${role}`)
    await c.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [sub ?? ''])
    const res = await c.query(text, params)
    await c.query('ROLLBACK')
    return res
  } catch (err) {
    await c.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    await c.end()
  }
}

export type TestUser = { id: string; email: string; auth: { Authorization: string } }

/** Sign up through auth.users (fires the real handle_new_user trigger). */
export async function newUser(meta: Record<string, unknown> = {}, email?: string, account: { confirmed?: boolean; ageHours?: number; consented?: boolean } = {}): Promise<TestUser> {
  const id = randomUUID()
  const addr = email ?? `${id.slice(0, 8)}@klaket.test`
  await sql('INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES ($1,$2,$3,now())', [id, addr, meta])
  // Most tests are about someone who already agreed to the terms.
  if (account.consented !== false) {
    await sql(`INSERT INTO legal_consents (user_id, document, version) VALUES ($1, 'age', $2)`, [id, LEGAL_VERSION])
  }
  const token = `tok-${id}`
  tokens.set(token, { id, email: addr, user_metadata: meta,
    email_confirmed_at: account.confirmed === false ? undefined : new Date().toISOString(),
    created_at: new Date(Date.now() - (account.ageHours ?? 48) * 3_600_000).toISOString() })
  return { id, email: addr, auth: { Authorization: `Bearer ${token}` } }
}

export const filmmaker = (name = 'Hana Bakkali') => newUser({ name, role: 'filmmaker' })
export const viewer = (name = 'Omar Viewer') => newUser({ name, role: 'viewer' })

/** Address of a file in this person's own storage folder. */
export const fileUrl = (owner: TestUser, bucket = 'films', name = 'cut.mp4') =>
  `${process.env.SUPABASE_URL}/storage/v1/object/public/${bucket}/${owner.id}/${name}`

/** Puts files in storage, as the browser does before it publishes a film. */
export async function upload(...urls: unknown[]) {
  for (const url of urls) {
    const m = typeof url === 'string' && /\/public\/([^/]+)\/(.+)$/.exec(url)
    if (m) await sql(`INSERT INTO storage.objects (bucket_id, name) SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = $1 AND name = $2)`, [m[1], decodeURIComponent(m[2])])
  }
}

export async function makeFilm(owner: TestUser, body: Record<string, unknown> = {}) {
  await upload(fileUrl(owner), body.videoUrl, body.thumbnailUrl, body.trailerUrl)
  const res = await api().post('/api/films').set(owner.auth).send({ title: 'The Tram', genre: ['Drama'], logline: 'A driver misses the last stop.', rights: true, videoUrl: fileUrl(owner), ...body })
  if (res.status !== 201) throw new Error(`makeFilm ${res.status} ${JSON.stringify(res.body)}`)
  return res.body
}

/** Fresh slate between test files. */
export async function wipe() {
  await sql(`TRUNCATE public.featured_films, public.votes, public.ratings, public.reviews,
             public.notifications, public.cima_members, public.cima_requests, public.films, public.blocks, public.reports CASCADE`)
  await sql('DELETE FROM storage.objects')
}
