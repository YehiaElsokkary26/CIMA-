// The order of the wall: what you make and like first, then what others like.
import { beforeEach, describe, expect, it } from 'vitest'
import { api, filmmaker, makeFilm, sql, viewer, wipe, type TestUser } from './helpers'

beforeEach(wipe)

const titles = (res: { body: { title: string }[] }) => res.body.map((f) => f.title)
const forYou = async (who?: TestUser) => {
  const req = api().get('/api/films?sort=foryou')
  return titles(await (who ? req.set(who.auth) : req))
}
const save = (who: TestUser, filmId: string) => api().put(`/api/films/${filmId}/save`).set(who.auth)

/** Several strangers who save the same film. */
const like = async (filmId: string, times: number) => {
  for (let i = 0; i < times; i++) await save(await viewer(`Fan ${i}`), filmId)
}

describe('the wall for a visitor', () => {
  it('puts the most liked film first, even when it is older', async () => {
    const hana = await filmmaker()
    const loved = await makeFilm(hana, { title: 'Loved' })
    await makeFilm(hana, { title: 'Newer' })
    await like(loved.id, 3)
    expect(await forYou()).toEqual(['Loved', 'Newer'])
  })
})

describe('the wall for someone signed in', () => {
  const setUp = async () => {
    const maker = await filmmaker('Maker')
    const other = await filmmaker('Other')
    const horror = await makeFilm(maker, { title: 'Horror', genre: ['Horror'] })
    const comedy = await makeFilm(other, { title: 'Comedy', genre: ['Comedy'] })
    // The comedy is the crowd favourite.
    await like(comedy.id, 6)
    return { maker, other, horror, comedy }
  }

  it('leads with films like the ones you made', async () => {
    await setUp()
    const me = await filmmaker('Me')
    await makeFilm(me, { title: 'Mine', genre: ['Horror'] })
    const order = await forYou(me)
    expect(order.indexOf('Horror')).toBeLessThan(order.indexOf('Comedy'))
  })

  it('leads with films like the ones you saved', async () => {
    const { maker } = await setUp()
    const me = await viewer()
    const seen = await makeFilm(maker, { title: 'Saved', genre: ['Horror'] })
    await save(me, seen.id)
    const order = await forYou(me)
    expect(order.indexOf('Horror')).toBeLessThan(order.indexOf('Comedy'))
  })

  it('learns from your favourite genres before you have liked anything', async () => {
    await setUp()
    const me = await viewer()
    await sql(`UPDATE profiles SET favorite_genres = ARRAY['horror'] WHERE id = $1`, [me.id])
    expect((await forYou(me))[0]).toBe('Horror')
  })

  it('does not push your own films to the front just for being yours', async () => {
    await setUp()
    const me = await filmmaker('Me')
    await makeFilm(me, { title: 'Mine', genre: ['Western'] })
    expect((await forYou(me))[0]).toBe('Comedy')
  })

  it('keeps pages in one order', async () => {
    const hana = await filmmaker()
    for (let i = 0; i < 7; i++) await makeFilm(hana, { title: `F${i}` })
    const me = await viewer()
    const all = await forYou(me)
    const pages = [
      ...titles(await api().get('/api/films?sort=foryou&limit=4').set(me.auth)),
      ...titles(await api().get('/api/films?sort=foryou&limit=4&offset=4').set(me.auth)),
    ]
    expect(pages).toEqual(all)
    expect(new Set(all).size).toBe(7)
  })
})

describe('Explore', () => {
  it('shows a well-liked film first far more often than not', async () => {
    const hana = await filmmaker()
    const loved = await makeFilm(hana, { title: 'Loved' })
    for (const title of ['B', 'C', 'D']) await makeFilm(hana, { title })
    await like(loved.id, 8)
    let first = 0
    for (let seed = 0; seed < 20; seed++) {
      if (titles(await api().get(`/api/films?sort=mix&seed=s${seed}`))[0] === 'Loved') first++
    }
    // Pure chance would be about 5 of 20.
    expect(first).toBeGreaterThan(10)
  })
})
