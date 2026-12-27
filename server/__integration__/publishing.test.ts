// Sprint 2: trailer-only films, loglines, watching signed out, 18+ and rights ticks.
import { beforeEach, describe, expect, it } from 'vitest'
import { LEGAL_VERSION } from '../lib/consent'
import { api, asRole, fileUrl, filmmaker, makeFilm, newUser, sql, upload, viewer, wipe, type TestUser } from './helpers'

beforeEach(wipe)

const trailerOf = (owner: TestUser, name = 'teaser.mp4') => fileUrl(owner, 'trailers', name)

/** A film with a trailer and no full film. */
const makeTrailerOnly = (owner: TestUser, body: Record<string, unknown> = {}) =>
  makeFilm(owner, { videoUrl: undefined, trailerUrl: trailerOf(owner), ...body })

const release = async (owner: TestUser, body: Record<string, unknown>) => {
  await upload(fileUrl(owner), trailerOf(owner))
  return api().post('/api/films').set(owner.auth)
    .send({ title: 'The Tram', genre: ['Drama'], logline: 'A driver misses the last stop.', rights: true, videoUrl: fileUrl(owner), ...body })
}

describe('releasing a film', () => {
  it('keeps the logline and says the film is not trailer-only', async () => {
    const hana = await filmmaker()
    const res = await release(hana, { logline: '  A baker hides letters in bread.  ' })
    expect(res.status).toBe(201)
    expect(res.body.logline).toBe('A baker hides letters in bread.')
    expect(res.body.trailerOnly).toBe(false)
  })

  it('accepts a trailer on its own and marks it trailer-only', async () => {
    const hana = await filmmaker()
    const res = await release(hana, { videoUrl: undefined, trailerUrl: trailerOf(hana) })
    expect(res.status).toBe(201)
    expect(res.body.trailerOnly).toBe(true)
    expect(res.body.videoUrl).toBeUndefined()
  })

  it.each([
    ['neither a film nor a trailer', { videoUrl: undefined }, 'videoUrl'],
    ['no logline', { logline: undefined }, 'logline'],
    ['a logline over 200 characters', { logline: 'x'.repeat(201) }, 'logline'],
    ['the rights box not ticked', { rights: false }, 'rights'],
    ['no rights box at all', { rights: undefined }, 'rights'],
  ])('refuses %s', async (_what, body, field) => {
    const hana = await filmmaker()
    const res = await release(hana, body)
    expect(res.status).toBe(422)
    expect(res.body.errors[field as string]).toBeTruthy()
    expect(await sql('SELECT 1 FROM films')).toHaveLength(0)
  })

  it.each([
    [0, 'Runtime is in whole minutes. Leave it blank if the film is under a minute.'],
    [601, 'Runtime can be up to 600 minutes.'],
  ])('says what is wrong with a runtime of %d in plain words', async (runtime, message) => {
    const hana = await filmmaker()
    const res = await release(hana, { runtime })
    expect(res.status).toBe(422)
    expect(res.body.errors.runtime).toEqual([message])
  })

  it('records when the maker confirmed the rights', async () => {
    const hana = await filmmaker()
    const film = (await release(hana, {})).body
    const [row] = await sql('SELECT rights_confirmed_at FROM films WHERE id = $1', [film.id])
    expect(row.rights_confirmed_at).not.toBeNull()
    expect(await sql(`SELECT version FROM legal_consents WHERE user_id = $1 AND document = 'uploader'`, [hana.id]))
      .toEqual([{ version: LEGAL_VERSION }])
  })

  it('finds a film by its logline', async () => {
    const hana = await filmmaker()
    await makeFilm(hana, { logline: 'Two sisters sell their father’s taxi.' })
    const found = await api().get('/api/films?q=taxi')
    expect(found.body).toHaveLength(1)
  })
})

