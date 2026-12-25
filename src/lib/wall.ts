/** The Home wall: cards of different heights, packed into columns. */

/** Card picture shapes. `height` is the picture's height for a width of 1. */
const SHAPES = [
  { className: 'aspect-[3/4]', height: 4 / 3 },
  { className: 'aspect-square', height: 1 },
  { className: 'aspect-[2/3]', height: 3 / 2 },
  { className: 'aspect-[4/5]', height: 5 / 4 },
]

/** The same film always gets the same shape. */
export function pinShape(id: string) {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return SHAPES[hash % SHAPES.length]
}

/** Each card goes under the shortest column (the leftmost, if level). */
export function packColumns<T>(cards: T[], count: number, heightOf: (card: T) => number): T[][] {
  const columns: T[][] = Array.from({ length: count }, () => [])
  const heights = new Array<number>(count).fill(0)
  for (const card of cards) {
    const i = heights.indexOf(Math.min(...heights))
    columns[i].push(card)
    heights[i] += heightOf(card)
  }
  return columns
}
