/** Works out how to shrink a video that is over the upload limit. Plain sums, no browser needed. */

/** A reason we can put in front of the person as it is. */
export class ShrinkError extends Error {}

export interface SourceVideo {
  seconds: number
  width: number
  height: number
  hasAudio: boolean
}

export interface CompressPlan {
  width: number
  height: number
  videoBitrate: number
  audioBitrate: number
}

/** Aim under the limit: the file wrapper takes room and encoders overshoot. */
const HEADROOM = 0.9
/** Under this the picture is mush, so it is better to say no. */
const MIN_VIDEO_BPS = 150_000
/** More than this adds size without adding anything you can see at 1080p. */
const MAX_VIDEO_BPS = 8_000_000

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

/** The plan for fitting a video under limitBytes, or null when it can't be done well. */
export function planCompression(source: SourceVideo, limitBytes: number): CompressPlan | null {
  const { seconds, width, height, hasAudio } = source
  if (!(seconds > 0) || !Number.isFinite(seconds) || !(width > 0) || !(height > 0)) return null

  const total = (limitBytes * HEADROOM * 8) / seconds
  const audioBitrate = hasAudio ? (total >= 1_000_000 ? 128_000 : 64_000) : 0
  const videoBitrate = Math.floor(Math.min(total - audioBitrate, MAX_VIDEO_BPS))
  if (videoBitrate < MIN_VIDEO_BPS) return null

  // The short side, so square and upright videos are treated like wide ones.
  const shortSide = videoBitrate >= 3_500_000 ? 1080 : videoBitrate >= 1_500_000 ? 720 : videoBitrate >= 600_000 ? 480 : 360
  const scale = Math.min(1, shortSide / Math.min(width, height))
  return { width: even(width * scale), height: even(height * scale), videoBitrate, audioBitrate }
}

/** A second try for when the encoder came out over the limit anyway. */
export function tighten(plan: CompressPlan, gotBytes: number, limitBytes: number): CompressPlan {
  return { ...plan, videoBitrate: Math.floor(plan.videoBitrate * ((limitBytes * HEADROOM) / gotBytes) * 0.95) }
}
