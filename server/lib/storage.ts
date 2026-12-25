/**
 * Cleaning up uploaded files when a film or an account is deleted.
 *
 * Files live at "<bucket>/<owner id>/<file>". We only ever delete paths
 * inside the owner's own folder: a film's URLs are typed by its uploader,
 * so they could point at someone else's file, and that must never be removed.
 * Failures are logged, not thrown: a stray file is better than a half-deleted account.
 */
import { query, supabaseAdmin } from '../db'

export const BUCKETS = ['films', 'thumbnails', 'trailers', 'avatars', 'banners'] as const

/** "https://x.supabase.co/storage/v1/object/public/films/<uid>/a.mp4" → { bucket, path } */
export function storagePathFromUrl(url: string | null | undefined): { bucket: string; path: string } | null {
  if (!url) return null
  const m = /\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/.exec(url.split('?')[0])
  if (!m || !(BUCKETS as readonly string[]).includes(m[1])) return null
  try {
    return { bucket: m[1], path: decodeURIComponent(m[2]) }
  } catch {
    return null // a broken % code
  }
}

/** Is this URL a file in ownerId's own folder of that bucket, on our Supabase project? */
export function isOwnFile(url: string, bucket: (typeof BUCKETS)[number], ownerId: string): boolean {
  try {
    const u = new URL(url)
    if (u.origin !== new URL(process.env.SUPABASE_URL!).origin || u.search || u.hash) return false
    const prefix = `/storage/v1/object/public/${bucket}/${ownerId}/`
    const file = u.pathname.slice(prefix.length)
    return u.pathname.startsWith(prefix) && !!file && !/\/|%2f|%5c/i.test(file)
  } catch {
    return false
  }
}

/**
 * Has this file really been uploaded? Without this, a film could be published
 * first and its video uploaded (or changed) later.
 */
export async function isUploaded(url: string): Promise<boolean> {
  const ref = storagePathFromUrl(url)
  if (!ref) return false
  const r = await query('SELECT 1 FROM storage.objects WHERE bucket_id = $1 AND name = $2 LIMIT 1', [ref.bucket, ref.path])
  return !!r.rowCount
}

/** Delete the given public URLs, keeping only those inside ownerId's folder. */
export async function removeOwnedFiles(ownerId: string, urls: Array<string | null | undefined>): Promise<number> {
  const byBucket = new Map<string, string[]>()
  for (const url of urls) {
    const ref = storagePathFromUrl(url)
    if (!ref || !ref.path.startsWith(`${ownerId}/`) || ref.path.includes('..')) continue
    byBucket.set(ref.bucket, [...(byBucket.get(ref.bucket) ?? []), ref.path])
  }
  let removed = 0
  for (const [bucket, paths] of byBucket) {
    try {
      const { data, error } = await supabaseAdmin.storage.from(bucket).remove(paths)
      if (error) console.error('Storage cleanup failed:', { bucket, message: error.message })
      else removed += data?.length ?? 0
    } catch (err) {
      console.error('Storage cleanup failed:', { bucket, message: (err as Error)?.message })
    }
  }
  return removed
}

/** Delete everything in ownerId's folder in every bucket (account deletion). */
export async function removeAllFilesOf(ownerId: string): Promise<number> {
  let removed = 0
  for (const bucket of BUCKETS) {
    try {
      const { data: files, error } = await supabaseAdmin.storage.from(bucket).list(ownerId, { limit: 1000 })
      if (error) {
        console.error('Storage listing failed:', { bucket, message: error.message })
        continue
      }
      const paths = (files ?? []).filter((f) => f.name).map((f) => `${ownerId}/${f.name}`)
      if (!paths.length) continue
      const { data, error: rmErr } = await supabaseAdmin.storage.from(bucket).remove(paths)
      if (rmErr) console.error('Storage cleanup failed:', { bucket, message: rmErr.message })
      else removed += data?.length ?? 0
    } catch (err) {
      console.error('Storage cleanup failed:', { bucket, message: (err as Error)?.message })
    }
  }
  return removed
}
