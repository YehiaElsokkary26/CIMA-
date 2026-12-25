import { pickEvent, timeLeft } from '../src/lib/events'

const ev = (id: string, status: 'upcoming' | 'open' | 'closed') => ({ id, status })

describe('which event the Events page shows', () => {
  // The list arrives newest first.
  const list = [ev('next', 'upcoming'), ev('now', 'open'), ev('last', 'closed'), ev('older', 'closed')]

  it('opens on the one you can vote in, else the latest results, else what is coming', () => {
    expect(pickEvent(list)?.id).toBe('now')
    expect(pickEvent([list[0], list[2], list[3]])?.id).toBe('last')
    expect(pickEvent([list[0]])?.id).toBe('next')
    expect(pickEvent([])).toBeUndefined()
  })

  it('opens the one asked for, when it exists', () => {
    expect(pickEvent(list, 'older')?.id).toBe('older')
    expect(pickEvent(list, 'gone')?.id).toBe('now')
  })

  it('says how long is left in days and hours, then hours and minutes', () => {
    const now = new Date('2026-12-25T12:00:00Z').getTime()
    expect(timeLeft('2026-12-28T17:00:00Z', now)).toBe('3d 5h')
    expect(timeLeft('2026-12-25T14:30:00Z', now)).toBe('2h 30m')
    expect(timeLeft('2026-12-25T11:00:00Z', now)).toBe('0h 0m')
  })
})
