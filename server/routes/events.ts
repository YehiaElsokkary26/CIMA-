/**
 * Festival events.
 *   /api/events        anyone reads; signed-in people vote, once per award
 *   /api/admin/events  admins set events up and remove them (mounted on adminRouter)
 */
import { Router, Response, NextFunction } from 'express'
import { query, transaction } from '../db'
import { authMiddleware, optionalAuth, AuthRequest } from '../middleware/auth'
import { validate, validUuid, createEventSchema, eventVoteSchema } from '../lib/validators'
import { AppError, notFound } from '../lib/errors'
import { listFilms } from '../lib/films'
import { filmOpenSql } from '../lib/moderation'
import { assertCanVote } from '../lib/voting'
import { perPerson } from '../lib/limits'

const voteLimit = perPerson(120, 10, 'That’s a lot of voting at once. Try again in a few minutes.')

const EVENT_SELECT = `
  SELECT e.id, e.name, e.tagline, e.starts_at, e.ends_at,
         CASE WHEN now() < e.starts_at THEN 'upcoming' WHEN now() >= e.ends_at THEN 'closed' ELSE 'open' END AS status,
         (SELECT COUNT(*)::int FROM event_films ef
            JOIN films f ON f.id = ef.film_id
            JOIN profiles p ON p.id = f.uploader_id AND p.suspended_at IS NULL
           WHERE ef.event_id = e.id) AS film_count
  FROM   events e`

const mapEvent = (e: any) => ({
  id: e.id,
  name: e.name,
  tagline: e.tagline ?? undefined,
  startsAt: e.starts_at,
  endsAt: e.ends_at,
  status: e.status as 'upcoming' | 'open' | 'closed',
  filmCount: e.film_count,
})

/** The films with the most votes for each award (more than one means a tie). */
async function winners(eventId: string) {
  const r = await query<{ category_id: string; film_id: string; votes: number }>(
    `SELECT category_id, film_id, votes FROM (
       SELECT v.category_id, v.film_id, COUNT(*)::int AS votes,
              RANK() OVER (PARTITION BY v.category_id ORDER BY COUNT(*) DESC) AS place
       FROM   event_votes v
       JOIN   profiles voter ON voter.id = v.user_id AND voter.suspended_at IS NULL
       JOIN   films f ON f.id = v.film_id
       JOIN   profiles maker ON maker.id = f.uploader_id AND maker.suspended_at IS NULL
       WHERE  v.event_id = $1
       GROUP  BY v.category_id, v.film_id
     ) ranked WHERE place = 1 ORDER BY film_id`,
    [eventId]
  )
  return r.rows
}

const router = Router()

router.get('/', async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const r = await query(`${EVENT_SELECT} ORDER BY e.starts_at DESC LIMIT 50`)
    res.json(r.rows.map(mapEvent))
  } catch (err) { next(err) }
})

router.get('/:id', validUuid('id'), optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id as string
    const found = await query(`${EVENT_SELECT} WHERE e.id = $1`, [id])
    if (!found.rowCount) throw notFound('Event')
    const event = mapEvent(found.rows[0])

    const [categories, films, mine] = await Promise.all([
      query<{ id: string; name: string }>('SELECT id, name FROM event_categories WHERE event_id = $1 ORDER BY position', [id]),
      listFilms({ eventId: id, viewerId: req.userId }),
      req.userId
        ? query<{ category_id: string; film_id: string }>('SELECT category_id, film_id FROM event_votes WHERE event_id = $1 AND user_id = $2', [id, req.userId])
        : null,
    ])

    // Nobody sees how the vote is going until it closes.
    let results: Record<string, Array<{ filmId: string; votes: number }>> | undefined
    if (event.status === 'closed') {
      const visible = new Set(films.map((f) => f!.id))
      results = Object.fromEntries(categories.rows.map((c) => [c.id, [] as Array<{ filmId: string; votes: number }>]))
      for (const w of await winners(id)) {
        if (visible.has(w.film_id)) results[w.category_id].push({ filmId: w.film_id, votes: w.votes })
      }
    }

    res.json({
      ...event,
      categories: categories.rows,
      films,
      myVotes: Object.fromEntries((mine?.rows ?? []).map((v) => [v.category_id, v.film_id])),
      results,
    })
  } catch (err) { next(err) }
})

router.put('/:id/categories/:categoryId/vote', validUuid('id', 'categoryId'), authMiddleware, validate(eventVoteSchema), voteLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { id, categoryId } = req.params as { id: string; categoryId: string }
    const { filmId } = req.body as { filmId: string }
    const found = await query<{ open: boolean }>(
      `SELECT now() >= e.starts_at AND now() < e.ends_at AS open
       FROM   events e JOIN event_categories c ON c.event_id = e.id
       WHERE  e.id = $1 AND c.id = $2`,
      [id, categoryId]
    )
    if (!found.rowCount) throw notFound('Award')
    const film = await query<{ uploader_id: string }>(
      `SELECT films.uploader_id FROM event_films ef JOIN films ON films.id = ef.film_id
       WHERE  ef.event_id = $1 AND films.id = $2 AND ${filmOpenSql('$3')}`,
      [id, filmId, req.userId]
    )
    if (!film.rowCount) throw notFound('Film')
    if (film.rows[0].uploader_id === req.userId) throw new AppError('You can’t vote for your own film', 403, 'OWN_FILM')
    if (!found.rows[0].open) throw new AppError('Voting isn’t open for this event', 409, 'VOTING_CLOSED')
    assertCanVote(req)

    await query(
      `INSERT INTO event_votes (category_id, user_id, event_id, film_id) VALUES ($1,$2,$3,$4)
       ON CONFLICT (category_id, user_id) DO UPDATE SET film_id = EXCLUDED.film_id, created_at = now()`,
      [categoryId, req.userId, id, filmId]
    )
    res.json({ ok: true })
  } catch (err) { next(err) }
})

export default router

// ---- admin (mounted on adminRouter, which already checks who is asking) ------
export const adminEvents = Router()

adminEvents.post('/', validate(createEventSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { name, tagline, startsAt, endsAt, categories, filmIds } = req.body
    const found = await query('SELECT 1 FROM films WHERE id = ANY($1::uuid[])', [filmIds])
    if (found.rowCount !== filmIds.length) throw notFound('Film')

    const id = await transaction(async (client) => {
      const made = await client.query(
        `INSERT INTO events (name, tagline, starts_at, ends_at, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [name, tagline || null, startsAt, endsAt, req.userId]
      )
      const eventId = made.rows[0].id as string
      await client.query(
        `INSERT INTO event_categories (event_id, name, position)
         SELECT $1, c.name, c.position FROM unnest($2::text[]) WITH ORDINALITY AS c(name, position)`,
        [eventId, categories]
      )
      await client.query('INSERT INTO event_films (event_id, film_id) SELECT $1, unnest($2::uuid[])', [eventId, filmIds])
      return eventId
    })
    res.status(201).json({ id })
  } catch (err) { next(err) }
})

adminEvents.delete('/:id', validUuid('id'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const r = await query('DELETE FROM events WHERE id = $1', [req.params.id])
    if (!r.rowCount) throw notFound('Event')
    res.json({ ok: true })
  } catch (err) { next(err) }
})
