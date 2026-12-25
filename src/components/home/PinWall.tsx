import type { ReactNode } from 'react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { packColumns } from '@/lib/wall'

export interface Pin {
  key: string
  /** Rough height for a width of 1, to keep the columns level. */
  height: number
  node: ReactNode
}

export default function PinWall({ pins }: { pins: Pin[] }) {
  const sm = useMediaQuery('(min-width: 640px)')
  const lg = useMediaQuery('(min-width: 1024px)')
  const xl = useMediaQuery('(min-width: 1440px)')
  const count = xl ? 5 : lg ? 4 : sm ? 3 : 2

  return (
    <div className="flex items-start gap-2.5 sm:gap-3.5">
      {packColumns(pins, count, (p) => p.height).map((column, i) => (
        <div key={i} className="flex-1 min-w-0 flex flex-col gap-3.5">
          {column.map((p) => <div key={p.key}>{p.node}</div>)}
        </div>
      ))}
    </div>
  )
}
