/**
 * Shared film queries. Every endpoint that returns films goes through
 * listFilms / getFilm so the API always returns the same shape
 * (votes this week, laurels, weekKey, uploader).
 */
import { query } from '../db'
import { notBlockedSql } from './moderation'
import { POPULARITY_SQL, TASTE_CTE, tasteSql } from './ranking'

/** Monday of the current voting week, in UTC (the same week the app shows). */
export const VOTE_WEEK_SQL = `date_trunc('week', now() AT TIME ZONE 'UTC')::date`

/**
 * True for a film released as a trailer with no full film yet. It takes notes,
 * but no stars. Columns are films' own, so use it where `films` or `f` is in scope.
 */
export const trailerOnlySql = (films = 'films') => `(${films}.video_url IS NULL AND ${films}.trailer_url IS NOT NULL)`

const FILM_SELECT = `
  SELECT f.*,
         p.name        AS uploader_name,
         p.role        AS uploader_account_role,
         p.school      AS uploader_school,
         p.bio         AS uploader_bio,
         p.avatar_url  AS uploader_avatar,
         p.created_at  AS uploader_created_at,
         to_char(f.created_at AT TIME ZONE 'UTC', 'IYYY-"W"IW') AS week_key,
         r.avg_rating, r.rating_count, v.votes, ff.laurels, ff.is_film_of_the_week
  FROM   films f
  JOIN   profiles p ON p.id = f.uploader_id
  -- Each count is taken on its own (one index lookup per film). Joining the
  -- tables together first multiplied rows: 30 ratings x 1,500 votes = 45,000.
  LEFT   JOIN LATERAL (
           SELECT ROUND(AVG(rating)::numeric, 1)::float AS avg_rating, COUNT(*)::int AS rating_count
           FROM ratings WHERE film_id = f.id) r ON true
  LEFT   JOIN LATERAL (
           SELECT COUNT(*)::int AS votes
           FROM votes WHERE film_id = f.id AND week_start = ${VOTE_WEEK_SQL}) v ON true
  LEFT   JOIN LATERAL (
           SELECT COUNT(*)::int AS laurels, BOOL_OR(week_start = ${VOTE_WEEK_SQL}) AS is_film_of_the_week
           FROM featured_films WHERE film_id = f.id) ff ON true
`

export function mapFilm(f: any) {
  if (!f) return null
  return {
    id:              f.id,
    title:           f.title,
    description:     f.description ?? undefined,
    thumbnailUrl:    f.thumbnail_url ?? undefined,
    videoUrl:        f.video_url ?? undefined,
    trailerUrl:      f.trailer_url ?? undefined,
    logline:         f.logline ?? undefined,
    trailerOnly:     !!f.trailer_url && !f.video_url,
    aspectRatio:     f.aspect_ratio ?? undefined,
    uploaderRole:    f.uploader_role ?? undefined,
    clipStart:       f.clip_start_sec ?? undefined,
    looks:           f.look_tags ?? [],
    shotNote:        f.shot_note ?? undefined,
    genre:           f.genre ?? [],
    runtime:         f.runtime_min ?? undefined,
    year:            f.release_year ?? undefined,
    rating:          f.avg_rating ?? undefined,
    ratingCount:     f.rating_count ?? 0,
    votes:           f.votes ?? 0,
    laurels:         f.laurels ?? 0,
    isFilmOfTheWeek: !!f.is_film_of_the_week,
    weekKey:         f.week_key ?? undefined,
    uploaderId:      f.uploader_id,
    uploader: f.uploader_name !== undefined && f.uploader_name !== null ? {
      id:        f.uploader_id,
      name:      f.uploader_name,
      role:      f.uploader_account_role,
      school:    f.uploader_school ?? undefined,
      bio:       f.uploader_bio ?? undefined,
      avatarUrl: f.uploader_avatar ?? undefined,
      email:     '',
      createdAt: f.uploader_created_at,
    } : undefined,
    createdAt: f.created_at,
  }
}

export type FilmSort = 'newest' | 'top' | 'discussed' | 'votes' | 'mix' | 'foryou'

