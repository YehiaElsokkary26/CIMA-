import { describe, expect, it } from 'vitest'
import { showsVoteStrip } from '../src/lib/voteStrip'

const open = { pathname: '/home', entries: 2, voted: false }

describe('the vote strip above the tab bar', () => {
  it('shows on Home while there is a vote to cast', () => {
    expect(showsVoteStrip(open)).toBe(true)
  })

  it('goes away once you have voted', () => {
    expect(showsVoteStrip({ ...open, voted: true })).toBe(false)
  })

  it('stays hidden when nothing is entered this week', () => {
    expect(showsVoteStrip({ ...open, entries: 0 })).toBe(false)
  })

  it('only shows on Home, so it never covers a player or a form', () => {
    for (const pathname of ['/explore', '/events', '/upload', '/profile/me', '/film/abc']) {
      expect(showsVoteStrip({ ...open, pathname })).toBe(false)
    }
  })
})
