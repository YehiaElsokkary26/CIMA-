import { Router, Response, NextFunction } from 'express'
import { query, supabaseAdmin, transaction } from '../db'
import { authBeforeConsent, authMiddleware, optionalAuth, AuthRequest } from '../middleware/auth'
import { validate, validUuid, updateUserSchema, roleChangeSchema, deleteAccountSchema, consentSchema } from '../lib/validators'
import { SIGNUP_DOCUMENTS, recordConsents } from '../lib/consent'
import { AppError, notFound } from '../lib/errors'
import { isOwnFile, isUploaded, removeAllFilesOf } from '../lib/storage'
import { listFilms } from '../lib/films'

const router = Router()

export function mapUser(u: any, counts?: { films: number; cima: number; reviews: number }, includeEmail = false) {
  return {
    id:                      u.id,
    name:                    u.name,
    // Private to you: never part of anyone else's view of your profile.
    ...(includeEmail ? { email: u.email, isAdmin: !!u.is_admin, needsRole: u.role_chosen === false } : {}),
    role:                    u.role,
    bio:                     u.bio         ?? undefined,
    school:                  u.school      ?? undefined,
    city:                    u.city        ?? undefined,
    avatarUrl:               u.avatar_url  ?? undefined,
    bannerUrl:               u.banner_url  ?? undefined,
    topGenre:                u.top_genre   ?? undefined,
    favoriteGenres:          u.favorite_genres ?? [],
    crewRoles:               u.crew_roles      ?? [],
    lookingForCollaborators: !!u.looking_for_collaborators,
    openToCollab:            !!u.looking_for_collaborators,
    filmsCount:              counts?.films   ?? 0,
    cimaCount:               counts?.cima    ?? 0,
    reviewsCount:            counts?.reviews ?? 0,
    createdAt:               u.created_at,
  }
}

async function getUserCounts(userId: string) {
  const [films, crew, reviews] = await Promise.all([
    query('SELECT COUNT(*)::int AS c FROM films        WHERE uploader_id = $1', [userId]),
    query('SELECT COUNT(*)::int AS c FROM cima_members WHERE owner_id    = $1', [userId]),
    query('SELECT COUNT(*)::int AS c FROM reviews      WHERE user_id     = $1', [userId]),
  ])
  return {
    films:   films.rows[0].c,
    cima:    crew.rows[0].c,
    reviews: reviews.rows[0].c,
  }
}

// ---- GET /api/users/:id ------------------------------------------------------
// Public profile. The email is only included when you are looking at your own
// profile (checked from the verified token, never from the request).
router.get('/:id', validUuid('id'), optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await query('SELECT * FROM profiles WHERE id = $1', [req.params.id])
    if (!result.rowCount) throw notFound('User')
    const isMe = req.userId === req.params.id
    if (result.rows[0].suspended_at && !req.isAdmin) throw notFound('User')
    // Someone who blocked you is hidden from you. You can still open a person
    // you blocked, because that is where you unblock them.
    if (req.userId && !isMe && !req.isAdmin) {
      const hidden = await query('SELECT 1 FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [req.params.id, req.userId])
      if (hidden.rowCount) throw notFound('User')
    }
    const counts = await getUserCounts(req.params.id as string)
    let isBlocked: boolean | undefined
    if (req.userId && !isMe) {
      const b = await query('SELECT 1 FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [req.userId, req.params.id])
      isBlocked = !!b.rowCount
    }
    res.json({ ...mapUser(result.rows[0], counts, isMe), isBlocked, ...(isMe ? { needsConsent: !req.consented } : {}) })
  } catch (err) { next(err) }
})

// ---- GET /api/users/:id/films -----------------------------------------------
router.get('/:id/films', validUuid('id'), optionalAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    res.json(await listFilms({ uploaderId: req.params.id as string, viewerId: req.userId }))
  } catch (err) { next(err) }
})

// ---- GET /api/users/me/blocks  (people you blocked) -------------------------
router.get('/me/blocks', authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const r = await query(
      `SELECT p.id, p.name, p.avatar_url FROM blocks b JOIN profiles p ON p.id = b.blocked_id
       WHERE b.blocker_id = $1 ORDER BY b.created_at DESC`,
      [req.userId]
    )
    res.json(r.rows.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatar_url ?? undefined })))
  } catch (err) { next(err) }
})

