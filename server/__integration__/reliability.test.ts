import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import { Client } from 'pg'
import { api, fileUrl, filmmaker, makeFilm, sql, viewer, wipe, type TestUser } from './helpers'
import { storage } from './setup'
import { runCleanup } from '../lib/cleanup'
import { loadMigrations, pendingMigrations, runMigrations } from '../db/migrator'

const count = async (from: string, params: unknown[] = []) => (await sql(`SELECT COUNT(*)::int AS c FROM ${from}`, params))[0].c as number

describe('spam', () => {
  let maker: TestUser, fan: TestUser, film: any
  beforeEach(async () => {
    await wipe()
    maker = await filmmaker()
    fan = await viewer()
    film = await makeFilm(maker)
  })
  const note = (body: string, extra = {}) => api().post(`/api/films/${film.id}/review`).set(fan.auth).send({ body, ...extra })

  it('changing a rating corrects the notification instead of sending more', async () => {
    for (const rating of [1, 2, 3, 4, 5]) await api().post(`/api/films/${film.id}/rate`).set(fan.auth).send({ rating }).expect(200)
    const rows = await sql(`SELECT message FROM notifications WHERE user_id = $1 AND type = 'rating'`, [maker.id])
    expect(rows).toHaveLength(1)
    expect(rows[0].message).toContain('5 stars')
  })

  it('refuses the same note twice, even when sent at the same moment', async () => {
    const statuses = (await Promise.all([note('Lovely cut'), note('Lovely cut'), note('lovely cut ')])).map((r) => r.status).sort()
    expect(statuses).toEqual([201, 409, 409])
    await note('Lovely sound').expect(201)
    expect(await count('reviews')).toBe(2)
  })

  it('stops a flood of different notes', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 32; i++) statuses.push((await note(`Note ${i}`)).status)
    expect(statuses.filter((s) => s === 201)).toHaveLength(30)
    expect(statuses.at(-1)).toBe(429)
  })
})

describe('all or nothing', () => {
  it('keeps no note when its stars can’t be saved', async () => {
    await wipe()
    const film = await makeFilm(await filmmaker())
    const fan = await viewer()
    await sql(`ALTER TABLE ratings ADD CONSTRAINT test_no_fives CHECK (rating < 5)`)
    try {
      await api().post(`/api/films/${film.id}/review`).set(fan.auth).send({ body: 'Five stars', rating: 5 }).expect(422)
      expect(await count('reviews')).toBe(0)
    } finally {
      await sql('ALTER TABLE ratings DROP CONSTRAINT test_no_fives')
    }
  })
})

describe('daily cleanup', () => {
  let maker: TestUser
  const put = async (bucket: string, name: string, age = '3 days') => {
    storage.put(bucket, `${maker.id}/${name}`)
    await sql(`INSERT INTO storage.objects (bucket_id, name, created_at) VALUES ($1, $2, now() - $3::interval)`, [bucket, `${maker.id}/${name}`, age])
  }
  beforeEach(async () => {
    await wipe()
    await sql('DELETE FROM job_runs')
    storage.reset()
    maker = await filmmaker()
  })

  it('removes only old notifications', async () => {
    const add = (msg: string, read: boolean, age: string) =>
      sql(`INSERT INTO notifications (user_id, type, message, is_read, created_at) VALUES ($1, 'rating', $2, $3, now() - $4::interval)`, [maker.id, msg, read, age])
    await add('read, old', true, '91 days')
    await add('read, recent', true, '80 days')
    await add('unread, old', false, '91 days')
    await add('unread, ancient', false, '400 days')
    expect((await runCleanup())!.notifications).toBe(2)
    expect((await sql('SELECT message FROM notifications ORDER BY message')).map((r) => r.message)).toEqual(['read, recent', 'unread, old'])
  })

  it('removes abandoned files and keeps files in use or just uploaded', async () => {
    await put('films', 'used.mp4')
    await put('avatars', 'me final.jpg')
    await put('films', 'abandoned.mp4')
    await put('films', 'uploading-now.mp4', '1 hour')
    await makeFilm(maker, { videoUrl: fileUrl(maker, 'films', 'used.mp4') })
    await sql('UPDATE profiles SET avatar_url = $1 WHERE id = $2', [fileUrl(maker, 'avatars', 'me%20final.jpg'), maker.id])
    expect((await runCleanup())!.files).toBe(1)
    expect(storage.removed).toEqual([{ bucket: 'films', path: `${maker.id}/abandoned.mp4` }])
  })

  it('touches no files when most of them suddenly look unused', async () => {
    for (let i = 0; i < 8; i++) await put('films', `f${i}.mp4`)
    expect((await runCleanup())!.files).toBe(0)
    expect(storage.removed).toEqual([])
  })

  it('touches no files when a saved address has an unknown format', async () => {
    await put('films', 'abandoned.mp4')
    await sql('UPDATE profiles SET avatar_url = $1 WHERE id = $2', [`${process.env.SUPABASE_URL}/storage/v1/render/image/avatars/a.jpg`, maker.id])
    expect((await runCleanup())!.files).toBe(0)
  })

  it('runs once a day, even when two copies of the API start together', async () => {
    const runs = await Promise.all([runCleanup(), runCleanup(), runCleanup()])
    expect(runs.filter(Boolean)).toHaveLength(1)
    await sql(`UPDATE job_runs SET last_run_at = now() - interval '21 hours'`)
    expect(await runCleanup()).not.toBeNull()
  })
})

describe('migrations', () => {
  let c: Client
  beforeAll(async () => { c = new Client({ connectionString: process.env.DATABASE_URL }); await c.connect() })
  afterAll(() => c.end())

  it('has nothing left to apply', async () => {
    expect(await pendingMigrations(c)).toEqual([])
    expect(await runMigrations(c)).toEqual([])
  })

  it('refuses a file that was edited after it was applied', async () => {
    const [first] = loadMigrations()
    await expect(runMigrations(c, [{ ...first, checksum: 'changed' }])).rejects.toThrow(/edited after/)
  })

  it('undoes a failed step completely', async () => {
    const bad = { name: '9999_bad.sql', checksum: 'x', sql: 'CREATE TABLE public.half_done (id int); SELECT 1/0;' }
    await expect(runMigrations(c, [bad])).rejects.toThrow()
    expect((await c.query(`SELECT to_regclass('public.half_done') AS t`)).rows[0].t).toBeNull()
    expect(await count(`klaket_migrations WHERE name = '9999_bad.sql'`)).toBe(0)
  })

  it('leaves no foreign key without an index, and no table open to the browser', async () => {
    const missing = await sql(`
      SELECT conrelid::regclass::text || '.' || conname AS fk FROM pg_constraint k
      WHERE contype = 'f' AND connamespace = 'public'::regnamespace
        AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = k.conrelid AND i.indkey[0] = k.conkey[1])`)
    expect(missing).toEqual([])
    const open = await sql(`
      SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
        AND (NOT relrowsecurity OR has_table_privilege('anon', oid, 'SELECT, INSERT, UPDATE, DELETE'))`)
    expect(open).toEqual([])
  })
})
