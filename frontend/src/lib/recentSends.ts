import { formatExactTime } from '@/lib/formatTime'
import type { RecentSend } from '@/lib/store'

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
