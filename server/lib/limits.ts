import rateLimit from 'express-rate-limit'
import type { AuthRequest } from '../middleware/auth'

/**
 * A limit per account, for things other people see. Mount it after
 * authMiddleware (and validation, so typos don't count). Counts live in memory:
 * they reset when the API restarts, which is fine for slowing down spam.
 */
export function perPerson(max: number, minutes: number, message: string) {
  return rateLimit({
    windowMs: minutes * 60 * 1000,
    max,
    keyGenerator: (req) => (req as AuthRequest).userId!,
    // Leave the RateLimit headers to the general limit in app.ts.
    standardHeaders: false,
    legacyHeaders: false,
    message: { message, code: 'TOO_MANY' },
  })
}
