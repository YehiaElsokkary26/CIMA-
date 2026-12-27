import { planCompression, tighten } from '../src/lib/compressPlan'

const LIMIT = 50 * 1024 * 1024
const hd = { width: 1920, height: 1080, hasAudio: true }
const plannedBytes = (seconds: number, p: { videoBitrate: number; audioBitrate: number }) =>
  ((p.videoBitrate + p.audioBitrate) * seconds) / 8

describe('how a too-big video gets shrunk', () => {
  it('uses most of the limit and leaves headroom under it', () => {
    const plan = planCompression({ ...hd, seconds: 60 }, LIMIT)!
    expect(plannedBytes(60, plan)).toBeLessThanOrEqual(LIMIT * 0.9)
    expect(plannedBytes(60, plan)).toBeGreaterThan(LIMIT * 0.75)
  })

  it.each([
    [60, 1920, 1080],
    [180, 1280, 720],
    [360, 854, 480],
    [600, 640, 360],
  ])('gives a %d second film a picture of %d×%d', (seconds, width, height) => {
    expect(planCompression({ ...hd, seconds }, LIMIT)).toMatchObject({ width, height })
  })

  it('sizes square and upright videos by their short side', () => {
    expect(planCompression({ width: 1080, height: 1080, hasAudio: true, seconds: 180 }, LIMIT)).toMatchObject({ width: 720, height: 720 })
    expect(planCompression({ width: 1080, height: 1920, hasAudio: true, seconds: 180 }, LIMIT)).toMatchObject({ width: 720, height: 1280 })
  })

  it('never makes a small video bigger, and keeps the sides even', () => {
    expect(planCompression({ width: 641, height: 359, hasAudio: true, seconds: 10 }, LIMIT)).toMatchObject({ width: 642, height: 360 })
  })

  it('does not spend more than 8 Mbps on a very short clip', () => {
    expect(planCompression({ ...hd, seconds: 2 }, LIMIT)!.videoBitrate).toBe(8_000_000)
  })

  it('spends nothing on sound when there is none', () => {
    expect(planCompression({ ...hd, hasAudio: false, seconds: 60 }, LIMIT)!.audioBitrate).toBe(0)
  })

  it.each([1800, 0, Infinity, NaN])('says no when %d seconds cannot fit at a watchable quality', (seconds) => {
    expect(planCompression({ ...hd, seconds }, LIMIT)).toBeNull()
  })

  it('lowers the bitrate when the first try still came out too big', () => {
    const plan = planCompression({ ...hd, seconds: 180 }, LIMIT)!
    const second = tighten(plan, 60 * 1024 * 1024, LIMIT)
    expect(second.videoBitrate).toBeLessThan(plan.videoBitrate * 0.8)
    expect(second.width).toBe(plan.width)
  })
})
