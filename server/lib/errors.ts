import { Request, Response, NextFunction } from 'express'

export class AppError extends Error {
  constructor(
    public message: string,
    public statusCode: number = 400,
    public code?: string
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export function notFound(resource = 'Resource') {
  return new AppError(`${resource} not found`, 404, 'NOT_FOUND')
}

export function forbidden(msg = 'Forbidden') {
  return new AppError(msg, 403, 'FORBIDDEN')
}

export function conflict(msg: string) {
  return new AppError(msg, 409, 'CONFLICT')
}

const OUTAGE_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN', 'EPIPE', 'EHOSTUNREACH', 'ENETUNREACH',
  '57P01', '57P02', '57P03', '53300']) // Postgres: shutting down, starting up, too many connections

/** The database or Supabase can't be reached, as opposed to refusing this request. */
export function isOutage(err: any): boolean {
  return OUTAGE_CODES.has(err?.code) || /^08/.test(err?.code ?? '') ||
    /timeout exceeded when trying to connect|connection terminated|tenant or user not found/i.test(err?.message ?? '')
}

export function unavailable() {
  return new AppError('Klaket is having trouble right now. Try again in a minute.', 503, 'UNAVAILABLE')
}

// Global error handler — mount LAST in Express
export function errorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (!(err instanceof AppError) && isOutage(err)) {
    console.error('Service unreachable:', err?.code || err?.message)
    err = unavailable()
  }
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ message: err.message, code: err.code })
    return
  }

  // Body parser: malformed JSON or a body over the size limit
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'Request body is not valid JSON', code: 'BAD_JSON' })
    return
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ message: 'Request body is too large', code: 'TOO_LARGE' })
    return
  }

  // Missing static file, or a malformed URL
  if (err?.status === 404 || err?.status === 400) {
    const missing = err.status === 404
    res.status(err.status).json({ message: missing ? 'Not found' : 'Bad request', code: missing ? 'NOT_FOUND' : 'BAD_REQUEST' })
    return
  }

  // CORS rejection from the cors() origin callback
  if (typeof err?.message === 'string' && err.message.startsWith('CORS:')) {
    res.status(403).json({ message: 'Origin not allowed', code: 'CORS' })
    return
  }

  // Postgres: unique violation
  if (err?.code === '23505') {
    res.status(409).json({ message: 'Resource already exists', code: 'CONFLICT' })
    return
  }

  // Postgres: foreign key violation
  if (err?.code === '23503') {
    res.status(400).json({ message: 'Referenced resource does not exist', code: 'FK_VIOLATION' })
    return
  }

  // Postgres: invalid text representation (e.g. a malformed UUID)
  if (err?.code === '22P02') {
    res.status(400).json({ message: 'Invalid id or value', code: 'INVALID_INPUT' })
    return
  }

  // Postgres: check constraint violation
  if (err?.code === '23514') {
    res.status(422).json({ message: 'Value not allowed', code: 'CHECK_VIOLATION' })
    return
  }

  console.error('Unhandled error:', err)
  res.status(500).json({ message: 'Internal server error' })
}
