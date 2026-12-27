/**
 * Boards: a person's own named collections of saved films. Everything here is
 * private: someone else's board is "not found".
 */
import { Router, Response, NextFunction } from 'express'
import { query, transaction } from '../db'
import { authMiddleware, AuthRequest } from '../middleware/auth'
import { validate, validUuid, boardSchema, uuidParam } from '../lib/validators'
import { AppError, notFound } from '../lib/errors'
import { perPerson } from '../lib/limits'
import { listFilms } from '../lib/films'
import { filmOpenSql } from '../lib/moderation'

const router = Router()
const boardLimit = perPerson(200, 10, 'That’s a lot of changes to your boards. Try again in a few minutes.')
const BOARDS_PER_PERSON = 50

router.use(authMiddleware)

/** The board, only if it is yours. */
async function ownBoard(id: string, userId: string) {
  const r = await query<{ id: string; name: string }>('SELECT id, name FROM boards WHERE id = $1 AND user_id = $2', [id, userId])
  if (!r.rowCount) throw notFound('Board')
  return r.rows[0]
}

/** Saves the film and puts it on the board. Both are safe to repeat. */
async function addFilm(boardId: string, userId: string, filmId: string) {
  const film = await query(`SELECT id FROM films WHERE id = $1 AND ${filmOpenSql('$2')}`, [filmId, userId])
  if (!film.rowCount) throw notFound('Film')
  await transaction(async (client) => {
    await client.query('INSERT INTO saved_films (user_id, film_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, filmId])
    await client.query('INSERT INTO board_films (board_id, user_id, film_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [boardId, userId, filmId])
  })
}

// ---- GET /api/boards  (?filmId= also says which boards have that film) ------
router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  const asked = uuidParam.safeParse(req.query.filmId)
  try {
    const result = await query(
      `SELECT b.id, b.name, f.films, f.covers,
              EXISTS (SELECT 1 FROM board_films h WHERE h.board_id = b.id AND h.film_id = $2::uuid) AS has
       FROM   boards b
       -- Counts and covers follow what the board itself shows.
       CROSS  JOIN LATERAL (
                SELECT COUNT(*)::int AS films,
                       COALESCE((array_agg(films.thumbnail_url ORDER BY bf.created_at DESC)
                                 FILTER (WHERE films.thumbnail_url IS NOT NULL))[1:3], '{}') AS covers
                FROM   board_films bf JOIN films ON films.id = bf.film_id
                WHERE  bf.board_id = b.id AND ${filmOpenSql('$1::uuid')}) f
       WHERE  b.user_id = $1
       ORDER  BY b.created_at DESC, b.id`,
      [req.userId, asked.success ? asked.data : null]
    )
    res.json(result.rows)
  } catch (err) { next(err) }
})

// ---- POST /api/boards  { name, filmId? } -----------------------------------
router.post('/', validate(boardSchema), boardLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  const { name, filmId } = req.body
  try {
    const count = await query<{ c: number }>('SELECT COUNT(*)::int AS c FROM boards WHERE user_id = $1', [req.userId])
    if (count.rows[0].c >= BOARDS_PER_PERSON) {
      throw new AppError(`You’ve reached the limit of ${BOARDS_PER_PERSON} boards.`, 409, 'BOARD_LIMIT')
    }
    const made = await query<{ id: string }>(
      'INSERT INTO boards (user_id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id',
      [req.userId, name]
    )
    if (!made.rowCount) throw new AppError('You already have a board with that name.', 409, 'BOARD_EXISTS')
    if (filmId) await addFilm(made.rows[0].id, req.userId!, filmId)
    res.status(201).json({ id: made.rows[0].id, name })
  } catch (err) { next(err) }
})

// ---- GET / DELETE /api/boards/:id ------------------------------------------
router.get('/:id', validUuid('id'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const board = await ownBoard(req.params.id as string, req.userId!)
    res.json({ ...board, films: await listFilms({ boardId: board.id, viewerId: req.userId }) })
  } catch (err) { next(err) }
})

router.delete('/:id', validUuid('id'), boardLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const gone = await query('DELETE FROM boards WHERE id = $1 AND user_id = $2', [req.params.id, req.userId])
    if (!gone.rowCount) throw notFound('Board')
    res.json({ ok: true })
  } catch (err) { next(err) }
})

// ---- PUT / DELETE /api/boards/:id/films/:filmId ----------------------------
router.put('/:id/films/:filmId', validUuid('id', 'filmId'), boardLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const board = await ownBoard(req.params.id as string, req.userId!)
    await addFilm(board.id, req.userId!, req.params.filmId as string)
    res.json({ onBoard: true })
  } catch (err) { next(err) }
})

// Taking a film off a board leaves it saved.
router.delete('/:id/films/:filmId', validUuid('id', 'filmId'), boardLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const board = await ownBoard(req.params.id as string, req.userId!)
    await query('DELETE FROM board_films WHERE board_id = $1 AND film_id = $2', [board.id, req.params.filmId])
    res.json({ onBoard: false })
  } catch (err) { next(err) }
})

export default router
