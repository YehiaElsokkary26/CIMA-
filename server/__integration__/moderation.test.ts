import { describe, it, expect, beforeAll } from 'vitest'
import { api, fileUrl, filmmaker, makeFilm, newUser, sql, viewer, wipe, type TestUser } from './helpers'
import { bans, storage } from './setup'

let maker: TestUser
let fan: TestUser
let admin: TestUser

const makeAdmin = (u: TestUser) => sql('UPDATE profiles SET is_admin = true WHERE id = $1', [u.id])
const report = (u: TestUser, body: Record<string, unknown>) =>
  api().post('/api/reports').set(u.auth).send({ reason: 'spam', ...body })
const resolve = (u: TestUser, targetType: string, targetId: string, action: string) =>
  api().post('/api/admin/resolve').set(u.auth).send({ targetType, targetId, action })
const note = async (u: TestUser, filmId: string, body = 'Rude words') =>
  (await api().post(`/api/films/${filmId}/review`).set(u.auth).send({ body }).expect(201)).body
const idsOf = (rows: any[]) => rows.map((r) => r.id)

beforeAll(async () => {
  await wipe()
  maker = await filmmaker('Maker')
  fan = await viewer('Fan')
  admin = await viewer('Admin')
  await makeAdmin(admin)
})

describe('reports', () => {
  it('needs sign-in, a real target and a known reason; you can’t report yourself', async () => {
    const film = await makeFilm(maker)
    await api().post('/api/reports').send({ targetType: 'film', targetId: film.id, reason: 'spam' }).expect(401)
    await report(fan, { targetType: 'film', targetId: '99999999-9999-4999-8999-999999999999' }).expect(404)
    await report(fan, { targetType: 'film', targetId: film.id, reason: 'boring' }).expect(422)
    await report(maker, { targetType: 'film', targetId: film.id }).expect(400)
  })

  it('counts a repeat report once, and groups reporters for the admin', async () => {
    const film = await makeFilm(maker, { title: 'Grouped' })
    const other = await viewer('Other')
    await report(fan, { targetType: 'film', targetId: film.id, details: 'Not their film' }).expect(201)
    await report(fan, { targetType: 'film', targetId: film.id }).expect(201)
    await report(other, { targetType: 'film', targetId: film.id }).expect(201)
    const list = (await api().get('/api/admin/reports').set(admin.auth).expect(200)).body
    const entry = list.find((r: any) => r.targetId === film.id)
    expect(entry).toMatchObject({ count: 2, label: 'Grouped', filmId: film.id, owner: { id: maker.id, name: 'Maker' } })
    expect(entry.reports[0]).toMatchObject({ reporter: 'Fan', details: 'Not their film' })
  })

  it('stops a flood of reports', async () => {
    const flooder = await viewer('Flooder')
    await sql(`INSERT INTO reports (reporter_id, target_type, target_id, label, reason)
               SELECT $1, 'user', gen_random_uuid(), 'x', 'spam' FROM generate_series(1, 20)`, [flooder.id])
    await report(flooder, { targetType: 'user', targetId: maker.id }).expect(429)
    await sql('DELETE FROM reports WHERE reporter_id = $1', [flooder.id])
  })
})

