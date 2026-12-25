import { clipSource, clipStartFor } from '../src/lib/klaket'
import { CLIP_SECONDS } from '../src/lib/looks'

describe('Explore clips', () => {
  it('are 10 to 15 seconds long', () => {
    expect(CLIP_SECONDS).toBeGreaterThanOrEqual(10)
    expect(CLIP_SECONDS).toBeLessThanOrEqual(15)
  })

  it('play the trailer, or a piece of the film when there is no trailer', () => {
    expect(clipSource({ trailerUrl: 't.mp4', videoUrl: 'f.mp4' })).toEqual({ src: 't.mp4', from: 'trailer' })
    expect(clipSource({ videoUrl: 'f.mp4' })).toEqual({ src: 'f.mp4', from: 'film' })
    expect(clipSource({})).toBeNull()
  })

  it('move on to the film when the trailer will not load', () => {
    expect(clipSource({ trailerUrl: 't.mp4', videoUrl: 'f.mp4' }, ['t.mp4'])).toEqual({ src: 'f.mp4', from: 'film' })
    expect(clipSource({ trailerUrl: 't.mp4' }, ['t.mp4'])).toBeNull()
  })

  it('start where the maker chose in a trailer, and past the opening of a film', () => {
    expect(clipStartFor('trailer', 8, 60)).toBe(8)
    expect(clipStartFor('trailer', 70, 60)).toBe(0)
    expect(clipStartFor('film', 8, 600)).toBe(90)
    expect(clipStartFor('film', undefined, 18)).toBeCloseTo(2.7)
    expect(clipStartFor('film', undefined, 12)).toBe(0)
    expect(clipStartFor('film', undefined, Infinity)).toBe(0)
  })
})