describe('a trailer-only film', () => {
  it('takes notes but no stars', async () => {
    const hana = await filmmaker()
    const omar = await viewer()
    const film = await makeTrailerOnly(hana)

    const rate = await api().post(`/api/films/${film.id}/rate`).set(omar.auth).send({ rating: 5 })
    expect(rate.status).toBe(409)
    expect(rate.body.code).toBe('TRAILER_ONLY')

    const note = await api().post(`/api/films/${film.id}/review`).set(omar.auth).send({ body: 'That door shot', rating: 5 })
    expect(note.status).toBe(201)
    expect(note.body.rating).toBeNull()
    expect(note.body.onTrailer).toBe(true)

    const edited = await api().patch(`/api/films/${film.id}/reviews/${note.body.id}`).set(omar.auth).send({ body: 'That door!', rating: 4 })
    expect(edited.body.rating).toBeNull()
    expect(await sql('SELECT 1 FROM ratings')).toHaveLength(0)
  })

  it('can be voted for this week', async () => {
    const hana = await filmmaker()
    const omar = await viewer()
    const film = await makeTrailerOnly(hana)
    expect((await api().post(`/api/films/${film.id}/vote`).set(omar.auth)).status).toBe(201)
  })

  it('cannot swap or remove its trailer', async () => {
    const hana = await filmmaker()
    const film = await makeTrailerOnly(hana)
    await upload(trailerOf(hana, 'other.mp4'))
    for (const trailerUrl of [null, trailerOf(hana, 'other.mp4')]) {
      const res = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ trailerUrl })
      expect(res.status).toBe(409)
      expect(res.body.code).toBe('TRAILER_LOCKED')
    }
    const same = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ trailerUrl: trailerOf(hana), title: 'New title' })
    expect(same.status).toBe(200)
  })

  it('gets the full film once, keeping notes marked as written on the trailer', async () => {
    const hana = await filmmaker()
    const omar = await viewer()
    const film = await makeTrailerOnly(hana)
    await api().post(`/api/films/${film.id}/review`).set(omar.auth).send({ body: 'On the teaser' }).expect(201)

    await upload(fileUrl(hana), fileUrl(hana, 'films', 'second.mp4'))
    const unticked = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ videoUrl: fileUrl(hana) })
    expect(unticked.status).toBe(422)

    const added = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ videoUrl: fileUrl(hana), rights: true })
    expect(added.status).toBe(200)
    expect(added.body.trailerOnly).toBe(false)
    expect(added.body.videoUrl).toBe(fileUrl(hana))

    const again = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ videoUrl: fileUrl(hana, 'films', 'second.mp4'), rights: true })
    expect(again.status).toBe(409)
    expect(again.body.code).toBe('FILM_ALREADY_UP')

    await api().post(`/api/films/${film.id}/review`).set(omar.auth).send({ body: 'On the film' }).expect(201)
    const notes = (await api().get(`/api/films/${film.id}/reviews`)).body
    expect(Object.fromEntries(notes.map((n: any) => [n.body, n.onTrailer]))).toEqual({ 'On the teaser': true, 'On the film': false })
    await api().post(`/api/films/${film.id}/rate`).set(omar.auth).send({ rating: 4 }).expect(200)
  })

  it('only takes a full film the maker uploaded', async () => {
    const hana = await filmmaker()
    const karim = await filmmaker('Karim')
    const film = await makeTrailerOnly(hana)
    await upload(fileUrl(karim))
    const res = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ videoUrl: fileUrl(karim), rights: true })
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('NOT_YOUR_FILE')
  })
})

