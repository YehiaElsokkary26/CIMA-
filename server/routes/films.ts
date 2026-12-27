import { Router, Response, NextFunction } from 'express'
import { query, transaction } from '../db'
import { authMiddleware, optionalAuth, AuthRequest } from '../middleware/auth'
import { isFilmmaker } from '../middleware/role'
import { validate, validUuid, rateFilmSchema, addReviewSchema, createFilmSchema, updateFilmSchema, updateReviewSchema } from '../lib/validators'
import { isOwnFile, isUploaded, removeOwnedFiles } from '../lib/storage'
import { notFound, AppError } from '../lib/errors'
import { perPerson } from '../lib/limits'
import { createNotification } from '../lib/notify'
import { filmOpenSql, notBlockedSql } from '../lib/moderation'
import { assertCanVote } from '../lib/voting'
import { VOTE_WEEK_SQL, getFilm, getOrPickFilmOfTheWeek, listFilms, listPastWinners, trailerOnlySql, type FilmSort } from '../lib/films'
import { recordConsents } from '../lib/consent'

const router = Router()

const filmLimit = perPerson(20, 60, 'You’ve released a lot of films in the last hour. Take a break and try again later.')
const noteLimit = perPerson(30, 10, 'That’s a lot of notes at once. Try again in a few minutes.')
const ratingLimit = perPerson(120, 10, 'That’s a lot of ratings at once. Try again in a few minutes.')
const saveLimit = perPerson(120, 10, 'That’s a lot of saving at once. Try again in a few minutes.')
const FILMS_PER_PERSON = 50

// Stars are one per person per film. is_new is true only the first time.
const SAVE_RATING = `
  INSERT INTO ratings (film_id, user_id, rating) VALUES ($1,$2,$3)
  ON CONFLICT (film_id, user_id) DO UPDATE SET rating = $3, updated_at = NOW()
  RETURNING (xmax = 0) AS is_new`

// Binary files (video/thumbnail/trailer) are uploaded straight from the
// browser to Supabase Storage. This router only ever receives their URLs.

// ---- GET /api/films/featured/week  (before /:id) ----------------------------
// Film of the week = last week's most-voted film. 404 until there is one.
router.get('/featured/week', optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const filmId = await getOrPickFilmOfTheWeek()
    if (!filmId) throw new AppError('No film of the week yet', 404, 'NO_WINNER')
    const film = await getFilm(filmId, { viewerId: req.userId })
    if (!film) throw new AppError('No film of the week yet', 404, 'NO_WINNER')
    // `votes` counts this week; the win was decided by last week's votes,
    // so report those, plus the next two films from the same ballot.
    const ballot = await query<{ id: string; title: string; votes: number }>(
      `SELECT f.id, f.title, COUNT(*)::int AS votes
       FROM   votes v JOIN films f ON f.id = v.film_id
       JOIN   profiles p ON p.id = f.uploader_id AND p.suspended_at IS NULL
       WHERE  v.week_start = ${VOTE_WEEK_SQL} - 7 AND ${notBlockedSql('$1::uuid', 'f.uploader_id')}
       GROUP  BY f.id, f.title
       ORDER  BY COUNT(*) DESC, MIN(v.created_at) ASC
       LIMIT  3`,
      [req.userId ?? null]
    )
    const winningVotes = ballot.rows.find((r) => r.id === filmId)?.votes ?? 0
    const runnerUps = ballot.rows.filter((r) => r.id !== filmId).slice(0, 2)
    res.json({ ...film, winningVotes, runnerUps })
  } catch (err) { next(err) }
})

// ---- GET /api/films/winners  (earlier winners, newest first; before /:id) ---
router.get('/winners', optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    res.json(await listPastWinners(req.userId))
  } catch (err) { next(err) }
})

// ---- GET /api/films/votes/mine  (before /:id) -------------------------------
router.get('/votes/mine', authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      `SELECT film_id FROM votes WHERE user_id = $1 AND week_start = ${VOTE_WEEK_SQL}`,
      [req.userId]
    )
    res.json({ filmId: result.rows[0]?.film_id ?? null })
  } catch (err) { next(err) }
})

// ---- GET /api/films/saved  (your watchlist; before /:id) --------------------
router.get('/saved', authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    res.json(await listFilms({ savedBy: req.userId, viewerId: req.userId }))
  } catch (err) { next(err) }
})

