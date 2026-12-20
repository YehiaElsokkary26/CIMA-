import { Response, NextFunction } from 'express'
import type { AuthRequest } from './auth'
import { AppError } from '../lib/errors'

/** For everyone else the admin area doesn't exist. */
export function isAdmin(req: AuthRequest, _res: Response, next: NextFunction) {
  next(req.isAdmin ? undefined : new AppError('Route not found', 404, 'NOT_FOUND'))
}

export function isFilmmaker(req: AuthRequest, _res: Response, next: NextFunction) {
  if (req.userRole !== 'filmmaker') {
    next(new AppError('This action requires the Filmmaker role', 403, 'FORBIDDEN'))
    return
  }
  next()
}