describe('admin', () => {
  it('is invisible to everyone else', async () => {
    for (const path of ['/api/admin/reports', '/api/admin/suspended']) {
      await api().get(path).expect(401)
      await api().get(path).set(maker.auth).expect(404)
    }
    await resolve(maker, 'user', fan.id, 'suspend').expect(404)
    await api().post(`/api/admin/users/${fan.id}/restore`).set(maker.auth).expect(404)
    expect((await api().get(`/api/users/${admin.id}`).set(fan.auth)).body).not.toHaveProperty('isAdmin')
    expect((await api().get(`/api/users/${admin.id}`).set(admin.auth)).body.isAdmin).toBe(true)
  })

  it('nobody can make themselves an admin through the API or sign-up', async () => {
    await api().patch('/api/users/me').set(fan.auth).send({ is_admin: true, isAdmin: true, bio: 'hi' }).expect(200)
    const sneaky = await newUser({ name: 'Sneaky', is_admin: true, role: 'admin' })
    await api().get('/api/admin/reports').set(fan.auth).expect(404)
    await api().get('/api/admin/reports').set(sneaky.auth).expect(404)
  })

  it('removes a film with its files, tells the maker, and closes every report', async () => {
    storage.put('films', `${maker.id}/bad.mp4`)
    const film = await makeFilm(maker, {
      title: 'Bad', videoUrl: fileUrl(maker, 'films', 'bad.mp4'),
    })
    await report(fan, { targetType: 'film', targetId: film.id }).expect(201)
    await resolve(admin, 'film', film.id, 'remove').expect(200)
    await api().get(`/api/films/${film.id}`).expect(404)
    expect(storage.removed).toContainEqual({ bucket: 'films', path: `${maker.id}/bad.mp4` })
    const inbox = (await api().get('/api/notifications').set(maker.auth)).body
    expect(inbox[0]).toMatchObject({ type: 'moderation', message: expect.stringContaining('Bad') })
    expect(await sql('SELECT status FROM reports WHERE target_id = $1', [film.id])).toEqual([{ status: 'removed' }])
    await resolve(admin, 'film', film.id, 'dismiss').expect(404)
  })

  it('removes a note; dismissing leaves the content up', async () => {
    const film = await makeFilm(maker)
    const keep = await note(fan, film.id, 'Keep me')
    const drop = await note(fan, film.id, 'Drop me')
    for (const n of [keep, drop]) await report(maker, { targetType: 'note', targetId: n.id }).expect(201)
    await resolve(admin, 'note', keep.id, 'dismiss').expect(200)
    await resolve(admin, 'note', drop.id, 'remove').expect(200)
    expect((await api().get(`/api/films/${film.id}/reviews`)).body.map((r: any) => r.body)).toEqual(['Keep me'])
  })

  it('suspends and restores an account', async () => {
    const bad = await filmmaker('Bad Actor')
    const film = await makeFilm(bad, { title: 'Hidden' })
    const mine = await makeFilm(maker)
    await note(bad, mine.id)
    await report(fan, { targetType: 'user', targetId: bad.id }).expect(201)
    await resolve(admin, 'user', bad.id, 'remove').expect(422)
    await resolve(admin, 'user', bad.id, 'suspend').expect(200)

    expect(bans.get(bad.id)).toBe('876000h')
    for (const path of ['/api/notifications', '/api/films', `/api/users/${bad.id}`]) {
      expect((await api().get(path).set(bad.auth).expect(403)).body.code).toBe('SUSPENDED')
    }
    await api().post(`/api/films/${mine.id}/vote`).set(bad.auth).expect(403)
    await api().get(`/api/films/${film.id}`).set(fan.auth).expect(404)
    await api().get(`/api/films/${film.id}`).set(admin.auth).expect(200)
    await api().get(`/api/users/${bad.id}`).set(fan.auth).expect(404)
    expect(idsOf((await api().get('/api/films')).body)).not.toContain(film.id)
    expect(idsOf((await api().get('/api/discover/filmmakers')).body)).not.toContain(bad.id)
    expect((await api().get(`/api/films/${mine.id}/reviews`)).body).toEqual([])
    expect((await api().get('/api/admin/suspended').set(admin.auth)).body).toMatchObject([{ id: bad.id }])

    await api().post(`/api/admin/users/${bad.id}/restore`).set(admin.auth).expect(200)
    expect(bans.get(bad.id)).toBe('none')
    await api().get('/api/notifications').set(bad.auth).expect(200)
    await api().get(`/api/films/${film.id}`).expect(200)
  })

  it('won’t suspend another admin', async () => {
    const second = await viewer('Second admin')
    await makeAdmin(second)
    await report(fan, { targetType: 'user', targetId: second.id }).expect(201)
    await resolve(admin, 'user', second.id, 'suspend').expect(409)
    await api().get('/api/notifications').set(second.auth).expect(200)
  })

  it('a suspended maker’s film can’t be Film of the Week', async () => {
    const star = await filmmaker('Star')
    const next = await filmmaker('Next')
    const a = await makeFilm(star)
    const b = await makeFilm(next)
    for (const [u, f] of [[fan, a], [maker, a], [admin, b]] as const) {
      await sql(`INSERT INTO votes (film_id, user_id, week_start)
                 VALUES ($1, $2, date_trunc('week', now() AT TIME ZONE 'UTC')::date - 7)`, [f.id, u.id])
    }
    await sql('UPDATE profiles SET suspended_at = now() WHERE id = $1', [star.id])
    const res = (await api().get('/api/films/featured/week').expect(200)).body
    expect(res.id).toBe(b.id)
    expect(res.runnerUps).toEqual([])
  })
})

