/** "15 Dec 2026, 14:32", in the reader's own format. */
export function describeTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'an unknown time' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

/** "14:32", in the reader's own format. */
export function describeClock(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { timeStyle: 'short' })
}
