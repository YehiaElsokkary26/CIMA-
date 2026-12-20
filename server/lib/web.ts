/**
 * Serves the built website from the same address as the API, so a deployment
 * is one service: no cross-origin setup and no separate static host.
 */
import express, { Express, Request, Response, NextFunction } from 'express'
import fs from 'fs'
import path from 'path'

/** Where `vite build` put the site, seen from server/ or from server/dist/. */
export function findWebDir(): string | undefined {
  return [process.env.WEB_DIST, path.join(__dirname, '..', '..', 'dist'), path.join(__dirname, '..', '..', '..', 'dist')]
    .filter((d): d is string => !!d)
    .find((d) => fs.existsSync(path.join(d, 'index.html')) && fs.existsSync(path.join(d, 'assets')))
}

function contentSecurityPolicy(): string {
  const supabase = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '')
  return [
    `default-src 'self'`,
    `script-src 'self'`,
    `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
    `font-src 'self' https://fonts.gstatic.com`,
    `img-src 'self' data: blob: https: ${supabase}`,
    `media-src 'self' blob: https: ${supabase}`,
    `connect-src 'self' ${supabase} ${supabase.replace(/^http/, 'ws')}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ')
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000')
  }
  next()
}

export function serveWeb(app: Express, webDir: string) {
  const csp = contentSecurityPolicy()
  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', csp)
    next()
  })
  // Hashed file names never change content, so browsers can keep them.
  // A missing one is a 404, not the app's HTML (which would fail as a script).
  app.use('/assets', express.static(path.join(webDir, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }))
  app.use(express.static(webDir, { index: false, maxAge: '1h' }))
  // Every other address is a screen inside the app.
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    res.sendFile('index.html', { root: webDir, cacheControl: false, headers: { 'Cache-Control': 'no-cache' } })
  })
}