// ---- PUT / DELETE /api/users/:id/block  (both are safe to repeat) -----------
// The other person isn't told. Blocking also ends any crew or call sheets.
router.put('/:id/block', validUuid('id'), authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
  const pair = [req.userId, req.params.id]
  try {
    if (req.userId === req.params.id) throw new AppError('You can’t block yourself', 400, 'SELF_BLOCK')
    const target = await query('SELECT id FROM profiles WHERE id = $1', [req.params.id])
    if (!target.rowCount) throw notFound('User')
    await transaction(async (client) => {
      await client.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', pair)
      await client.query('DELETE FROM cima_members WHERE (owner_id = $1 AND member_id = $2) OR (owner_id = $2 AND member_id = $1)', pair)
      await client.query('DELETE FROM cima_requests WHERE (from_user_id = $1 AND to_user_id = $2) OR (from_user_id = $2 AND to_user_id = $1)', pair)
      await client.query('DELETE FROM notifications WHERE (user_id = $1 AND from_user_id = $2) OR (user_id = $2 AND from_user_id = $1)', pair)
    })
    res.json({ blocked: true })
  } catch (err) { next(err) }
})

router.delete('/:id/block', validUuid('id'), authMiddleware, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [req.userId, req.params.id])
    res.json({ blocked: false })
  } catch (err) { next(err) }
})

// ---- PATCH /api/users/me ----------------------------------------------------
router.patch('/me', authMiddleware, validate(updateUserSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  const {
    name, bio, school, city, topGenre, lookingForCollaborators,
    avatarUrl, bannerUrl, favoriteGenres, crewRoles,
  } = req.body
  try {
    // A new picture must be one you uploaded here: an address on another site
    // could log everyone who looks at your profile.
    if (avatarUrl || bannerUrl) {
      const now = (await query<{ avatar_url: string | null; banner_url: string | null }>(
        'SELECT avatar_url, banner_url FROM profiles WHERE id = $1', [req.userId]
      )).rows[0]
      const errors: Record<string, string[]> = {}
      for (const [field, url, current, bucket] of [
        ['avatarUrl', avatarUrl, now?.avatar_url, 'avatars'],
        ['bannerUrl', bannerUrl, now?.banner_url, 'banners'],
      ] as const) {
        if (!url || url === current) continue
        if (!isOwnFile(url, bucket, req.userId!) || !(await isUploaded(url))) errors[field] = ['Upload the picture to Klaket first.']
      }
      if (Object.keys(errors).length) {
        res.status(422).json({ message: 'Validation error', code: 'NOT_YOUR_FILE', errors })
        return
      }
    }
    const result = await query(
      `UPDATE profiles SET
         name                      = COALESCE($1, name),
         bio                       = COALESCE($2, bio),
         school                    = COALESCE($3, school),
         city                      = COALESCE($4, city),
         -- Sending an empty top genre clears it; leaving it out keeps it.
         top_genre                 = CASE WHEN $5::text IS NULL THEN top_genre ELSE NULLIF($5, '') END,
         looking_for_collaborators = COALESCE($6, looking_for_collaborators),
         avatar_url                = COALESCE($7, avatar_url),
         banner_url                = COALESCE($8, banner_url),
         favorite_genres           = COALESCE($9, favorite_genres),
         crew_roles                = COALESCE($10, crew_roles),
         updated_at                = NOW()
       WHERE id = $11
       RETURNING *`,
      [
        name ?? null, bio ?? null, school ?? null, city ?? null, topGenre ?? null,
        lookingForCollaborators ?? null, avatarUrl ?? null, bannerUrl ?? null,
        favoriteGenres ?? null, crewRoles ?? null, req.userId,
      ]
    )
    if (!result.rowCount) throw notFound('User')
    const counts = await getUserCounts(req.userId!)
    res.json(mapUser(result.rows[0], counts, true))
  } catch (err) { next(err) }
})

// ---- POST /api/users/me/role  (the only way to change role) -----------------
router.post('/me/role', authMiddleware, validate(roleChangeSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      `UPDATE profiles SET role = $1, role_chosen = true, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [req.body.role, req.userId]
    )
    if (!result.rowCount) throw notFound('User')
    const counts = await getUserCounts(req.userId!)
    res.json(mapUser(result.rows[0], counts, true))
  } catch (err) { next(err) }
})

// ---- POST /api/users/me/consents  (18+, terms, data stored abroad) ----------
router.post('/me/consents', authBeforeConsent, validate(consentSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await recordConsents(req.userId!, SIGNUP_DOCUMENTS)
    res.json({ needsConsent: false })
  } catch (err) { next(err) }
})

// ---- DELETE /api/users/me  (delete your account and everything in it) -------
// The body must say { "confirm": "DELETE" } so a stray request can't do this.
router.delete('/me', authBeforeConsent, validate(deleteAccountSchema),async (req: AuthRequest, res: Response, next: NextFunction) => {
  const userId = req.userId!
  try {
    // Deleting the auth user cascades to the profile and, from there, to
    // films, votes, ratings, notes, crew, notifications and saved films.
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId)
    if (error) throw new AppError('Couldn’t delete your account right now. Try again in a minute.', 502, 'DELETE_FAILED')
    // Files go last and best-effort: the account is already gone.
    const filesRemoved = await removeAllFilesOf(userId)
    res.json({ ok: true, filesRemoved })
  } catch (err) { next(err) }
})

export default router
