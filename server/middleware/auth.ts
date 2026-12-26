import { Request, Response, NextFunction } from 'express'
import type { User } from '@supabase/supabase-js'
import { supabaseAdmin, query } from '../db'
import { AppError, unavailable } from '../lib/errors'
import { LEGAL_VERSION, SIGNUP_DOCUMENTS, recordConsents } from '../lib/consent'

export interface AuthRequest extends Request {
  userId?:   string
  userRole?: string
  isAdmin?:  boolean
  emailConfirmed?: boolean
  accountCreatedAt?: string
  /** Has agreed to the current terms and said they are 18 or over. */
  consented?: boolean
}

interface Access { consented?: boolean; role: string; is_admin?: boolean; suspended_at?: string | null }
const ACCESS_SQL = `SELECT EXISTS (SELECT 1 FROM legal_consents c WHERE c.user_id = profiles.id AND c.document = 'age'
                             AND c.version = $2 AND c.withdrawn_at IS NULL) AS consented,
       role, is_admin, suspended_at FROM profiles WHERE id = $1`

/** Fills in who is calling. Throws for a suspended account. */
function attach(req: AuthRequest, user: User, access: Access) {
  if (access.suspended_at) {
    throw new AppError('This account has been suspended for breaking the community rules.', 403, 'SUSPENDED')
  }
  req.userId   = user.id
  req.userRole = access.role
  req.isAdmin  = !!access.is_admin
  req.emailConfirmed   = !!(user.email_confirmed_at ?? user.confirmed_at)
  req.accountCreatedAt = user.created_at
  req.consented        = !!access.consented
}

/**
 * Looks up this verified Supabase user's role and standing in our profiles table.
 *
 * Safety net: the handle_new_user DB trigger is supposed to create the
 * profile row at signup, but if it didn't fire for any reason (timing,
 * trigger disabled, manually created auth user, etc.), self-heal here so a
 * verified Supabase Auth user is never stuck without a profile row.
 * Bootstraps from the same auth metadata the trigger itself reads.
 */
async function getAccess(user: User): Promise<Access> {
  const access = await findOrCreateProfile(user)
  // Boxes ticked on the sign-up form travel with the account until its first request.
  if (!access.consented && user.user_metadata?.accepted_version === LEGAL_VERSION) {
    await recordConsents(user.id, SIGNUP_DOCUMENTS)
    access.consented = true
  }
  return access
}

async function findOrCreateProfile(user: User): Promise<Access> {
  const profileRes = await query<Access>(ACCESS_SQL, [user.id, LEGAL_VERSION])
  if (profileRes.rowCount) return profileRes.rows[0]

  const meta = (user.user_metadata ?? {}) as { name?: string; role?: string }
  const name = meta.name || user.email?.split('@')[0] || ''
  const role = meta.role === 'filmmaker' ? 'filmmaker' : 'viewer'
  await query(
    `INSERT INTO profiles (id, name, email, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO NOTHING`,
    [user.id, name, user.email ?? '', role]
  )
  const retry = await query<Access>(ACCESS_SQL, [user.id, LEGAL_VERSION])
  return retry.rows[0] ?? { role }
}

/** Supabase Auth didn't answer (no status) or is failing, so we can't tell whether the token is good. */
function authServiceDown(error: { name?: string; status?: number } | null): boolean {
  return !!error && (error.name === 'AuthRetryableFetchError' || (error.status ?? 0) >= 500 || error.status === 429)
}

/**
 * Verifies the Supabase JWT sent in the Authorization header.
 * Attaches req.userId (Supabase Auth UID) and req.userRole (from profiles table).
 */
async function signedIn(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) {
    next(new AppError('Missing or invalid Authorization header', 401, 'UNAUTHORIZED'))
    return
  }

  const token = header.slice(7)
  try {
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token)

    if (authServiceDown(error)) {
      next(unavailable())
      return
    }
    if (error || !user) {
      next(new AppError('Token is invalid or expired', 401, 'TOKEN_INVALID'))
      return
    }

    attach(req, user, await getAccess(user))
  } catch (err) {
    // Our side failed (usually the database), not the person's sign-in.
    next(err)
    return
  }
  next()
}

/**
 * For the two things someone can do before agreeing to the terms: agree, and
 * delete their account.
 */
export const authBeforeConsent = signedIn

/** Signed in, and for anything that changes data, agreed to the terms (18+). */
export async function authMiddleware(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  await signedIn(req, res, (err?: unknown) => {
    if (!err && req.method !== 'GET' && req.method !== 'HEAD' && !req.consented) {
      next(new AppError('Confirm your age and accept the terms to continue.', 403, 'CONSENT_NEEDED'))
      return
    }
    next(err)
  })
}

/**
 * Same as authMiddleware, but without a valid token it simply leaves req.userId
 * undefined. Only a suspended account is turned away, so the app signs it out.
 */
export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization
  if (header?.startsWith('Bearer ')) {
    try {
      const { data: { user }, error } = await supabaseAdmin.auth.getUser(header.slice(7))
      if (!error && user) attach(req, user, await getAccess(user))
    } catch (err) {
      if (err instanceof AppError) { next(err); return }
      // Anything else: carry on signed out.
    }
  }
  next()
}
