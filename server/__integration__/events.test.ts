import { describe, it, expect, beforeAll } from 'vitest'
import { api, sql, asRole, filmmaker, viewer, newUser, makeFilm, wipe } from './helpers'

// Festival events: an admin sets one up, people vote once per award, and the
// winners show when voting closes.

const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString()

async function admin() {
  const a = await viewer('Admin')
  await sql('UPDATE profiles SET is_admin = true WHERE id = $1', [a.id])
  return a
}

/** An open event with two awards and one film each from two filmmakers. */
async function festival(body: Record<string, unknown> = {}) {
  const boss = await admin()
  const [one, two] = await Promise.all([filmmaker('One'), filmmaker('Two')])
  const a = await makeFilm(one, { title: 'First Film' })
  const b = await makeFilm(two, { title: 'Second Film' })
  const made = await api().post('/api/admin/events').set(boss.auth).send({
    name: 'Winter Festival', startsAt: hours(-1), endsAt: hours(48),
    categories: ['Best film', 'Best director'], filmIds: [a.id, b.id], ...body,
  })
  expect(made.status).toBe(201)
  const event = (await api().get(`/api/events/${made.body.id}`)).body
  return { boss, one, two, a, b, event, bestFilm: event.categories[0]?.id, bestDirector: event.categories[1]?.id }
}

const vote = (who: { auth: { Authorization: string } }, eventId: string, categoryId: string, filmId: string) =>
  api().put(`/api/events/${eventId}/categories/${categoryId}/vote`).set(who.auth).send({ filmId })

const close = (eventId: string) =>
  sql(`UPDATE events SET starts_at = now() - interval '2 days', ends_at = now() - interval '1 minute' WHERE id = $1`, [eventId])

beforeAll(async () => {
  await wipe()
  await sql('TRUNCATE public.events CASCADE')
})

describe('setting up an event', () => {
  it('is for admins only', async () => {
    const fm = await filmmaker()
    await api().post('/api/admin/events').set(fm.auth).send({}).expect(404)
    await api().post('/api/admin/events').send({}).expect(401)
  })

  it('needs a name, an end after the start, at least one award and two films', async () => {
    const { boss, a } = await festival()
    const res = await api().post('/api/admin/events').set(boss.auth)
      .send({ name: '', startsAt: hours(2), endsAt: hours(1), categories: [], filmIds: [a.id] })
    expect(res.status).toBe(422)
    expect(Object.keys(res.body.errors).sort()).toEqual(['categories', 'endsAt', 'filmIds', 'name'])
  })

  it('refuses a film that does not exist, and saves nothing', async () => {
    const { boss, a } = await festival()
    const before = await sql('SELECT count(*)::int AS n FROM events')
    await api().post('/api/admin/events').set(boss.auth).send({
      name: 'Ghost', startsAt: hours(-1), endsAt: hours(1), categories: ['Best film'],
      filmIds: [a.id, '99999999-9999-4999-8999-999999999999'],
    }).expect(404)
    expect(await sql('SELECT count(*)::int AS n FROM events')).toEqual(before)
  })

  it('shows awards in order, the films, and an open status, to anyone', async () => {
    const { event } = await festival()
    expect(event.status).toBe('open')
    expect(event.categories.map((c: any) => c.name)).toEqual(['Best film', 'Best director'])
    expect(event.films.map((f: any) => f.title).sort()).toEqual(['First Film', 'Second Film'])
    expect(event.results).toBeUndefined()
    const list = (await api().get('/api/events').expect(200)).body
    expect(list.find((e: any) => e.id === event.id)).toMatchObject({ name: 'Winter Festival', status: 'open', filmCount: 2 })
  })

  it('can be removed by an admin, votes and all', async () => {
    const { boss, event, bestFilm, a } = await festival()
    await vote(await viewer(), event.id, bestFilm, a.id).expect(200)
    await api().delete(`/api/admin/events/${event.id}`).set(boss.auth).expect(200)
    await api().get(`/api/events/${event.id}`).expect(404)
    expect(await sql('SELECT 1 FROM event_votes WHERE event_id = $1', [event.id])).toEqual([])
  })
})

