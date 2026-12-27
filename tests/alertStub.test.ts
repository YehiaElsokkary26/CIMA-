import { describe, expect, it } from 'vitest'
import { alertStub } from '../src/lib/alertStub'

describe('alertStub', () => {
  it('shows the number of new alerts', () => {
    expect(alertStub(3)).toEqual({ count: '3', word: 'new' })
  })

  it('has no number when nothing is new', () => {
    expect(alertStub(0)).toEqual({ count: null, word: 'alerts' })
  })

  it('caps a long count so the stub stays narrow', () => {
    expect(alertStub(10)).toEqual({ count: '9+', word: 'new' })
  })
})