describe('blocking', () => {
  it('ends crew, hides each from the other, and stops contact both ways', async () => {
    const a = await filmmaker('Ann')
    const b = await filmmaker('Ben')
    const filmA = await makeFilm(a)
    const filmB = await makeFilm(b)
    await note(b, filmA.id, 'Before the block')
    const call = (await api().post(`/api/cima/request/${a.id}`).set(b.auth).expect(201)).body
    await api().post(`/api/cima/accept/${call.id}`).set(a.auth).expect(200)

    await api().put(`/api/users/${a.id}/block`).set(a.auth).expect(400)
    await api().put(`/api/users/${b.id}/block`).set(a.auth).expect(200)
    await api().put(`/api/users/${b.id}/block`).set(a.auth).expect(200)

    expect((await api().get('/api/cima/mine').set(b.auth)).body.members).toEqual([])
    expect(idsOf((await api().get('/api/films').set(a.auth)).body)).not.toContain(filmB.id)
    expect(idsOf((await api().get('/api/films').set(b.auth)).body)).not.toContain(filmA.id)
    expect(idsOf((await api().get('/api/discover/filmmakers').set(a.auth)).body)).not.toContain(b.id)
    expect((await api().get(`/api/films/${filmA.id}/reviews`).set(a.auth)).body).toEqual([])
    expect((await api().get(`/api/films/${filmA.id}/reviews`)).body).toHaveLength(1)
    const fromBen = (n: any) => n.fromUser?.id === b.id
    expect((await api().get('/api/notifications').set(a.auth)).body.filter(fromBen)).toEqual([])

    for (const [from, to, film] of [[a, b, filmB], [b, a, filmA]] as const) {
      await api().post(`/api/cima/request/${to.id}`).set(from.auth).expect(403)
      await api().post(`/api/films/${film.id}/review`).set(from.auth).send({ body: 'hello' }).expect(404)
      await api().get(`/api/films/${film.id}`).set(from.auth).expect(404)
      await api().post(`/api/films/${film.id}/rate`).set(from.auth).send({ rating: 1 }).expect(404)
      await api().post(`/api/films/${film.id}/vote`).set(from.auth).expect(404)
      await api().put(`/api/films/${film.id}/save`).set(from.auth).expect(404)
      expect((await api().get(`/api/films/${film.id}/reviews`).set(from.auth)).body).toEqual([])
      expect((await api().get(`/api/users/${to.id}/films`).set(from.auth)).body).toEqual([])
    }
    // Everyone else still sees both.
    await api().get(`/api/films/${filmA.id}`).expect(200)
    expect((await sql('SELECT 1 FROM ratings WHERE film_id = $1', [filmA.id]))).toHaveLength(0)
    expect((await api().get('/api/notifications').set(a.auth)).body.filter(fromBen)).toEqual([])

    // The person who blocked can still open the profile, to unblock. The other can't.
    expect((await api().get(`/api/users/${b.id}`).set(a.auth)).body.isBlocked).toBe(true)
    await api().get(`/api/users/${a.id}`).set(b.auth).expect(404)
    expect(idsOf((await api().get('/api/discover/filmmakers').set(b.auth)).body)).not.toContain(a.id)
    expect((await api().get('/api/users/me/blocks').set(a.auth)).body).toMatchObject([{ id: b.id, name: 'Ben' }])

    await api().delete(`/api/users/${b.id}/block`).set(a.auth).expect(200)
    await api().post(`/api/cima/request/${a.id}`).set(b.auth).expect(201)
    await api().get(`/api/films/${filmA.id}`).set(b.auth).expect(200)
  })
})
