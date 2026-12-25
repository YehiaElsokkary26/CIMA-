/**
 * Keeping Klaket safe.
 *   /api/reports  anyone signed in can report a film, a note or a person
 *   /api/admin    people with profiles.is_admin = true review the reports
 * Blocking lives in routes/users.ts.
 */
import { Router, Response, NextFunction } from 'express'
import { query, supabaseAdmin, transaction } from '../db'
import { authMiddleware, AuthRequest } from '../middleware/auth'
import { isAdmin } from '../middleware/role'
import { adminEvents } from './events'
import { validate, validUuid, reportSchema, resolveReportSchema } from '../lib/validators'
import { AppError, notFound } from '../lib/errors'
import { createNotification } from '../lib/notify'
import { removeOwnedFiles } from '../lib/storage'

const REPORTS_PER_HOUR = 20

type TargetType = 'film' | 'note' | 'user'
interface Target { ownerId: string; label: string; filmId: string | null }

async function findTarget(type: TargetType, id: string): Promise<Target | null> {
  const sql = {
    film: `SELECT uploader_id AS owner, title AS label, id AS film_id FROM films WHERE id = $1`,
    note: `SELECT user_id AS owner, LEFT(body, 500) AS label, film_id FROM reviews WHERE id = $1`,
    user: `SELECT id AS owner, name AS label, NULL::uuid AS film_id FROM profiles WHERE id = $1`,
  }[type]
  const r = await query(sql, [id])
  return r.rowCount ? { ownerId: r.rows[0].owner, label: r.rows[0].label, filmId: r.rows[0].film_id } : null
}

// ---- POST /api/reports ------------------------------------------------------
export const reportsRouter = Router()

reportsRouter.post('/', authMiddleware, validate(reportSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  const { targetType, targetId, reason, details } = req.body as { targetType: TargetType; targetId: string; reason: string; details?: string }
  try {
    const target = await findTarget(targetType, targetId)
    if (!target) throw notFound(targetType === 'film' ? 'Film' : targetType === 'note' ? 'Note' : 'User')
    if (target.ownerId === req.userId) throw new AppError('You can’t report yourself', 400, 'SELF_REPORT')

    const recent = await query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM reports WHERE reporter_id = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
      [req.userId]
    )
    if ((recent.rows[0]?.c ?? 0) >= REPORTS_PER_HOUR) {
      throw new AppError('You’ve sent a lot of reports. Try again in an hour.', 429, 'TOO_MANY_REPORTS')
    }

    // The label is copied so the report still makes sense if the content is deleted.
    // Reporting the same thing twice while it is open counts once.
    await query(
      `INSERT INTO reports (reporter_id, target_type, target_id, target_user_id, film_id, label, reason, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (reporter_id, target_type, target_id) WHERE status = 'open' DO NOTHING`,
      [req.userId, targetType, targetId, target.ownerId, target.filmId, target.label, reason, details || null]
    )
    res.status(201).json({ ok: true })
  } catch (err) { next(err) }
})

// ---- /api/admin -------------------------------------------------------------
export const adminRouter = Router()
adminRouter.use(authMiddleware, isAdmin)
adminRouter.use('/events', adminEvents)

// GET /api/admin/reports: open reports, one entry per reported thing.
adminRouter.get('/reports', async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const r = await query(
      `SELECT r.target_type, r.target_id, r.target_user_id,
              (ARRAY_AGG(r.film_id))[1]                     AS film_id,
              (ARRAY_AGG(r.label ORDER BY r.created_at))[1] AS label,
              o.name AS owner_name, o.is_admin AS owner_is_admin, o.suspended_at,
              COUNT(*)::int AS count, MIN(r.created_at) AS first_at,
              JSON_AGG(JSON_BUILD_OBJECT('reason', r.reason, 'details', r.details, 'createdAt', r.created_at,
                                         'reporter', rp.name) ORDER BY r.created_at) AS reports
       FROM   reports r
       LEFT   JOIN profiles o  ON o.id  = r.target_user_id
       LEFT   JOIN profiles rp ON rp.id = r.reporter_id
       WHERE  r.status = 'open'
       GROUP  BY r.target_type, r.target_id, r.target_user_id, o.name, o.is_admin, o.suspended_at
       ORDER  BY COUNT(*) DESC, MIN(r.created_at)
       LIMIT  100`
    )
    res.json(r.rows.map((x) => ({
      targetType: x.target_type,
      targetId:   x.target_id,
      filmId:     x.film_id ?? undefined,
      label:      x.label,
      owner:      x.target_user_id
        ? { id: x.target_user_id, name: x.owner_name, isAdmin: !!x.owner_is_admin, suspended: !!x.suspended_at }
        : undefined,
      count:      x.count,
      firstAt:    x.first_at,
      reports:    x.reports,
    })))
  } catch (err) { next(err) }
})

