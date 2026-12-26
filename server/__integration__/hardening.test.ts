import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import { api, asRole, fileUrl, filmmaker, makeFilm, sql, upload, viewer, wipe, type TestUser } from './helpers'
import { storage } from './setup'
import { runCleanup } from '../lib/cleanup'

/** The security leftovers from the audit, and the plumbing tables (migration 0006). */

const count = async (from: string, params: unknown[] = []) => (await sql(`SELECT COUNT(*)::int AS c FROM ${from}`, params))[0].c as number
const makeAdmin = (u: TestUser) => sql('UPDATE profiles SET is_admin = true WHERE id = $1', [u.id])

beforeAll(async () => { await wipe() })

describe('row-level security', () => {
  it('is on for every table, and the only rule left is for your own notifications', async () => {
    expect(await sql(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity`)).toEqual([])
    expect(await sql(`SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public'`))
      .toEqual([{ tablename: 'notifications', policyname: 'Users see own notifications' }])
  })
})

describe('profile pictures', () => {
  let me: TestUser, other: TestUser
  beforeEach(async () => { me = await filmmaker('Me'); other = await filmmaker('Other') })

  const patch = (body: Record<string, unknown>) => api().patch('/api/users/me').set(me.auth).send(body)

  it('takes only a picture you uploaded yourself', async () => {
    const mine = fileUrl(me, 'avatars', 'me.jpg')
    const theirs = fileUrl(other, 'avatars', 'them.jpg')
    await upload(mine, theirs, fileUrl(me, 'banners', 'b.jpg'))

    await patch({ avatarUrl: 'https://tracker.example/pixel.png' }).expect(422)
    await patch({ avatarUrl: theirs }).expect(422)
    await patch({ avatarUrl: fileUrl(me, 'avatars', 'never-uploaded.jpg') }).expect(422)
    await patch({ avatarUrl: fileUrl(me, 'banners', 'b.jpg') }).expect(422) // wrong bucket
    await patch({ bannerUrl: 'https://tracker.example/banner.png' }).expect(422)
    await patch({ avatarUrl: mine, bannerUrl: fileUrl(me, 'banners', 'b.jpg') }).expect(200)
  })

  it('lets a save send back the address already on the profile', async () => {
    await sql('UPDATE profiles SET avatar_url = $1 WHERE id = $2', ['https://old.example/me.jpg', me.id])
    await patch({ avatarUrl: 'https://old.example/me.jpg', bio: 'still me' }).expect(200)
  })
})

describe('file cleanup', () => {
  it('isn’t stopped by an odd address on another site', async () => {
    await wipe()
    await sql('DELETE FROM job_runs')
    storage.reset()
    const me = await filmmaker('Odd')
    await sql('UPDATE profiles SET avatar_url = $1 WHERE id = $2', ['https://elsewhere.example/storage/v1/odd', me.id])
    await sql(`INSERT INTO storage.objects (bucket_id, name, created_at) VALUES ('films', $1, now() - interval '3 days')`, [`${me.id}/abandoned.mp4`])
    storage.put('films', `${me.id}/abandoned.mp4`)

    expect((await runCleanup())!.files).toBe(1)
  })
})

describe('uploading straight to storage', () => {
  const GB = 1024 ** 3
  const add = (u: TestUser) => asRole('authenticated', u.id, `INSERT INTO storage.objects (bucket_id, name) VALUES ('films', $1)`, [`${u.id}/new.mp4`])
  const have = (u: TestUser, bytes: number) =>
    sql(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('films', $1, jsonb_build_object('size', $2::bigint))`, [`${u.id}/big-${bytes}.mp4`, bytes])

  it('is open to an account in good standing and closed to a suspended one', async () => {
    const me = await filmmaker('Uploader')
    await expect(add(me)).resolves.toMatchObject({ rowCount: 1 })
    await sql('UPDATE profiles SET suspended_at = now() WHERE id = $1', [me.id])
    await expect(add(me)).rejects.toMatchObject({ code: '42501' })
  })

  it('stops at 5 GB per person', async () => {
    const me = await filmmaker('Heavy')
    await have(me, 4 * GB)
    await expect(add(me)).resolves.toMatchObject({ rowCount: 1 })
    await have(me, GB)
    await expect(add(me)).rejects.toMatchObject({ code: '42501' })
  })

  it('stops at 50 released films', async () => {
    const me = await filmmaker('Prolific')
    await sql(`INSERT INTO films (title, uploader_id, video_url) SELECT 'Film ' || n, $1, $2 FROM generate_series(1, 50) n`, [me.id, fileUrl(me)])
    await upload(fileUrl(me))
    const res = await api().post('/api/films').set(me.auth).send({ title: 'One more', genre: ['Drama'], logline: 'One line.', rights: true, videoUrl: fileUrl(me) })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('FILM_LIMIT')
  })
})

describe('rate limits per person', () => {
  let maker: TestUser, film: any
  beforeAll(async () => {
    await wipe()
    maker = await filmmaker('Maker')
    film = await makeFilm(maker)
  })

  const times = async (n: number, send: () => PromiseLike<{ status: number }>) => {
    for (let i = 0; i < n; i++) expect((await send()).status).toBeLessThan(429)
    return (await send()).status
  }

  it('slows ratings after 120 in ten minutes', async () => {
    const v = await viewer('Rater')
    expect(await times(120, () => api().post(`/api/films/${film.id}/rate`).set(v.auth).send({ rating: 4 }))).toBe(429)
  })

  it('slows saving after 120 in ten minutes', async () => {
    const v = await viewer('Saver')
    expect(await times(120, () => api().put(`/api/films/${film.id}/save`).set(v.auth))).toBe(429)
  })

  it('slows call sheets after 20 in a day', async () => {
    const sender = await filmmaker('Sender')
    expect(await times(20, () => api().post(`/api/cima/request/${maker.id}`).set(sender.auth))).toBe(429)
  })
})

describe('your own film', () => {
  it('can’t be given stars by you, directly or with a note', async () => {
    const me = await filmmaker('Own')
    const film = await makeFilm(me)
    await api().post(`/api/films/${film.id}/rate`).set(me.auth).send({ rating: 5 }).expect(403)

    const note = (await api().post(`/api/films/${film.id}/review`).set(me.auth).send({ rating: 5, body: 'Behind the scenes' }).expect(201)).body
    expect(note.rating).toBeNull()
    const edited = (await api().patch(`/api/films/${film.id}/reviews/${note.id}`).set(me.auth).send({ rating: 5, body: 'Edited' }).expect(200)).body
    expect(edited.rating).toBeNull()
    expect(await count('ratings WHERE film_id = $1', [film.id])).toBe(0)
  })
})

describe('audit log', () => {
  it('records each admin decision, and nothing for one that failed', async () => {
    await wipe()
    await sql('DELETE FROM audit_log')
    const maker = await filmmaker('Reported'), fan = await viewer('Fan'), admin = await viewer('Admin'), boss = await viewer('Boss')
    await makeAdmin(admin)
    await makeAdmin(boss)
    const film = await makeFilm(maker)
    const report = (targetType: string, targetId: string) =>
      api().post('/api/reports').set(fan.auth).send({ targetType, targetId, reason: 'spam' }).expect(201)
    const resolve = (targetType: string, targetId: string, action: string) =>
      api().post('/api/admin/resolve').set(admin.auth).send({ targetType, targetId, action })

    await report('film', film.id)
    await resolve('film', film.id, 'dismiss').expect(200)
    await report('user', boss.id)
    await resolve('user', boss.id, 'suspend').expect(409) // admins can't be suspended
    await report('user', maker.id)
    await resolve('user', maker.id, 'suspend').expect(200)
    await api().post(`/api/admin/users/${maker.id}/restore`).set(admin.auth).expect(200)

    expect(await sql('SELECT actor_id, action, target_type, target_id FROM audit_log ORDER BY id')).toEqual([
      { actor_id: admin.id, action: 'dismiss', target_type: 'film', target_id: film.id },
      { actor_id: admin.id, action: 'suspend', target_type: 'user', target_id: maker.id },
      { actor_id: admin.id, action: 'restore', target_type: 'user', target_id: maker.id },
    ])
  })
})

describe('deleting an account', () => {
  it('also removes the copies of the person’s name and words', async () => {
    await wipe()
    const maker = await filmmaker('Stays'), leaver = await viewer('Leaver Person'), fan = await viewer('Fan')
    const film = await makeFilm(maker)
    await api().post(`/api/films/${film.id}/rate`).set(leaver.auth).send({ rating: 4 }).expect(200)
    const note = (await api().post(`/api/films/${film.id}/review`).set(leaver.auth).send({ body: 'My own words' }).expect(201)).body
    await api().post('/api/reports').set(fan.auth).send({ targetType: 'note', targetId: note.id, reason: 'spam', details: 'Leaver Person was rude' }).expect(201)
    await api().post('/api/reports').set(leaver.auth).send({ targetType: 'film', targetId: film.id, reason: 'spam', details: 'I am Leaver Person' }).expect(201)

    await api().delete('/api/users/me').set(leaver.auth).send({ confirm: 'DELETE' }).expect(200)

    expect(await sql(`SELECT 1 FROM notifications WHERE message LIKE '%Leaver Person%'`)).toEqual([])
    expect(await sql(`SELECT label, details FROM reports ORDER BY target_type`)).toEqual([
      { label: film.title, details: null },      // their report about someone else's film
      { label: '(deleted)', details: null },     // the report about their note
    ])
  })
})
