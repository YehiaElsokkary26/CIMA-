/**
 * Re-encodes a video in the browser so it fits under the upload limit. Nothing
 * is sent anywhere. Loaded only when someone picks a file that is too big.
 */
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, Quality } from 'mediabunny'
import { ShrinkError, tighten, type CompressPlan, type SourceVideo } from './compressPlan'

const UNREADABLE = 'This browser can’t read that video well enough to shrink it. Export it as an MP4 (H.264) and try again.'

export const canShrinkHere = () => typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined'

const open = (file: File) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS })

export async function readVideo(file: File): Promise<SourceVideo> {
  const input = open(file)
  try {
    const video = await input.getPrimaryVideoTrack()
    if (!video) throw new ShrinkError(UNREADABLE)
    return {
      seconds: await input.computeDuration(),
      width: await video.getDisplayWidth(),
      height: await video.getDisplayHeight(),
      hasAudio: !!(await input.getPrimaryAudioTrack()),
    }
  } catch (e) {
    throw e instanceof ShrinkError ? e : new ShrinkError(UNREADABLE)
  } finally {
    input.dispose()
  }
}

async function encode(file: File, plan: CompressPlan, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<ArrayBuffer> {
  const input = open(file)
  try {
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
    const conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: {
        width: plan.width,
        height: plan.height,
        fit: 'contain',
        codec: 'avc',
        quality: new Quality({ bitrate: plan.videoBitrate }),
        allowTransformationMetadata: false,
        forceTranscode: true,
      },
      audio: plan.audioBitrate ? { quality: new Quality({ bitrate: plan.audioBitrate }), forceTranscode: true } : { discard: true },
      showWarnings: false,
    })

    // Never hand back a film that has lost its picture or its sound.
    const kept = conversion.utilizedTracks
    if (!conversion.isValid || !kept.some((t) => t.isVideoTrack())) throw new ShrinkError(UNREADABLE)
    if (plan.audioBitrate && !kept.some((t) => t.isAudioTrack())) {
      throw new ShrinkError('This browser can’t keep the sound while shrinking. Try Chrome or Edge, or export a smaller file.')
    }

    conversion.onProgress = onProgress
    const stop = () => void conversion.cancel()
    signal.addEventListener('abort', stop)
    try {
      signal.throwIfAborted()
      await conversion.execute()
    } finally {
      signal.removeEventListener('abort', stop)
    }
    return output.target.buffer!
  } finally {
    input.dispose()
  }
}

/** The shrunk copy, always under limitBytes. The original file is left alone. */
export async function shrinkVideo(
  file: File,
  plan: CompressPlan,
  limitBytes: number,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<File> {
  let buffer = await encode(file, plan, onProgress, signal)
  if (buffer.byteLength > limitBytes) buffer = await encode(file, tighten(plan, buffer.byteLength, limitBytes), onProgress, signal)
  if (buffer.byteLength > limitBytes) throw new ShrinkError('It still came out too big. Export a shorter or smaller version.')
  const name = file.name.replace(/\.[^.]*$/, '') || 'film'
  return new File([buffer], `${name}.mp4`, { type: 'video/mp4' })
}
