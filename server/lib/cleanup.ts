/**
 * Daily housekeeping: old notifications, and uploaded files nothing uses
 * (abandoned uploads, replaced profile photos).
 */
import { query, supabaseAdmin } from '../db'
import { BUCKETS, storagePathFromUrl } from './storage'

const JOB = 'cleanup'
const MAX_FILES_PER_RUN = 200

async function removeOldNotifications(): Promise<number> {
  const r = await query(
    `DELETE FROM notifications
     WHERE created_at < NOW() - INTERVAL '1 year'
        OR (is_read AND created_at < NOW() - INTERVAL '90 days')`
  )
  return r.rowCount ?? 0
}

/** An address on another site can't be pointing at one of our files. */
function isOurs(url: string): boolean {
  try { return new URL(url).origin === new URL(process.env.SUPABASE_URL!).origin } catch { return false }
}

/**
 * Deleted files can't be brought back (Supabase backups leave them out), so this
 * stops whenever something looks wrong, such as a database restored from an
 * old backup that doesn't know the newer films.
 */
async function removeUnusedFiles(): Promise<number> {
  const files = (await query<{ bucket: string; name: string; old: boolean }>(
    `SELECT bucket_id AS bucket, name, created_at < NOW() - INTERVAL '2 days' AS old
     FROM   storage.objects WHERE bucket_id = ANY($1) ORDER BY created_at`,
    [[...BUCKETS]]
  )).rows
  // Read after the file list: a film published in between is then still counted.
  const urls = (await query<{ url: string }>(
    `SELECT u.url FROM films, LATERAL (VALUES (video_url), (thumbnail_url), (trailer_url)) u(url) WHERE u.url IS NOT NULL
     UNION ALL
     SELECT u.url FROM profiles, LATERAL (VALUES (avatar_url), (banner_url)) u(url) WHERE u.url IS NOT NULL`
  )).rows

  const used = new Set<string>()
  for (const { url } of urls) {
    const ref = storagePathFromUrl(url)
    if (ref) used.add(`${ref.bucket}/${ref.path}`)
    else if (url.includes('/storage/v1/') && isOurs(url)) {
      console.warn('[cleanup] skipped files: a saved file address has an unknown format')
      return 0
    }
  }

  const unused = files.filter((f) => f.old && !used.has(`${f.bucket}/${f.name}`))
  if (unused.length > 5 && unused.length > files.length / 4) {
    console.warn(`[cleanup] skipped files: ${unused.length} of ${files.length} look unused, which is suspiciously many. Check the database.`)
    return 0
  }

  let removed = 0
  const batch = unused.slice(0, MAX_FILES_PER_RUN)
  for (const bucket of BUCKETS) {
    const paths = batch.filter((f) => f.bucket === bucket).map((f) => f.name)
    if (!paths.length) continue
    const { data, error } = await supabaseAdmin.storage.from(bucket).remove(paths)
    if (error) console.error('[cleanup] storage refused:', { bucket, message: error.message })
    else removed += data?.length ?? 0
  }
  return removed
}

/** Runs at most once a day across all copies of the API. Returns null if it isn't due. */
export async function runCleanup(): Promise<{ notifications: number; files: number } | null> {
  const claimed = await query(
    `INSERT INTO job_runs (name, last_run_at) VALUES ($1, NOW())
     ON CONFLICT (name) DO UPDATE SET last_run_at = NOW() WHERE job_runs.last_run_at < NOW() - INTERVAL '20 hours'
     RETURNING name`,
    [JOB]
  )
  if (!claimed.rowCount) return null
  const result = { notifications: await removeOldNotifications(), files: await removeUnusedFiles() }
  console.log('[cleanup] done:', result)
  return result
}

/** Checks a minute after start, then every 6 hours, whether a run is due. */
export function scheduleCleanup() {
  const tick = () => { runCleanup().catch((err) => console.error('[cleanup] failed:', err?.message || err?.code)) }
  setTimeout(tick, 60_000).unref()
  setInterval(tick, 6 * 60 * 60 * 1000).unref()
}