/** Who decided what, kept even after the report or the account is gone. */
const AUDIT_SQL = 'INSERT INTO audit_log (actor_id, action, target_type, target_id) VALUES ($1,$2,$3,$4)'

const BAN_FOREVER = '876000h' // Supabase has no "forever"; this is 100 years.

/**
 * The API turns suspended accounts away by itself. The Supabase ban also stops
 * new sign-ins and, with them, uploads straight to storage.
 * Returns false (and logs) if Supabase refused, so the admin can be told.
 */
async function setAuthBan(userId: string, banned: boolean): Promise<boolean> {
  try {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { ban_duration: banned ? BAN_FOREVER : 'none' })
    if (!error) return true
    console.error('Supabase ban change failed:', { userId, banned, message: error.message })
  } catch (err) {
    console.error('Supabase ban change failed:', { userId, banned, message: (err as Error)?.message })
  }
  return false
}

// POST /api/admin/resolve: closes every open report about one thing.
adminRouter.post('/resolve', validate(resolveReportSchema), async (req: AuthRequest, res: Response, next: NextFunction) => {
  const { targetType, targetId, action } = req.body as { targetType: TargetType; targetId: string; action: 'dismiss' | 'remove' | 'suspend' }
  try {
    const open = await query<{ target_user_id: string | null }>(
      `SELECT target_user_id FROM reports WHERE target_type = $1 AND target_id = $2 AND status = 'open' LIMIT 1`,
      [targetType, targetId]
    )
    if (!open.rowCount) throw notFound('Open report')
    const userId = open.rows[0].target_user_id

    // The decision and the closed reports are saved together or not at all.
    const { gone, closed } = await transaction(async (client) => {
      let gone: any
      if (action === 'suspend') {
        const r = await client.query(
          `UPDATE profiles SET suspended_at = COALESCE(suspended_at, NOW()) WHERE id = $1 AND NOT is_admin RETURNING id`,
          [userId]
        )
        if (!userId || !r.rowCount) throw new AppError('That account can’t be suspended', 409, 'CANNOT_SUSPEND')
      }
      if (action === 'remove' && targetType === 'film') {
        gone = (await client.query(
          `DELETE FROM films WHERE id = $1 RETURNING title, uploader_id, video_url, thumbnail_url, trailer_url`, [targetId]
        )).rows[0]
      }
      if (action === 'remove' && targetType === 'note') {
        gone = (await client.query(`DELETE FROM reviews WHERE id = $1 RETURNING user_id, film_id`, [targetId])).rows[0]
      }
      const status = { dismiss: 'dismissed', remove: 'removed', suspend: 'suspended' }[action]
      const r = await client.query(
        `UPDATE reports SET status = $1, resolved_by = $2, resolved_at = NOW()
         WHERE target_type = $3 AND target_id = $4 AND status = 'open'`,
        [status, req.userId, targetType, targetId]
      )
      await client.query(AUDIT_SQL, [req.userId, action, targetType, targetId])
      return { gone, closed: r.rowCount }
    })

    // Outside the database, so only once the decision is saved.
    const signInBlocked = action === 'suspend' ? await setAuthBan(userId!, true) : undefined
    if (gone && targetType === 'film') {
      await removeOwnedFiles(gone.uploader_id, [gone.video_url, gone.thumbnail_url, gone.trailer_url])
      await createNotification({
        userId: gone.uploader_id, type: 'moderation',
        message: `“${gone.title}” was removed because it broke the community rules`,
      })
    }
    if (gone && targetType === 'note') {
      await createNotification({
        userId: gone.user_id, type: 'moderation', filmId: gone.film_id,
        message: 'One of your notes was removed because it broke the community rules',
      })
    }
    res.json({ ok: true, closed, signInBlocked })
  } catch (err) { next(err) }
})

adminRouter.get('/suspended', async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const r = await query(
      `SELECT id, name, email, suspended_at FROM profiles WHERE suspended_at IS NOT NULL ORDER BY suspended_at DESC LIMIT 200`
    )
    res.json(r.rows.map((u) => ({ id: u.id, name: u.name, email: u.email, suspendedAt: u.suspended_at })))
  } catch (err) { next(err) }
})

adminRouter.post('/users/:id/restore', validUuid('id'), async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id as string
    const found = await query(`SELECT id FROM profiles WHERE id = $1 AND suspended_at IS NOT NULL`, [id])
    if (!found.rowCount) throw notFound('Suspended account')
    // Sign-in first: otherwise they'd look restored here but still be locked out.
    if (!(await setAuthBan(id, false))) throw new AppError('Couldn’t restore that account right now. Try again in a minute.', 502, 'RESTORE_FAILED')
    await transaction(async (client) => {
      await client.query(`UPDATE profiles SET suspended_at = NULL WHERE id = $1`, [id])
      await client.query(AUDIT_SQL, [req.userId, 'restore', 'user', id])
    })
    res.json({ ok: true })
  } catch (err) { next(err) }
})
