import { toast } from 'sonner'
import { ApiError } from '@/lib/api'

export function toastApiError(error: unknown): void {
  if (error instanceof ApiError && error.status === 422) return

  if (error instanceof ApiError) {
    const desc = error.payload.errors
      ? Object.entries(error.payload.errors)
          .map(([field, msgs]) => `${field}: ${msgs.join(', ')}`)
          .join(' · ')
      : undefined
    toast.error(`${error.status} — ${error.payload.message}`, { description: desc })
    return
  }

  const message = error instanceof Error ? error.message : String(error)
  toast.error(message)
}
