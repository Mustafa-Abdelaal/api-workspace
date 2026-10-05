const UNITS: { unit: Intl.RelativeTimeFormatUnit; ms: number }[] = [
  { unit: 'year', ms: 365 * 24 * 60 * 60 * 1000 },
  { unit: 'month', ms: 30 * 24 * 60 * 60 * 1000 },
  { unit: 'day', ms: 24 * 60 * 60 * 1000 },
  { unit: 'hour', ms: 60 * 60 * 1000 },
  { unit: 'minute', ms: 60 * 1000 },
]

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

/** "2 hours ago", "yesterday", "just now" — a timestamp as a person reads it. Pair it with
 *  `formatExactTime` in a `title` so the precise moment is one hover away. Past a week it falls
 *  back to the date, since "3 weeks ago" says less than "Sep 14". */
export function formatRelativeTime(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return iso
  const diff = then - now
  if (Math.abs(diff) < 60 * 1000) return 'just now'
  if (Math.abs(diff) >= 7 * 24 * 60 * 60 * 1000) {
    const sameYear = new Date(then).getFullYear() === new Date(now).getFullYear()
    return new Date(then).toLocaleDateString('en', sameYear
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' })
  }
  const { unit, ms } = UNITS.find((u) => Math.abs(diff) >= u.ms) ?? UNITS[UNITS.length - 1]
  return relative.format(Math.trunc(diff / ms), unit)
}

/** The full local date and time, for a tooltip. */
export function formatExactTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
}