describe('watching without an account', () => {
  it('shows the film, its notes, the maker and their films, without private details', async () => {
    const hana = await filmmaker()
    const omar = await viewer()
    const film = await makeFilm(hana)
    await api().post(`/api/films/${film.id}/review`).set(omar.auth).send({ body: 'Lovely' }).expect(201)

    expect((await api().get(`/api/films/${film.id}`)).status).toBe(200)
    expect((await api().get(`/api/films/${film.id}/reviews`)).body).toHaveLength(1)
    const maker = await api().get(`/api/users/${hana.id}`)
    expect(maker.status).toBe(200)
    expect(maker.body.email).toBeUndefined()
    expect(maker.body.needsConsent).toBeUndefined()
    expect(JSON.stringify([maker.body, film])).not.toContain(hana.email)
  })

  it('still cannot write anything', async () => {
    const hana = await filmmaker()
    const film = await makeFilm(hana)
    expect((await api().post(`/api/films/${film.id}/vote`)).status).toBe(401)
    expect((await api().post(`/api/films/${film.id}/rate`).send({ rating: 5 })).status).toBe(401)
    expect((await api().post(`/api/films/${film.id}/review`).send({ body: 'Hello' })).status).toBe(401)
    expect((await api().put(`/api/films/${film.id}/save`)).status).toBe(401)
    expect((await api().post('/api/users/me/consents').send({ age: true, terms: true, transfer: true })).status).toBe(401)
  })
})

describe('18+ and terms', () => {
  const unticked = () => newUser({ name: 'New Person', role: 'viewer' }, undefined, { consented: false })

  it('asks a new account, and lets it look but not write', async () => {
    const hana = await filmmaker()
    const film = await makeFilm(hana)
    const nour = await unticked()

    const me = await api().get(`/api/users/${nour.id}`).set(nour.auth)
    expect(me.body.needsConsent).toBe(true)
    expect((await api().get(`/api/films/${film.id}`).set(nour.auth)).status).toBe(200)

    const vote = await api().post(`/api/films/${film.id}/vote`).set(nour.auth)
    expect(vote.status).toBe(403)
    expect(vote.body.code).toBe('CONSENT_NEEDED')
    expect((await api().post('/api/users/me/role').set(nour.auth).send({ role: 'filmmaker' })).status).toBe(403)
  })

  it('records each agreement once all boxes are ticked', async () => {
    const nour = await unticked()
    const missing = await api().post('/api/users/me/consents').set(nour.auth).send({ age: true, terms: true, transfer: false })
    expect(missing.status).toBe(422)

    for (let i = 0; i < 2; i++) {
      await api().post('/api/users/me/consents').set(nour.auth).send({ age: true, terms: true, transfer: true }).expect(200)
    }
    const rows = await sql('SELECT document, version FROM legal_consents WHERE user_id = $1 ORDER BY document', [nour.id])
    expect(rows).toEqual(['age', 'privacy', 'rules', 'terms', 'transfer'].map((document) => ({ document, version: LEGAL_VERSION })))
    expect((await api().get(`/api/users/${nour.id}`).set(nour.auth)).body.needsConsent).toBe(false)
    expect((await api().post('/api/users/me/role').set(nour.auth).send({ role: 'filmmaker' })).status).toBe(200)
  })

  it('counts boxes already ticked on the sign-up form', async () => {
    const nour = await newUser({ name: 'Nour', role: 'viewer', accepted_version: LEGAL_VERSION }, undefined, { consented: false })
    expect((await api().get(`/api/users/${nour.id}`).set(nour.auth)).body.needsConsent).toBe(false)
    expect(await sql('SELECT 1 FROM legal_consents WHERE user_id = $1', [nour.id])).toHaveLength(5)
  })

  it('asks again when the wording has changed since sign-up', async () => {
    const nour = await newUser({ name: 'Nour', role: 'viewer', accepted_version: '2000-01-01' }, undefined, { consented: false })
    expect((await api().get(`/api/users/${nour.id}`).set(nour.auth)).body.needsConsent).toBe(true)
  })

  it('still lets someone delete their account without agreeing', async () => {
    const nour = await unticked()
    expect((await api().delete('/api/users/me').set(nour.auth).send({ confirm: 'DELETE' })).status).toBe(200)
  })

  it('keeps the consent table closed to browsers', async () => {
    const hana = await filmmaker()
    await expect(asRole('authenticated', hana.id, 'SELECT * FROM public.legal_consents')).rejects.toThrow(/permission denied/)
  })
})