// ---- GET /api/films ---------------------------------------------------------
// Query: genre, sort (newest | top | discussed | votes | mix | foryou), q (search),
// week=current (this week's ballot), look (a look tag), trailer=1 (only films
// with one), seed (keeps a 'mix' in the same order from page to page), limit (1-100, default 100), offset.
// Always a plain array; a page shorter than `limit` is the last one.
const SORTS: FilmSort[] = ['newest', 'top', 'discussed', 'votes', 'mix', 'foryou']
router.get('/', optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  const str = (k: string, max: number) => (typeof req.query[k] === 'string' ? (req.query[k] as string).trim().slice(0, max) : '')
  const num = (k: string) => {
    const n = Number(req.query[k])
    return Number.isFinite(n) ? n : undefined
  }
  const sort = SORTS.includes(req.query.sort as FilmSort) ? (req.query.sort as FilmSort) : 'newest'
  try {
    res.json(await listFilms({
      genre: str('genre', 50) || undefined,
      sort,
      q: str('q', 100) || undefined,
      viewerId: req.userId,
      thisWeek: req.query.week === 'current',
      look: str('look', 50) || undefined,
      hasTrailer: req.query.trailer === '1',
      seed: str('seed', 40),
      limit: num('limit'),
      offset: num('offset'),
    }))
  } catch (err) { next(err) }
})

// ---- GET /api/films/:id -----------------------------------------------------
router.get('/:id', validUuid('id'), optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const film = await getFilm(req.params.id as string, { includeHidden: req.isAdmin, viewerId: req.userId })
    if (!film) throw notFound('Film')
    // Signed-in viewers also get their own stars and whether they saved it.
    let myRating: number | undefined
    let isSaved: boolean | undefined
    if (req.userId) {
      const mine = await query<{ rating: number | null; saved: boolean }>(
        `SELECT (SELECT rating FROM ratings WHERE film_id = $1 AND user_id = $2) AS rating,
                EXISTS (SELECT 1 FROM saved_films WHERE film_id = $1 AND user_id = $2) AS saved`,
        [film.id, req.userId]
      )
      myRating = mine.rows[0]?.rating ?? undefined
      isSaved = !!mine.rows[0]?.saved
    }
    res.json({ ...film, myRating, isSaved })
  } catch (err) { next(err) }
})

// ---- POST /api/films  (filmmakers only; body carries Storage URLs) ----------
router.post('/', authMiddleware, isFilmmaker, validate(createFilmSchema), filmLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  const { title, logline, description, genre, runtime, year, thumbnailUrl, videoUrl, trailerUrl, clipStart, looks, shotNote, aspectRatio, uploaderRole } = req.body
  try {
    // Only files this person uploaded here, never a link to another site or
    // someone else's film.
    const errors: Record<string, string[]> = {}
    if (videoUrl && !isOwnFile(videoUrl, 'films', req.userId!)) errors.videoUrl = ['Upload the video to Klaket first.']
    if (thumbnailUrl && !isOwnFile(thumbnailUrl, 'thumbnails', req.userId!)) errors.thumbnailUrl = ['Upload the thumbnail to Klaket first.']
    if (trailerUrl && !isOwnFile(trailerUrl, 'trailers', req.userId!)) errors.trailerUrl = ['Upload the trailer to Klaket first.']
    if (Object.keys(errors).length) {
      res.status(422).json({ message: 'Validation error', code: 'NOT_YOUR_FILE', errors })
      return
    }
    const released = await query<{ c: number }>('SELECT COUNT(*)::int AS c FROM films WHERE uploader_id = $1', [req.userId])
    if ((released.rows[0]?.c ?? 0) >= FILMS_PER_PERSON) {
      throw new AppError(`You’ve reached the limit of ${FILMS_PER_PERSON} films. Delete one to release another.`, 409, 'FILM_LIMIT')
    }
    for (const [field, url] of Object.entries({ videoUrl, thumbnailUrl, trailerUrl })) {
      if (url && !(await isUploaded(url))) errors[field] = ['That file isn’t uploaded yet. Try the upload again.']
    }
    if (Object.keys(errors).length) {
      res.status(422).json({ message: 'Validation error', code: 'FILE_MISSING', errors })
      return
    }
    const result = await query(
      `INSERT INTO films (title, description, genre, runtime_min, release_year, uploader_id, video_url, thumbnail_url, trailer_url, aspect_ratio, uploader_role, clip_start_sec, look_tags, shot_note, logline, rights_confirmed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now())
       RETURNING id`,
      [
        title, description ?? null, genre, runtime ?? null, year ?? null, req.userId,
        videoUrl ?? null, thumbnailUrl ?? null, trailerUrl ?? null, aspectRatio ?? null, uploaderRole ?? null,
        trailerUrl ? clipStart ?? 0 : null, looks ?? [], shotNote || null, logline,
      ]
    )
    await recordConsents(req.userId!, ['uploader'])
    res.status(201).json(await getFilm(result.rows[0].id))
  } catch (err) { next(err) }
})