describe('voting', () => {
  it('takes one vote per award, which can be changed while voting is open', async () => {
    const { event, bestFilm, bestDirector, a, b } = await festival()
    const v = await viewer()
    await vote(v, event.id, bestFilm, a.id).expect(200)
    await vote(v, event.id, bestFilm, b.id).expect(200)
    await vote(v, event.id, bestDirector, a.id).expect(200)
    const mine = (await api().get(`/api/events/${event.id}`).set(v.auth)).body.myVotes
    expect(mine).toEqual({ [bestFilm]: b.id, [bestDirector]: a.id })
    expect(await sql('SELECT 1 FROM event_votes WHERE user_id = $1', [v.id])).toHaveLength(2)
  })

  it('refuses your own film, a film not in the event, and an unknown award', async () => {
    const { event, bestFilm, one, a } = await festival()
    const outsider = await makeFilm(await filmmaker('Outsider'))
    const v = await viewer()
    expect((await vote(one, event.id, bestFilm, a.id)).body.code).toBe('OWN_FILM')
    await vote(v, event.id, bestFilm, outsider.id).expect(404)
    await vote(v, event.id, '99999999-9999-4999-8999-999999999999', a.id).expect(404)
  })

  it('needs a signed-in, confirmed account more than a day old', async () => {
    const { event, bestFilm, a } = await festival()
    await api().put(`/api/events/${event.id}/categories/${bestFilm}/vote`).send({ filmId: a.id }).expect(401)
    const fresh = await newUser({ name: 'Fresh' }, undefined, { ageHours: 1 })
    const unconfirmed = await newUser({ name: 'Unconfirmed' }, undefined, { confirmed: false })
    expect((await vote(fresh, event.id, bestFilm, a.id)).body.code).toBe('ACCOUNT_TOO_NEW')
    expect((await vote(unconfirmed, event.id, bestFilm, a.id)).body.code).toBe('EMAIL_NOT_CONFIRMED')
  })

  it('is closed before the start and after the end', async () => {
    const soon = await festival({ startsAt: hours(5), endsAt: hours(10) })
    expect(soon.event.status).toBe('upcoming')
    const v = await viewer()
    expect((await vote(v, soon.event.id, soon.bestFilm, soon.a.id)).body.code).toBe('VOTING_CLOSED')
    const done = await festival()
    await close(done.event.id)
    expect((await vote(v, done.event.id, done.bestFilm, done.a.id)).body.code).toBe('VOTING_CLOSED')
  })
})

describe('results', () => {
  it('appear only after voting closes, with ties shown and suspended voters not counted', async () => {
    const { event, bestFilm, bestDirector, a, b } = await festival()
    const [v1, v2, v3, cheat] = await Promise.all([viewer(), viewer(), viewer(), viewer()])
    await vote(v1, event.id, bestFilm, a.id).expect(200)
    await vote(v2, event.id, bestFilm, a.id).expect(200)
    await vote(v3, event.id, bestFilm, b.id).expect(200)
    await vote(cheat, event.id, bestFilm, b.id).expect(200)
    await vote(v1, event.id, bestDirector, a.id).expect(200)
    await vote(v2, event.id, bestDirector, b.id).expect(200)
    await sql('UPDATE profiles SET suspended_at = now() WHERE id = $1', [cheat.id])
    expect((await api().get(`/api/events/${event.id}`)).body.results).toBeUndefined()

    await close(event.id)
    const done = (await api().get(`/api/events/${event.id}`)).body
    expect(done.status).toBe('closed')
    expect(done.results[bestFilm]).toEqual([{ filmId: a.id, votes: 2 }])
    expect(done.results[bestDirector].map((r: any) => r.filmId).sort()).toEqual([a.id, b.id].sort())
  })

  it('the browser cannot read or write the voting tables itself', async () => {
    const v = await viewer()
    for (const table of ['events', 'event_categories', 'event_films', 'event_votes']) {
      await expect(asRole('authenticated', v.id, `SELECT * FROM public.${table}`)).rejects.toMatchObject({ code: '42501' })
    }
  })
})
