/** Blocking: shared checks used by notes, call sheets and film lists. */
import { query } from '../db'
import { AppError } from './errors'

/**
 * SQL that is true unless either person has blocked the other. Both arguments are
 * SQL expressions written in our own code ($1, f.uploader_id), never user input.
 */
export const notBlockedSql = (viewer: string, owner: string) =>
  `NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ${viewer} AND b.blocked_id = ${owner})
                                               OR (b.blocker_id = ${owner} AND b.blocked_id = ${viewer}))`

/**
 * SQL that is true when `viewer` may use a row of `films`: its maker isn't
 * suspended and neither person has blocked the other.
 */
export const filmOpenSql = (viewer: string) =>
  `EXISTS (SELECT 1 FROM profiles fp WHERE fp.id = films.uploader_id AND fp.suspended_at IS NULL)
   AND ${notBlockedSql(viewer, 'films.uploader_id')}`

/** Stops contact between two people when either one has blocked the other. */
export async function assertNotBlocked(a: string, b: string) {
  const r = await query(
    `SELECT 1 FROM blocks
     WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1) LIMIT 1`,
    [a, b]
  )
  // Deliberately vague: it must not reveal who blocked whom.
  if (r.rowCount) throw new AppError('You can’t contact this person', 403, 'CONTACT_BLOCKED')
}
