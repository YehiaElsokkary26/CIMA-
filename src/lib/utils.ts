import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** "1 vote", "3 votes", "1,200 films": a count with the right word. */
/** The API says this thing doesn't exist (or the address isn't a real id). */
export function isNotFound(err: unknown): boolean {
  const res = (err as { response?: { status?: number; data?: { code?: string } } } | null)?.response
  return res?.status === 404 || res?.data?.code === 'INVALID_ID'
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`
}

export function formatRuntime(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}m`
  return `${h}h ${m}m`
}

export function formatTimeAgo(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date
  const now = new Date()
  const diff = Math.floor((now.getTime() - d.getTime()) / 1000)

  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export const GENRES = [
  'Drama', 'Documentary', 'Horror', 'Comedy', 'Thriller',
  'Sci-Fi', 'Romance', 'Action', 'Animation', 'Experimental',
  'Short', 'Music Video', 'Western', 'Neo-Noir',
]
