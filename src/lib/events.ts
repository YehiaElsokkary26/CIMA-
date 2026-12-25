/** Festival events: the shapes the API returns, and two small rules for the screen. */
import type { Film } from '@/types'

export interface FestivalEvent {
  id: string
  name: string
  tagline?: string
  startsAt: string
  endsAt: string
  status: 'upcoming' | 'open' | 'closed'
  filmCount: number
}

export interface FestivalEventDetail extends FestivalEvent {
  categories: { id: string; name: string }[]
  films: Film[]
  /** Award id → the film you voted for. */
  myVotes: Record<string, string>
  /** Only once voting has closed. More than one film for an award is a tie. */
  results?: Record<string, { filmId: string; votes: number }[]>
}

export const DEFAULT_AWARDS = ['Best film', 'Best director', 'Best cinematography', 'Best editing', 'Best sound']

/** The one asked for; otherwise open for voting, then the latest results, then what's next. */
export function pickEvent<T extends { id: string; status: FestivalEvent['status'] }>(events: T[], wanted?: string | null): T | undefined {
  return events.find((e) => e.id === wanted)
    ?? events.find((e) => e.status === 'open')
    ?? events.find((e) => e.status === 'closed')
    ?? events[0]
}

export function timeLeft(until: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((new Date(until).getTime() - now) / 60000))
  const hours = Math.floor(minutes / 60)
  return hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : `${hours}h ${minutes % 60}m`
}