// ---- POST /api/films/:id/vote  (one vote per user per week) -----------------
router.post('/:id/vote', validUuid('id'), authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    // Each week's vote is between the films released that week (Monday to
    // Sunday, UTC), the same slate the Vote page shows.
    const filmRes = await query<{ open: boolean; uploader_id: string }>(
      `SELECT (created_at AT TIME ZONE 'UTC')::date >= ${VOTE_WEEK_SQL} AS open, uploader_id FROM films WHERE id = $1 AND ${filmOpenSql('$2')}`,
      [req.params.id, req.userId]
    )
    if (!filmRes.rowCount) throw notFound('Film')
    if (filmRes.rows[0].uploader_id === req.userId) {
      throw new AppError('You can’t vote for your own film', 403, 'OWN_FILM')
    }
    if (!filmRes.rows[0].open) {
      throw new AppError('Voting is only open for films released this week', 409, 'VOTING_CLOSED')
    }

    assertCanVote(req)

    const result = await query(
      `INSERT INTO votes (film_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, week_start) DO NOTHING
       RETURNING id`,
      [req.params.id, req.userId]
    )
    if (!result.rowCount) throw new AppError('You already voted for a film this week', 409, 'ALREADY_VOTED')

    const countRes = await query(
      `SELECT COUNT(*)::int AS c FROM votes WHERE film_id = $1 AND week_start = ${VOTE_WEEK_SQL}`,
      [req.params.id]
    )
    res.status(201).json({ ok: true, votes: countRes.rows[0].c })
  } catch (err) { next(err) }
})

// ---- PUT / DELETE /api/films/:id/save  (watchlist; both are safe to repeat) --
router.put('/:id/save', validUuid('id'), authMiddleware, saveLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const filmRes = await query(`SELECT id FROM films WHERE id = $1 AND ${filmOpenSql('$2')}`, [req.params.id, req.userId])
    if (!filmRes.rowCount) throw notFound('Film')
    await query(
      `INSERT INTO saved_films (user_id, film_id) VALUES ($1, $2)
       ON CONFLICT (user_id, film_id) DO NOTHING`,
      [req.userId, req.params.id]
    )
    res.json({ saved: true })
  } catch (err) { next(err) }
})

router.delete('/:id/save', validUuid('id'), authMiddleware, saveLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await query('DELETE FROM saved_films WHERE user_id = $1 AND film_id = $2', [req.userId, req.params.id])
    res.json({ saved: false })
  } catch (err) { next(err) }
})

// ---- POST /api/films/:id/rate -----------------------------------------------
router.post('/:id/rate', validUuid('id'), authMiddleware, validate(rateFilmSchema), ratingLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  const { rating } = req.body
  try {
    const filmRes = await query(`SELECT uploader_id, title, ${trailerOnlySql()} AS trailer_only FROM films WHERE id = $1 AND ${filmOpenSql('$2')}`, [req.params.id, req.userId])
    if (!filmRes.rowCount) throw notFound('Film')
    const film = filmRes.rows[0]
    if (film.uploader_id === req.userId) throw new AppError('You can’t rate your own film', 403, 'OWN_FILM')
    if (film.trailer_only) throw new AppError('Star ratings open when the full film is up.', 409, 'TRAILER_ONLY')

    const saved = await query<{ is_new: boolean }>(SAVE_RATING, [req.params.id, req.userId, rating])

    const fromRes = await query('SELECT name FROM profiles WHERE id = $1', [req.userId])
    const message = `${fromRes.rows[0]?.name ?? 'Someone'} rated "${film.title}" ${rating} star${rating !== 1 ? 's' : ''}`
    if (saved.rows[0]?.is_new) {
      await createNotification({
        userId: film.uploader_id, type: 'rating', message, fromUserId: req.userId, filmId: req.params.id as string,
      })
    } else {
      // Changed their mind: correct the notification if it's still unread, don't send another.
      await query(
        `UPDATE notifications SET message = $1
         WHERE user_id = $2 AND from_user_id = $3 AND film_id = $4 AND type = 'rating' AND is_read = FALSE`,
        [message, film.uploader_id, req.userId, req.params.id]
      )
    }

    res.json({ ok: true })
  } catch (err) { next(err) }
})

