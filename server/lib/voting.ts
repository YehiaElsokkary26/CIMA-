import type { AuthRequest } from '../middleware/auth'
import { AppError } from './errors'

/** Voting waits this long after sign-up, so new accounts can't be made just to swing a vote. */
const VOTE_AFTER_HOURS = 24

/** Confirmed email, and not brand new. Doesn't rely on Supabase's own "Confirm email" setting. */
export function assertCanVote(req: AuthRequest) {
  if (!req.emailConfirmed) throw new AppError('Confirm your email address before you vote', 403, 'EMAIL_NOT_CONFIRMED')
  const ageMs = Date.now() - new Date(req.accountCreatedAt ?? NaN).getTime()
  if (!(ageMs >= VOTE_AFTER_HOURS * 60 * 60 * 1000)) {
    throw new AppError(`New accounts can vote ${VOTE_AFTER_HOURS} hours after signing up`, 403, 'ACCOUNT_TOO_NEW')
  }
}
