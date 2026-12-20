/** Blocking: shared checks used by notes, call sheets and film lists. */
import { query } from '../db'
import { AppError } from './errors'

/**
 * SQL that is true unless `viewer` has blocked `owner`. Both arguments are
 * SQL expressions written in our own code ($1, f.uploader_id), never user input.
 */
export const notBlockedSql = (viewer: string, owner: string) =>
  `NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = ${viewer} AND b.blocked_id = ${owner})`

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
