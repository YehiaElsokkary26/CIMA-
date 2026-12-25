// ─── Week key ─────────────────────────────────────────────────────────────────

export function getCurrentWeekKey(): string {
  return weekKeyOf(new Date())
}

/** ISO week of a date (UTC), the same as the database's IYYY-"W"IW. */
export function weekKeyOf(now: Date): string {
  const day = now.getUTCDay() // 0=Sun … 6=Sat
  const daysToMonday = day === 0 ? -6 : 1 - day
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysToMonday),
  )

  // ISO week: a week belongs to the year of its Thursday, and the week
  // containing Jan 4 is always week 1.
  const year = new Date(monday.getTime() + 3 * 864e5).getUTCFullYear()
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const dayOfJan4 = jan4.getUTCDay() || 7
  const weekOneStart = new Date(jan4)
  weekOneStart.setUTCDate(jan4.getUTCDate() + 1 - dayOfJan4)

  const weekNum =
    Math.floor((monday.getTime() - weekOneStart.getTime()) / (7 * 864e5)) + 1

  return `${year}-W${String(weekNum).padStart(2, '0')}`
}

/** "2027-W01" → "2026-W53". A winner is voted in the week before it holds the title. */
export function previousWeekKey(weekKey = getCurrentWeekKey()): string {
  const [year, week] = weekKey.split('-W').map(Number)
  const jan4 = new Date(Date.UTC(year, 0, 4))
  // The Thursday of the week before the one asked about.
  const thursday = jan4.getTime() + (3 - ((jan4.getUTCDay() + 6) % 7) + (week - 2) * 7) * 864e5
  return weekKeyOf(new Date(thursday))
}

// ─── Countdown ────────────────────────────────────────────────────────────────

export function getMsUntilNextWeek(): number {
  const now = new Date()
  const day = now.getUTCDay()
  const daysUntilMonday = day === 0 ? 1 : 8 - day
  const nextMonday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntilMonday),
  )
  return Math.max(0, nextMonday.getTime() - now.getTime())
}

export function getWeekCountdown(): string {
  const ms = getMsUntilNextWeek()
  const totalSecs = Math.floor(ms / 1000)
  const days = Math.floor(totalSecs / 86400)
  const hours = Math.floor((totalSecs % 86400) / 3600)
  const mins = Math.floor((totalSecs % 3600) / 60)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}
