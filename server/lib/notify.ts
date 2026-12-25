/**
 * Centralised notification creator.
 * Call this whenever an event should create a notification for a user.
 * It never throws: the vote, note or rating behind it is already saved, and
 * failing the request would only make people send it twice.
 */
import { query } from '../db'

type NotifType = 'review' | 'cima_request' | 'cima_accepted' | 'rating' | 'follower' | 'moderation'

export async function createNotification(opts: {
  userId:     string
  type:       NotifType
  message:    string
  fromUserId?: string | null
  filmId?:    string | null
}) {
  // Nothing arrives between two people when either has blocked the other.
  try {
    await query(
      `INSERT INTO notifications (user_id, type, message, from_user_id, film_id)
       SELECT $1::uuid, $2::text, $3::text, $4::uuid, $5::uuid
       WHERE  NOT EXISTS (SELECT 1 FROM blocks WHERE (blocker_id = $1::uuid AND blocked_id = $4::uuid)
                                                OR (blocker_id = $4::uuid AND blocked_id = $1::uuid))`,
      [opts.userId, opts.type, opts.message, opts.fromUserId ?? null, opts.filmId ?? null]
    )
  } catch { /* query() has already logged it */ }
}