export interface ListFilmsOptions {
  genre?: string
  sort?: FilmSort
  uploaderId?: string
  savedBy?: string
  /** Only films on this board, newest addition first. The caller checks whose board it is. */
  boardId?: string
  /** Who is looking: films are left out when either person blocked the other. */
  viewerId?: string
  /** Search title, logline, genre and filmmaker name. */
  q?: string
  /** Only films released in the current voting week (UTC). */
  thisWeek?: boolean
  /** Only films tagged with this look (see looks.ts). */
  look?: string
  /** Only films entered in this festival event. */
  eventId?: string
  /** Only films that have a trailer. */
  hasTrailer?: boolean
  /** For sort 'mix': the same seed gives the same order, so pages line up. */
  seed?: string
  limit?: number
  offset?: number
}

/** Never send more than this many films in one response. */
export const MAX_PAGE = 100

export async function listFilms(opts: ListFilmsOptions = {}) {
  const where: string[] = ['p.suspended_at IS NULL']
  const params: unknown[] = []
  const add = (value: unknown) => {
    params.push(value)
    return `$${params.length}`
  }
  if (opts.genre) where.push(`${add(opts.genre)} = ANY(f.genre)`)
  if (opts.uploaderId) where.push(`f.uploader_id = ${add(opts.uploaderId)}`)
  if (opts.viewerId) where.push(notBlockedSql(add(opts.viewerId), 'f.uploader_id'))
  if (opts.thisWeek) where.push(`(f.created_at AT TIME ZONE 'UTC')::date >= ${VOTE_WEEK_SQL}`)
  if (opts.look) where.push(`${add(opts.look)} = ANY(f.look_tags)`)
  if (opts.hasTrailer) where.push('f.trailer_url IS NOT NULL')
  if (opts.eventId) where.push(`EXISTS (SELECT 1 FROM event_films ef WHERE ef.film_id = f.id AND ef.event_id = ${add(opts.eventId)})`)
  if (opts.q) {
    // Escape LIKE wildcards so "100%" is searched literally.
    const like = add(`%${opts.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
    where.push(`(f.title ILIKE ${like} OR f.logline ILIKE ${like} OR f.description ILIKE ${like} OR p.name ILIKE ${like} OR p.school ILIKE ${like}
                 OR EXISTS (SELECT 1 FROM unnest(f.genre) g WHERE g ILIKE ${like}))`)
  }
  const savedRef = opts.savedBy ? add(opts.savedBy) : ''

  // The wall and Explore lean towards what the person looking makes and likes.
  const sort = savedRef || opts.boardId ? 'newest' : opts.sort ?? 'newest'
  const me = opts.viewerId && (sort === 'foryou' || sort === 'mix') ? add(opts.viewerId) : ''
  const taste = me ? tasteSql(me) : '0'

  let sql = (me ? TASTE_CTE(me) : '') + FILM_SELECT
  // A watchlist: only films this person saved, most recently saved first.
  if (savedRef) sql += ` JOIN saved_films s ON s.film_id = f.id AND s.user_id = ${savedRef}`
  if (opts.boardId) sql += ` JOIN board_films bf ON bf.film_id = f.id AND bf.board_id = ${add(opts.boardId)}`
  sql += ` WHERE ${where.join(' AND ')}`

  // f.id last keeps the order stable, so pages never repeat or skip a film.
  const order: Record<FilmSort, string> = {
    newest:    'f.created_at DESC',
    top:       'avg_rating DESC NULLS LAST, f.created_at DESC',
    discussed: 'rating_count DESC, f.created_at DESC',
    votes:     'votes DESC, f.created_at DESC',
    mix:       '',
    foryou:    '',
  }
  // Explore's mix: mostly chance, with a lift for films that have a trailer, are
  // new, are still unseen, are well liked, or suit the person looking.
  if (sort === 'mix') {
    order.mix = `(
        ('x' || substr(md5(f.id::text || ${add(opts.seed ?? '')}), 1, 8))::bit(32)::bigint / 4294967296.0
        + CASE WHEN f.trailer_url IS NOT NULL THEN 0.6 ELSE 0 END
        + 0.4 * exp(-GREATEST(0, now()::date - f.created_at::date) / 14.0)
        + 0.3 / (1 + COALESCE(r.rating_count, 0) + COALESCE(v.votes, 0))
        + 1.5 * ${POPULARITY_SQL}
        + ${taste}
      ) DESC`
  }
  // The wall: taste counts for most, then likes, then how new the film is.
  if (sort === 'foryou') {
    order.foryou = `(
        3.0 * ${taste}
        + 2.0 * ${POPULARITY_SQL}
        + 0.5 * exp(-GREATEST(0, now()::date - f.created_at::date) / 14.0)
      ) DESC, f.created_at DESC`
  }
  sql += savedRef ? ' ORDER BY s.created_at DESC' : opts.boardId ? ' ORDER BY bf.created_at DESC' : ` ORDER BY ${order[sort] || order.newest}`
  sql += ', f.id'

  const limit = Math.min(Math.max(1, Math.floor(opts.limit ?? MAX_PAGE)), MAX_PAGE)
  const offset = Math.max(0, Math.floor(opts.offset ?? 0))
  sql += ` LIMIT ${add(limit)} OFFSET ${add(offset)}`

  const result = await query(sql, params)
  return result.rows.map(mapFilm)
}

/** Earlier Films of the Week, newest first (this week's winner is GET /featured/week). */
export async function listPastWinners(viewerId?: string, limit = 52) {
  const params: unknown[] = [limit]
  const notBlocked = viewerId ? `AND ${notBlockedSql(`$${params.push(viewerId)}`, 'f.uploader_id')}` : ''
  // The week shown is the one the film held the title; its votes came the week before.
  const won = await query<{ film_id: string; week_key: string; winning_votes: number }>(
    `SELECT ff.film_id, to_char(ff.week_start, 'IYYY-"W"IW') AS week_key,
            (SELECT COUNT(*)::int FROM votes v WHERE v.film_id = ff.film_id AND v.week_start = ff.week_start - 7) AS winning_votes
     FROM   featured_films ff
     JOIN   films f    ON f.id = ff.film_id
     JOIN   profiles p ON p.id = f.uploader_id AND p.suspended_at IS NULL
     WHERE  ff.week_start < ${VOTE_WEEK_SQL} ${notBlocked}
     ORDER  BY ff.week_start DESC
     LIMIT  $1`,
    params
  )
  if (!won.rowCount) return []
  const films = await query(`${FILM_SELECT} WHERE f.id = ANY($1)`, [[...new Set(won.rows.map((w) => w.film_id))]])
  const byId = new Map(films.rows.map((f: any) => [f.id, mapFilm(f)]))
  return won.rows.flatMap((w) => {
    const film = byId.get(w.film_id)
    return film ? [{ weekKey: w.week_key, winningVotes: w.winning_votes, film }] : []
  })
}

/**
 * One film. Films by suspended accounts, or by someone who blocked the viewer
 * (or whom the viewer blocked), are hidden unless includeHidden (admins).
 */
export async function getFilm(id: string, { includeHidden = false, viewerId }: { includeHidden?: boolean; viewerId?: string } = {}) {
  const params: unknown[] = [id]
  let where = 'f.id = $1'
  if (!includeHidden) {
    where += ' AND p.suspended_at IS NULL'
    if (viewerId) where += ` AND ${notBlockedSql(`$${params.push(viewerId)}`, 'f.uploader_id')}`
  }
  const result = await query(`${FILM_SELECT} WHERE ${where}`, params)
  return mapFilm(result.rows[0] ?? null)
}

/**
 * Film of the week = the most-voted film of the previous voting week.
 * The winner is written to featured_films the first time anyone asks for it
 * this week, so it stays fixed for the whole week and earns a laurel.
 * Ties go to the film that got its first vote earliest.
 */
export async function getOrPickFilmOfTheWeek(): Promise<string | null> {
  const existing = await query<{ film_id: string }>(
    `SELECT film_id FROM featured_films WHERE week_start = ${VOTE_WEEK_SQL} LIMIT 1`
  )
  if (existing.rowCount) return existing.rows[0].film_id

  const winner = await query<{ film_id: string }>(
    `SELECT v.film_id
     FROM   votes v
     JOIN   films f    ON f.id = v.film_id
     JOIN   profiles p ON p.id = f.uploader_id AND p.suspended_at IS NULL
     WHERE  v.week_start = ${VOTE_WEEK_SQL} - 7
     GROUP  BY v.film_id
     ORDER  BY COUNT(*) DESC, MIN(v.created_at) ASC
     LIMIT  1`
  )
  if (!winner.rowCount) return null

  const filmId = winner.rows[0].film_id
  await query(
    `INSERT INTO featured_films (film_id, week_start)
     VALUES ($1, ${VOTE_WEEK_SQL})
     ON CONFLICT (week_start) DO NOTHING`,
    [filmId]
  )
  // Another request may have inserted first; read back whatever won.
  const final = await query<{ film_id: string }>(
    `SELECT film_id FROM featured_films WHERE week_start = ${VOTE_WEEK_SQL} LIMIT 1`
  )
  return final.rows[0]?.film_id ?? filmId
}
