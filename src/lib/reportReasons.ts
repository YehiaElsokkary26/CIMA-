export type ReportReason = 'stolen' | 'harassment' | 'sexual' | 'violence' | 'spam' | 'other'
export type ReportTarget = 'film' | 'note' | 'user'

/** Same list as reportSchema on the server. */
export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: 'stolen', label: 'Uses work that isn’t theirs' },
  { id: 'harassment', label: 'Harassment or hate' },
  { id: 'sexual', label: 'Sexual content' },
  { id: 'violence', label: 'Violence or threats' },
  { id: 'spam', label: 'Spam or fake account' },
  { id: 'other', label: 'Something else' },
]

export const reasonLabel = (id: ReportReason) => REPORT_REASONS.find((r) => r.id === id)?.label ?? id