// ---- GET /api/films/:id/reviews ---------------------------------------------
router.get('/:id/reviews', validUuid('id'), optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      `SELECT rv.*,
              (${trailerOnlySql()} OR COALESCE(rv.created_at < films.film_added_at, false)) AS on_trailer,
              p.name       AS user_name,
              p.role       AS user_role,
              p.avatar_url AS user_avatar
       FROM   reviews rv
       JOIN   profiles p ON p.id = rv.user_id
       JOIN   films      ON films.id = rv.film_id AND ($3::boolean OR (${filmOpenSql('$2::uuid')}))
       WHERE  rv.film_id = $1 AND p.suspended_at IS NULL
         AND  ${notBlockedSql('$2::uuid', 'rv.user_id')}
       ORDER  BY rv.created_at DESC`,
      [req.params.id, req.userId ?? null, !!req.isAdmin]
    )
    res.json(result.rows.map((r) => ({
      id:        r.id,
      filmId:    r.film_id,
      userId:    r.user_id,
      rating:    r.rating,
      body:      r.body,
      createdAt: r.created_at,
      onTrailer: r.on_trailer,
      user: {
        id:        r.user_id,
        name:      r.user_name,
        role:      r.user_role,
        avatarUrl: r.user_avatar ?? undefined,
        email:     '',
        createdAt: '',
      },
    })))
  } catch (err) { next(err) }
})

