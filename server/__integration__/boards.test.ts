// Boards: named collections of saved films, private to their owner.
import { beforeEach, describe, expect, it } from 'vitest'
import { api, asRole, filmmaker, makeFilm, sql, viewer, wipe, type TestUser } from './helpers'

beforeEach(wipe)

const titles = (res: { body: { title: string }[] }) => res.body.map((f) => f.title)
const saved = async (who: TestUser) => titles(await api().get('/api/films/saved').set(who.auth))

const newBoard = async (who: TestUser, name: string, filmId?: string) => {
  const res = await api().post('/api/boards').set(who.auth).send({ name, filmId })
  expect(res.status).toBe(201)
  return res.body as { id: string; name: string }
}

const setUp = async () => {
  const hana = await filmmaker()
  const omar = await viewer()
  const film = await makeFilm(hana, { title: 'Harbour' })
  return { hana, omar, film }
}

describe('a board', () => {
  it('takes a film, which is then saved too', async () => {
    const { omar, film } = await setUp()
    const board = await newBoard(omar, 'Night shots')
    expect((await api().put(`/api/boards/${board.id}/films/${film.id}`).set(omar.auth)).status).toBe(200)
    // Adding it twice changes nothing.
    expect((await api().put(`/api/boards/${board.id}/films/${film.id}`).set(omar.auth)).status).toBe(200)

    const open = await api().get(`/api/boards/${board.id}`).set(omar.auth)
    expect(open.body.name).toBe('Night shots')
    expect(titles({ body: open.body.films })).toEqual(['Harbour'])
    expect(await saved(omar)).toEqual(['Harbour'])
  })

  it('can be made with its first film', async () => {
    const { omar, film } = await setUp()
    await newBoard(omar, 'Night shots', film.id)
    expect(await saved(omar)).toEqual(['Harbour'])
    const list = await api().get(`/api/boards?filmId=${film.id}`).set(omar.auth)
    expect(list.body).toEqual([expect.objectContaining({ name: 'Night shots', films: 1, has: true })])
  })

  it('says which boards do not have the film yet', async () => {
    const { omar, film } = await setUp()
    await newBoard(omar, 'Empty one')
    const list = await api().get(`/api/boards?filmId=${film.id}`).set(omar.auth)
    expect(list.body).toEqual([expect.objectContaining({ name: 'Empty one', films: 0, has: false, covers: [] })])
  })

  it('loses a film that is unsaved', async () => {
    const { omar, film } = await setUp()
    const board = await newBoard(omar, 'Night shots', film.id)
    await api().delete(`/api/films/${film.id}/save`).set(omar.auth)
    expect((await api().get(`/api/boards/${board.id}`).set(omar.auth)).body.films).toEqual([])
  })

  it('keeps a film saved when it is taken off, or when the board is deleted', async () => {
    const { omar, film } = await setUp()
    const board = await newBoard(omar, 'Night shots', film.id)
    await api().delete(`/api/boards/${board.id}/films/${film.id}`).set(omar.auth)
    expect((await api().get(`/api/boards/${board.id}`).set(omar.auth)).body.films).toEqual([])
    expect(await saved(omar)).toEqual(['Harbour'])

    await api().put(`/api/boards/${board.id}/films/${film.id}`).set(omar.auth)
    expect((await api().delete(`/api/boards/${board.id}`).set(omar.auth)).status).toBe(200)
    expect((await api().get('/api/boards').set(omar.auth)).body).toEqual([])
    expect(await saved(omar)).toEqual(['Harbour'])
  })

  it('refuses a second board of the same name, whatever the capitals', async () => {
    const { omar } = await setUp()
    await newBoard(omar, 'Night shots')
    const again = await api().post('/api/boards').set(omar.auth).send({ name: '  night SHOTS ' })
    expect(again.status).toBe(409)
    expect(again.body.code).toBe('BOARD_EXISTS')
  })

  it.each([['', 'no name'], ['x'.repeat(61), 'a name over 60 characters']])('refuses %#: %s', async (name) => {
    const { omar } = await setUp()
    const res = await api().post('/api/boards').set(omar.auth).send({ name })
    expect(res.status).toBe(422)
    expect(res.body.errors.name).toBeTruthy()
  })

  it('is invisible to everyone else', async () => {
    const { hana, omar, film } = await setUp()
    const board = await newBoard(omar, 'Private', film.id)
    expect((await api().get(`/api/boards/${board.id}`).set(hana.auth)).status).toBe(404)
    expect((await api().put(`/api/boards/${board.id}/films/${film.id}`).set(hana.auth)).status).toBe(404)
    expect((await api().delete(`/api/boards/${board.id}/films/${film.id}`).set(hana.auth)).status).toBe(404)
    expect((await api().delete(`/api/boards/${board.id}`).set(hana.auth)).status).toBe(404)
    expect((await api().get('/api/boards').set(hana.auth)).body).toEqual([])
    expect((await api().get('/api/boards')).status).toBe(401)
    // A refused add must not leave the film in the stranger's saved list.
    expect(await saved(hana)).toEqual([])
  })

  it('hides films by someone you blocked', async () => {
    const { hana, omar, film } = await setUp()
    const board = await newBoard(omar, 'Night shots', film.id)
    await sql('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [omar.id, hana.id])
    expect((await api().get(`/api/boards/${board.id}`).set(omar.auth)).body.films).toEqual([])
    expect((await api().get('/api/boards').set(omar.auth)).body[0].films).toBe(0)
  })

  it('cannot be read straight from the database by a browser', async () => {
    const { omar } = await setUp()
    await newBoard(omar, 'Night shots')
    await expect(asRole('authenticated', omar.id, 'SELECT * FROM public.boards')).rejects.toThrow(/permission denied/)
    await expect(asRole('authenticated', omar.id, 'SELECT * FROM public.board_films')).rejects.toThrow(/permission denied/)
  })
})
