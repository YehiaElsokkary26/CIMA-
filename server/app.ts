/**
 * The Express app, without starting a server. index.ts listens on a port;
 * the tests import this file directly.
 */
import express from 'express'
import cors from 'cors'
import rateLimit from 'express-rate-limit'

import { pool } from './db'
import { errorHandler } from './lib/errors'
import { securityHeaders, serveWeb } from './lib/web'

import boardsRoutes        from './routes/boards'
import filmsRoutes         from './routes/films'
import usersRoutes         from './routes/users'
import cimaRoutes          from './routes/cima'
import discoverRoutes      from './routes/discover'
import eventsRoutes        from './routes/events'
import notificationsRoutes from './routes/notifications'
import { adminRouter, reportsRouter } from './routes/moderation'

/**
 * TRUST_PROXY as Express expects it. Environment variables are always text, and
 * Express reads the text "1" as an IP address and crashes on "true".
 */
export function parseTrustProxy(value: string | undefined): boolean | number | string | undefined {
  const v = value?.trim()
  if (!v || v === 'false') return undefined
  if (v === 'true') return true
  return /^\d+$/.test(v) ? Number(v) : v
}

/** The site calling its own API: browsers send an Origin header for that too. */
function isSameOrigin(origin: string, host: string | undefined): boolean {
  try { return !!host && new URL(origin).host === host } catch { return false }
}

/** webDir: folder of the built website to serve next to the API (production). */
export function createApp({ webDir }: { webDir?: string } = {}) {
  const app = express()

  // Behind a proxy (Render, Fly, etc.) the rate limiter needs the real client IP.
  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY)
  if (trustProxy !== undefined) app.set('trust proxy', trustProxy)
  app.disable('x-powered-by')
  app.use(securityHeaders)

  // CORS: the app's own address and the listed origins; any origin in development.
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:4173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)

  app.use('/api', cors((req, cb) => {
    const origin = req.headers.origin
    if (!origin || allowedOrigins.includes(origin) || isSameOrigin(origin, req.headers.host) || process.env.NODE_ENV !== 'production') {
      cb(null, { origin: true, credentials: true })
    } else {
      cb(new Error(`CORS: ${origin} not allowed`))
    }
  }))

  // "Is the process up?" for the host's health check. It skips the database and
  // the rate limit, so a database hiccup doesn't make the host restart the API.
  app.get('/api/live', (_req, res) => { res.json({ status: 'ok' }) })

  app.use('/api', rateLimit({
    windowMs: 60 * 1000,
    max: Number(process.env.RATE_LIMIT_PER_MINUTE) || 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests. Try again in a minute.', code: 'RATE_LIMITED' },
  }))

  app.use(express.json({ limit: '1mb' }))

  // ---- Routes ---------------------------------------------------------------
  app.use('/api/boards',        boardsRoutes)
  app.use('/api/films',         filmsRoutes)
  app.use('/api/users',         usersRoutes)
  app.use('/api/cima',          cimaRoutes)
  app.use('/api/discover',      discoverRoutes)
  app.use('/api/events',        eventsRoutes)
  app.use('/api/notifications', notificationsRoutes)
  app.use('/api/reports',       reportsRouter)
  app.use('/api/admin',         adminRouter)

  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1')
      res.json({ status: 'ok', db: 'connected', ts: new Date().toISOString() })
    } catch {
      res.status(503).json({ status: 'error', db: 'disconnected' })
    }
  })

  app.use('/api', (_req, res) => res.status(404).json({ message: 'Route not found', code: 'NOT_FOUND' }))

  if (webDir) serveWeb(app, webDir)

  app.use(errorHandler)
  return app
}

export default createApp
