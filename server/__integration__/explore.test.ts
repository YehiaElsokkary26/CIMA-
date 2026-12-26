import { beforeEach, describe, expect, it } from 'vitest'
import { api, fileUrl, filmmaker, makeFilm, sql, upload, viewer, wipe, type TestUser } from './helpers'
import { storage } from './setup'

const WEEK = `date_trunc('week', now() AT TIME ZONE 'UTC')::date`
const trailer = (u: TestUser, name = 'trailer.mp4') => fileUrl(u, 'trailers', name)
const titles = (res: { body: Array<{ title: string }> }) => res.body.map((f) => f.title)

let hana: TestUser
beforeEach(async () => {
  await wipe()
  hana = await filmmaker()
})

describe('clip details on a film', () => {
  it('saves the clip start, looks and shooting note', async () => {
    const film = await makeFilm(hana, { trailerUrl: trailer(hana), clipStart: 12, looks: ['Handheld', 'Low light', 'Handheld'], shotNote: ' One lamp, one lens. ' })
    expect(film).toMatchObject({ clipStart: 12, looks: ['Handheld', 'Low light'], shotNote: 'One lamp, one lens.' })
  })

  it('works without any of them, and ignores a clip start with no trailer', async () => {
    const film = await makeFilm(hana, { clipStart: 12 })
    expect(film.looks).toEqual([])
    expect(film.clipStart).toBeUndefined()
    expect(film.shotNote).toBeUndefined()
  })

  it.each([
    ['an unknown look', { looks: ['Shiny'] }],
    ['too many looks', { looks: ['Low light', 'Natural light', 'Handheld', 'One take', 'Neon', 'Drone'] }],
    ['a long note', { shotNote: 'x'.repeat(141) }],
    ['a negative start', { clipStart: -1 }],
  ])('refuses %s', async (_name, body) => {
    const res = await api().post('/api/films').set(hana.auth).send({ title: 'X', genre: ['Drama'], logline: 'One line.', rights: true, videoUrl: fileUrl(hana), ...body })
    expect(res.status).toBe(422)
  })
})

describe('changing a trailer after release', () => {
  it('replaces the trailer, restarts the clip and deletes the old file', async () => {
    storage.put('trailers', `${hana.id}/trailer.mp4`)
    storage.put('trailers', `${hana.id}/new.mp4`)
    const film = await makeFilm(hana, { trailerUrl: trailer(hana), clipStart: 9 })
    await upload(trailer(hana, 'new.mp4'))
    const res = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ trailerUrl: trailer(hana, 'new.mp4') })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ trailerUrl: trailer(hana, 'new.mp4'), clipStart: 0 })
    expect(storage.files.get('trailers')?.has(`${hana.id}/trailer.mp4`)).toBe(false)
    expect(storage.files.get('trailers')?.has(`${hana.id}/new.mp4`)).toBe(true)
  })

  it('removes the trailer with null, and leaves it alone when not mentioned', async () => {
    const film = await makeFilm(hana, { trailerUrl: trailer(hana), clipStart: 9, looks: ['Neon'], shotNote: 'Note' })
    const kept = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ title: 'Renamed' })
    expect(kept.body).toMatchObject({ title: 'Renamed', trailerUrl: trailer(hana), clipStart: 9, looks: ['Neon'], shotNote: 'Note' })
    const gone = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ trailerUrl: null, looks: [], shotNote: '' })
    expect(gone.body.trailerUrl).toBeUndefined()
    expect(gone.body.clipStart).toBeUndefined()
    expect(gone.body.looks).toEqual([])
    expect(gone.body.shotNote).toBeUndefined()
  })

  it('refuses someone else’s file and someone else’s film', async () => {
    const other = await filmmaker('Omar')
    const film = await makeFilm(hana)
    const theirs = await api().patch(`/api/films/${film.id}`).set(hana.auth).send({ trailerUrl: trailer(other) })
    expect(theirs.status).toBe(422)
    expect(theirs.body.code).toBe('NOT_YOUR_FILE')
    const notMine = await api().patch(`/api/films/${film.id}`).set(other.auth).send({ trailerUrl: trailer(other) })
    expect(notMine.status).toBe(403)
  })
})

describe('the Explore feed', () => {
  it('filters by look and by having a trailer', async () => {
    await makeFilm(hana, { title: 'A', trailerUrl: trailer(hana), looks: ['Neon'] })
    await makeFilm(hana, { title: 'B', looks: ['Neon', 'Drone'] })
    await makeFilm(hana, { title: 'C' })
    expect(titles(await api().get('/api/films?look=Neon')).sort()).toEqual(['A', 'B'])
    expect(titles(await api().get('/api/films?trailer=1'))).toEqual(['A'])
    expect(titles(await api().get(`/api/films?look=${encodeURIComponent("Neon' OR 1=1")}`))).toEqual([])
  })

  it('keeps one order per seed, so pages never repeat or skip a film', async () => {
    for (let i = 0; i < 12; i++) await makeFilm(hana, { title: `F${i}` })
    const all = titles(await api().get('/api/films?sort=mix&seed=abc'))
    const paged = [
      ...titles(await api().get('/api/films?sort=mix&seed=abc&limit=5')),
      ...titles(await api().get('/api/films?sort=mix&seed=abc&limit=5&offset=5')),
      ...titles(await api().get('/api/films?sort=mix&seed=abc&limit=5&offset=10')),
    ]
    expect(paged).toEqual(all)
    expect(new Set(all).size).toBe(12)
    expect(titles(await api().get('/api/films?sort=mix&seed=xyz'))).not.toEqual(all)
  })

  it('leaves out blocked and suspended filmmakers', async () => {
    const other = await filmmaker('Omar')
    const me = await viewer()
    await makeFilm(hana, { title: 'Blocked' })
    await makeFilm(other, { title: 'Suspended' })
    await sql('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [me.id, hana.id])
    await sql('UPDATE profiles SET suspended_at = now() WHERE id = $1', [other.id])
    expect(titles(await api().get('/api/films?sort=mix&seed=a').set(me.auth))).toEqual([])
  })
})

describe('past winners', () => {
  it('lists earlier weeks newest first with their votes, not this week’s', async () => {
    const [a, b, c] = [await makeFilm(hana, { title: 'A' }), await makeFilm(hana, { title: 'B' }), await makeFilm(hana, { title: 'C' })]
    const fan = await viewer()
    await sql(`INSERT INTO featured_films (film_id, week_start) VALUES ($1, ${WEEK}), ($2, ${WEEK} - 7), ($3, ${WEEK} - 14), ($2, ${WEEK} - 21)`, [a.id, b.id, c.id])
    await sql(`INSERT INTO votes (film_id, user_id, week_start) VALUES ($1, $2, ${WEEK} - 14)`, [b.id, fan.id])
    const res = await api().get('/api/films/winners').set(fan.auth)
    expect(res.status).toBe(200)
    expect(res.body.map((w: any) => [w.film.title, w.winningVotes])).toEqual([['B', 1], ['C', 0], ['B', 0]])
    expect(res.body[0].weekKey).toMatch(/^\d{4}-W\d{2}$/)
    await sql('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [fan.id, hana.id])
    expect((await api().get('/api/films/winners').set(fan.auth)).body).toEqual([])
    expect((await api().get('/api/films/winners')).body).toHaveLength(3)
  })
})