// ---- POST /api/films/:id/review ---------------------------------------------
router.post('/:id/review', validUuid('id'), authMiddleware, validate(addReviewSchema), noteLimit, async (req: AuthRequest, res: Response, next: NextFunction) => {
  const { rating, body } = req.body
  try {
    const filmRes = await query(`SELECT uploader_id, title, ${trailerOnlySql()} AS trailer_only FROM films WHERE id = $1 AND ${filmOpenSql('$2')}`, [req.params.id, req.userId])
    if (!filmRes.rowCount) throw notFound('Film')
    const film = filmRes.rows[0]
    // Your own film, and a trailer, take your notes but not your stars.
    const stars: number | null = film.uploader_id === req.userId || film.trailer_only ? null : rating ?? null

    // The note and its stars are saved together or not at all.
    const rv = await transaction(async (client) => {
      // One note at a time per person, so a double click can't slip past the check.
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('note:' || $1))`, [req.userId])
      const same = await client.query(
        'SELECT 1 FROM reviews WHERE film_id = $1 AND user_id = $2 AND lower(body) = lower($3) LIMIT 1',
        [req.params.id, req.userId, body]
      )
      if (same.rowCount) throw new AppError('You already left that note on this film', 409, 'DUPLICATE_NOTE')
      const result = await client.query(
        `INSERT INTO reviews (film_id, user_id, rating, body)
         VALUES ($1,$2,$3,$4)
         RETURNING *`,
        [req.params.id, req.userId, stars, body]
      )
      // A note can come without stars; then your rating stays as it was.
      if (stars) await client.query(SAVE_RATING, [req.params.id, req.userId, stars])
      return result.rows[0]
    })

    if (film.uploader_id !== req.userId) {
      const fromRes = await query('SELECT name FROM profiles WHERE id = $1', [req.userId])
      await createNotification({
        userId:     film.uploader_id,
        type:       'review',
        message:    `${fromRes.rows[0]?.name ?? 'Someone'} left a note on "${film.title}"`,
        fromUserId: req.userId,
        filmId:     req.params.id as string,
      })
    }

    const userRes = await query('SELECT id, name, role, avatar_url FROM profiles WHERE id = $1', [req.userId])
    const u = userRes.rows[0]

    res.status(201).json({
      id: rv.id, filmId: rv.film_id, userId: rv.user_id,
      rating: rv.rating, body: rv.body, createdAt: rv.created_at, onTrailer: !!film.trailer_only,
      user: { id: u.id, name: u.name, role: u.role, avatarUrl: u.avatar_url ?? undefined, email: '', createdAt: '' },
    })
  } catch (err) { next(err) }
})

// ---- PATCH /api/films/:id  (uploader edits the details) ---------------------
router.patch('/:id', validUuid('id'), authMiddleware, validate(updateFilmSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  const { title, logline, description, genre, runtime, year, uploaderRole, videoUrl, trailerUrl, clipStart, looks, shotNote } = req.body
  try {
    const own = await query<{ uploader_id: string; video_url: string | null; trailer_url: string | null }>('SELECT uploader_id, video_url, trailer_url FROM films WHERE id = $1', [req.params.id])
    if (!own.rowCount) throw notFound('Film')
    if (own.rows[0].uploader_id !== req.userId) throw new AppError('Only the filmmaker can edit this film', 403, 'FORBIDDEN')
    const oldTrailer = own.rows[0].trailer_url
    const newTrailer = trailerUrl !== undefined && trailerUrl !== oldTrailer
    const newFilm = videoUrl !== undefined && videoUrl !== own.rows[0].video_url
    // What people voted on and wrote about can't be swapped under them.
    if (newTrailer && oldTrailer && !own.rows[0].video_url) {
      throw new AppError('This film is trailer-only, so its trailer stays as it is. Add the full film, or delete the post and upload again.', 409, 'TRAILER_LOCKED')
    }
    if (newFilm && own.rows[0].video_url) {
      throw new AppError('The film is already up and can’t be swapped.', 409, 'FILM_ALREADY_UP')
    }
    if (newFilm) {
      if (!isOwnFile(videoUrl, 'films', req.userId!)) {
        res.status(422).json({ message: 'Validation error', code: 'NOT_YOUR_FILE', errors: { videoUrl: ['Upload the video to Klaket first.'] } })
        return
      }
      if (!(await isUploaded(videoUrl))) {
        res.status(422).json({ message: 'Validation error', code: 'FILE_MISSING', errors: { videoUrl: ['That file isn’t uploaded yet. Try the upload again.'] } })
        return
      }
    }
    if (newTrailer && trailerUrl && !isOwnFile(trailerUrl, 'trailers', req.userId!)) {
      res.status(422).json({ message: 'Validation error', code: 'NOT_YOUR_FILE', errors: { trailerUrl: ['Upload the trailer to Klaket first.'] } })
      return
    }
    if (newTrailer && trailerUrl && !(await isUploaded(trailerUrl))) {
      res.status(422).json({ message: 'Validation error', code: 'FILE_MISSING', errors: { trailerUrl: ['That file isn’t uploaded yet. Try the upload again.'] } })
      return
    }

    // undefined = leave as is; null = clear (runtime, year and trailer only).
    // A new trailer starts from the beginning unless told otherwise.
    const changed = await query(
      `UPDATE films SET
         logline       = COALESCE($15, logline),
         video_url     = CASE WHEN $16::text IS NULL THEN video_url ELSE $16 END,
         film_added_at = CASE WHEN $16::text IS NULL OR trailer_url IS NULL THEN film_added_at ELSE NOW() END,
         rights_confirmed_at = CASE WHEN $16::text IS NULL THEN rights_confirmed_at ELSE NOW() END,
         title         = COALESCE($1, title),
         description   = CASE WHEN $2::text IS NULL THEN description ELSE NULLIF($2, '') END,
         genre         = COALESCE($3, genre),
         runtime_min   = CASE WHEN $4::boolean THEN $5::int ELSE runtime_min END,
         release_year  = CASE WHEN $6::boolean THEN $7::int ELSE release_year END,
         uploader_role = CASE WHEN $8::text IS NULL THEN uploader_role ELSE NULLIF($8, '') END,
         trailer_url   = CASE WHEN $10::boolean THEN $11::text ELSE trailer_url END,
         clip_start_sec = CASE WHEN (CASE WHEN $10::boolean THEN $11::text ELSE trailer_url END) IS NULL THEN NULL
                               WHEN $12::int IS NOT NULL THEN $12::int
                               WHEN $10::boolean THEN 0 ELSE clip_start_sec END,
         look_tags     = COALESCE($13::text[], look_tags),
         shot_note     = CASE WHEN $14::text IS NULL THEN shot_note ELSE NULLIF($14, '') END,
         updated_at    = NOW()
       WHERE id = $9 AND ($16::text IS NULL OR video_url IS NULL)`,
      [
        title ?? null, description ?? null, genre ?? null,
        runtime !== undefined, runtime ?? null,
        year !== undefined, year ?? null,
        uploaderRole ?? null, req.params.id,
        newTrailer, trailerUrl ?? null, clipStart ?? null, looks ?? null, shotNote ?? null,
        logline ?? null, newFilm ? videoUrl : null,
      ]
    )
    // Two "add the film" requests at once: only the first one lands.
    if (!changed.rowCount) throw new AppError('The film is already up and can’t be swapped.', 409, 'FILM_ALREADY_UP')
    if (newFilm) await recordConsents(req.userId!, ['uploader'])
    // The old file isn't used by anything now.
    if (newTrailer && oldTrailer) await removeOwnedFiles(req.userId!, [oldTrailer])
    res.json(await getFilm(req.params.id as string))
  } catch (err) { next(err) }
})

// ---- DELETE /api/films/:id  (uploader removes the film and its files) -------
router.delete('/:id', validUuid('id'), authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      `DELETE FROM films WHERE id = $1 AND uploader_id = $2
       RETURNING video_url, thumbnail_url, trailer_url`,
      [req.params.id, req.userId]
    )
    if (!result.rowCount) {
      const exists = await query('SELECT 1 FROM films WHERE id = $1', [req.params.id])
      if (exists.rowCount) throw new AppError('Only the filmmaker can delete this film', 403, 'FORBIDDEN')
      throw notFound('Film')
    }
    // Votes, ratings, notes and saves go with the row (ON DELETE CASCADE).
    const f = result.rows[0]
    const filesRemoved = await removeOwnedFiles(req.userId!, [f.video_url, f.thumbnail_url, f.trailer_url])
    res.json({ ok: true, filesRemoved })
  } catch (err) { next(err) }
})

// ---- PATCH / DELETE /api/films/:id/reviews/:reviewId  (author only) ---------
router.patch('/:id/reviews/:reviewId', validUuid('id', 'reviewId'), authMiddleware, validate(updateReviewSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  const { body, rating } = req.body
  try {
    const rv = await transaction(async (client) => {
      const result = await client.query(
        `UPDATE reviews SET
           body       = $1,
           rating     = CASE WHEN EXISTS (SELECT 1 FROM films WHERE id = $5 AND (uploader_id = $6 OR ${trailerOnlySql()})) THEN NULL
                             WHEN $2::boolean THEN $3::smallint ELSE rating END,
           updated_at = NOW()
         WHERE id = $4 AND film_id = $5 AND user_id = $6
         RETURNING id, film_id, user_id, rating, body, created_at`,
        [body, rating !== undefined, rating ?? null, req.params.reviewId, req.params.id, req.userId]
      )
      if (!result.rowCount) throw notFound('Note')
      if (rating && result.rows[0].rating) await client.query(SAVE_RATING, [req.params.id, req.userId, rating])
      return result.rows[0]
    })
    res.json({ id: rv.id, filmId: rv.film_id, userId: rv.user_id, rating: rv.rating, body: rv.body, createdAt: rv.created_at })
  } catch (err) { next(err) }
})

router.delete('/:id/reviews/:reviewId', validUuid('id', 'reviewId'), authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    // Your stars stay: they are a separate rating you can change on the film.
    const result = await query(
      'DELETE FROM reviews WHERE id = $1 AND film_id = $2 AND user_id = $3 RETURNING id',
      [req.params.reviewId, req.params.id, req.userId]
    )
    if (!result.rowCount) throw notFound('Note')
    res.json({ ok: true })
  } catch (err) { next(err) }
})

export default router
