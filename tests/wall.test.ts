import { packColumns, pinShape } from '../src/lib/wall'

describe('Home wall', () => {
  it('puts each card under the shortest column, so the newest stay at the top', () => {
    const cards = [{ id: 'a', h: 3 }, { id: 'b', h: 1 }, { id: 'c', h: 1 }, { id: 'd', h: 1 }]
    expect(packColumns(cards, 2, (c) => c.h).map((col) => col.map((c) => c.id))).toEqual([['a'], ['b', 'c', 'd']])
  })

  it('reads left to right across the top row', () => {
    expect(packColumns([1, 2, 3], 3, () => 1)).toEqual([[1], [2], [3]])
  })

  it('gives a film the same card shape every time, and not every film the same one', () => {
    expect(pinShape('film-1')).toEqual(pinShape('film-1'))
    expect(new Set(Array.from({ length: 30 }, (_, i) => pinShape(`film-${i}`).className)).size).toBeGreaterThan(2)
  })
})
