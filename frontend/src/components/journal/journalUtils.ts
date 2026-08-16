import { METHOD_COLORS } from '@/components/MethodBadge'
import type { HttpMethod } from '@/types/endpoint'

export function statusColorClass(status: number): string {
  if (status === 0) return 'text-muted-foreground'
  if (status < 300) return 'text-green-700 dark:text-green-400'
  if (status < 400) return 'text-blue-700 dark:text-blue-400'
  if (status < 500) return 'text-yellow-700 dark:text-yellow-400'
  return 'text-red-700 dark:text-red-400'
}

export function methodColorClass(method: string): string {
  return METHOD_COLORS[method.toUpperCase() as HttpMethod] ?? 'text-muted-foreground'
}

export function formatTimestamp(iso: string): string {
  try {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return iso
    const now = new Date()
    const isToday = date.toDateString() === now.toDateString()
    const time = date.toLocaleTimeString(undefined, { hour12: false })
    if (isToday) return time
    const day = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    return `${day}, ${time}`
  } catch {
    return iso
  }
}
