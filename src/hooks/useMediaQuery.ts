import { useEffect, useState } from 'react'

const matches = (query: string) => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches

/** True while the CSS media query matches. */
export function useMediaQuery(query: string): boolean {
  const [on, setOn] = useState(() => matches(query))
  useEffect(() => {
    const mq = window.matchMedia(query)
    const update = () => setOn(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [query])
  return on
}

/** Clips start by themselves unless the person asked for less motion or to save data. */
export function useAutoplay(): boolean {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return !reduced && !net?.saveData && !/2g/.test(net?.effectiveType ?? '')
}
