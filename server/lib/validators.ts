import { z } from 'zod'
import { Request, Response, NextFunction } from 'express'
import { LOOKS, MAX_LOOKS } from './looks'

// ---- shared pieces -----------------------------------------------------------

/** Only http(s) links. z.string().url() alone also accepts javascript: and data: URLs. */
const httpUrl = z
  .string()
  .max(2048)
  .url()
  .refine((u) => /^https?:\/\//i.test(u), { message: 'Must be an http(s) URL' })

const shortText = (max: number) => z.string().trim().max(max)
const tagList = z.array(z.string().trim().min(1).max(50)).max(20)

// How a film appears in Explore.
const clipStart = z.number().int().min(0).max(36000)
const looks = z.array(z.enum(LOOKS)).max(MAX_LOOKS).transform((l) => [...new Set(l)])
const shotNote = shortText(140)

export const uuidParam = z.string().uuid()

const distinct = <T>(list: T[]) => [...new Set(list)]

export const createEventSchema = z.object({
  name:       z.string().trim().min(2).max(100),
  tagline:    shortText(200).optional(),
  startsAt:   z.string().datetime(),
  endsAt:     z.string().datetime(),
  categories: z.array(z.string().trim().min(2).max(60)).max(20).transform(distinct).pipe(z.array(z.string()).min(1).max(10)),
  filmIds:    z.array(z.string().uuid()).max(100).transform(distinct).pipe(z.array(z.string()).min(2).max(60)),
}).refine((e) => Date.parse(e.endsAt) > Date.parse(e.startsAt), { message: 'Voting must end after it starts', path: ['endsAt'] })

export const eventVoteSchema = z.object({ filmId: z.string().uuid() })

// ---- schemas ----------------------------------------------------------------

export const rateFilmSchema = z.object({
  rating: z.number().int().min(1).max(5),
})

/** Reviews double as "notes on the cut" in the app, which can be short. */
export const addReviewSchema = z.object({
  rating: z.number().int().min(1).max(5).optional(),
  body:   z.string().trim().min(2).max(4000),
})

export const createFilmSchema = z.object({
  title:        z.string().trim().min(1).max(200),
  description:  shortText(2000).optional(),
  genre:        tagList.default([]),
  runtime:      z.number().int().positive().max(600).optional(),
  year:         z.number().int().min(1888).max(new Date().getFullYear() + 1).optional(),
  thumbnailUrl: httpUrl.optional(),
  videoUrl:     httpUrl,
  trailerUrl:   httpUrl.optional(),
  clipStart:    clipStart.optional(),
  looks:        looks.optional(),
  shotNote:     shotNote.optional(),
  aspectRatio:  z.enum(['16:9', '4:5', '2:3']).optional(),
  uploaderRole: shortText(100).optional(),
})

export const updateUserSchema = z.object({
  name:                    z.string().trim().min(2).max(100).optional(),
  bio:                     shortText(500).optional(),
  school:                  shortText(200).optional(),
  city:                    shortText(100).optional(),
  topGenre:                shortText(50).optional(),
  lookingForCollaborators: z.boolean().optional(),
  avatarUrl:               httpUrl.optional(),
  bannerUrl:               httpUrl.optional(),
  favoriteGenres:          tagList.optional(),
  crewRoles:               tagList.optional(),
})

/** Editing a film: its details and its trailer. The film and poster stay as uploaded. */
export const updateFilmSchema = z.object({
  title:        z.string().trim().min(1).max(200).optional(),
  description:  shortText(2000).optional(),
  genre:        tagList.min(1).optional(),
  runtime:      z.number().int().positive().max(600).nullable().optional(),
  year:         z.number().int().min(1888).max(new Date().getFullYear() + 1).nullable().optional(),
  uploaderRole: shortText(100).optional(),
  /** null removes the trailer. */
  trailerUrl:   httpUrl.nullable().optional(),
  clipStart:    clipStart.optional(),
  looks:        looks.optional(),
  shotNote:     shotNote.optional(),
}).refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change' })

/** Editing a note: new text, and optionally new stars (null removes them). */
export const updateReviewSchema = z.object({
  body:   z.string().trim().min(2).max(4000),
  rating: z.number().int().min(1).max(5).nullable().optional(),
})

export const reportSchema = z.object({
  targetType: z.enum(['film', 'note', 'user']),
  targetId:   uuidParam,
  reason:     z.enum(['stolen', 'harassment', 'sexual', 'violence', 'spam', 'other']),
  details:    shortText(1000).optional(),
})

/** A person can't be "removed", only suspended. */
export const resolveReportSchema = z.object({
  targetType: z.enum(['film', 'note', 'user']),
  targetId:   uuidParam,
  action:     z.enum(['dismiss', 'remove', 'suspend']),
}).refine((v) => !(v.targetType === 'user' && v.action === 'remove'), { message: 'Suspend people instead', path: ['action'] })

export const deleteAccountSchema = z.object({
  confirm: z.literal('DELETE'),
})

export const roleChangeSchema = z.object({
  role: z.enum(['filmmaker', 'viewer']),
})

// ---- middleware factories -----------------------------------------------------

export function validate(schema: z.ZodTypeAny) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      res.status(422).json({
        message: 'Validation error',
        errors: result.error.flatten().fieldErrors,
      })
      return
    }
    req.body = result.data
    next()
  }
}

/** Rejects requests whose :param is not a UUID with 400 instead of a database error. */
export function validUuid(...names: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    for (const name of names) {
      if (!uuidParam.safeParse(req.params[name]).success) {
        res.status(400).json({ message: `Invalid ${name}`, code: 'INVALID_ID' })
        return
      }
    }
    next()
  }
}
