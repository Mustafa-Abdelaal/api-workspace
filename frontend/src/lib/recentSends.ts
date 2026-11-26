import { formatExactTime } from '@/lib/formatTime'
import { fuzzyWordsScore } from '@/lib/fuzzyMatch'
import type { RecentSend } from '@/lib/store'

/** How well a kept send matches a typed Search everywhere query, or `null` when it doesn't.
 *  Names are fuzzy (a slightly misremembered name still surfaces), while the method and URL are
 *  substring-only: a URL is long, so scattered letters there would match almost everything. */
export function recentSendScore(send: RecentSend, query: string): number | null {
  const nameScore = fuzzyWordsScore(send.name, query)
  if (nameScore !== null) return nameScore
  if (!query.trim()) return null
  const haystack = `${send.method} ${send.name} ${send.url}`.toLowerCase()
  const words = query.trim().toLowerCase().split(/\s+/)
  if (words.some((word) => !haystack.includes(word))) return null
  return 600 - Math.min(send.url.length, 100) / 100
}

/** The status as a short coloured number; the colour is secondary to the number itself. */
export function sendStatusClass(status: number): string {
  if (status >= 200 && status < 300) return 'text-green-700 dark:text-green-400'
  if (status >= 400 || status === 0) return 'text-red-700 dark:text-red-400'
  return 'text-amber-700 dark:text-amber-400'
}

/** Where a send went and when, for a tooltip: the shared URL, the environment and the exact time. */
export function sendTooltip(send: RecentSend): string {
  const parts = ['Load into Run', send.url]
  if (send.environmentName) parts.push(send.environmentName)
  parts.push(formatExactTime(send.sentAt))
  return parts.join(' · ')
}
