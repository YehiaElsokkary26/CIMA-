import { artSeed, playbackFor, posterColors, stillKindFor } from '../src/lib/klaket'
import { previousWeekKey, weekKeyOf } from '../src/lib/votingUtils'
import { isNotFound } from '../src/lib/utils'

describe('what the play button offers', () => {
  it('offers the full film with its length', () => {
    expect(playbackFor({ videoUrl: 'film.mp4', trailerUrl: 'cut.mp4', runtime: 18 }))
      .toEqual({ src: 'film.mp4', full: true, label: 'Play 18 min' })
  })
  it('says trailer when only the trailer exists, whatever the film’s runtime', () => {
    expect(playbackFor({ trailerUrl: 'cut.mp4', runtime: 18 }))
      .toEqual({ src: 'cut.mp4', full: false, label: 'Play trailer' })
  })
  it('offers nothing when there is no video', () => {
    expect(playbackFor({ runtime: 18 })).toBeNull()
  })
})

describe('poster artwork', () => {
  it('is the same before release and after', () => {
    const preview = artSeed({ title: 'Salt and Iron ' })
    const published = artSeed({ title: 'Salt and Iron' })
    expect(stillKindFor(published)).toBe(stillKindFor(preview))
    expect(posterColors(published)).toEqual(posterColors(preview))
  })
})

describe('week keys', () => {
  it('follows the ISO year at the turn of a year, as the database does', () => {
    expect(weekKeyOf(new Date('2025-12-29T12:00:00Z'))).toBe('2026-W01')
    expect(weekKeyOf(new Date('2026-12-25T12:00:00Z'))).toBe('2026-W52')
  })
  it('names the week a winner was voted in', () => {
    expect(previousWeekKey('2026-W52')).toBe('2026-W51')
    expect(previousWeekKey('2027-W01')).toBe('2026-W53')
    expect(previousWeekKey('2026-W01')).toBe('2025-W52')
  })
})

describe('a film that is not there', () => {
  it('is told apart from a server problem', () => {
    expect(isNotFound({ response: { status: 404 } })).toBe(true)
    expect(isNotFound({ response: { status: 400, data: { code: 'INVALID_ID' } } })).toBe(true)
    expect(isNotFound({ response: { status: 500 } })).toBe(false)
    expect(isNotFound(new Error('Network Error'))).toBe(false)
  })
})
