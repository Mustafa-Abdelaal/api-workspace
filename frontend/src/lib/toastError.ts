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

/** For a save with no inline error display: like `toastApiError`, but a 422 names the server's
 * first validation message ("Header not saved: …") instead of failing silently. */
export function toastSaveError(error: unknown, what: string): void {
  if (error instanceof ApiError && error.status === 422) {
    const first = Object.values(error.payload.errors ?? {})[0]?.[0] ?? error.payload.message
    toast.error(`${what} not saved: ${first}`)
    return
  }
  toastApiError(error)
}

/** Like `toastSaveError`, for a delete: a 422 names the server's reason ("… not deleted: …"). */
export function toastDeleteError(error: unknown, what: string): void {
  if (error instanceof ApiError && error.status === 422) {
    const first = Object.values(error.payload.errors ?? {})[0]?.[0] ?? error.payload.message
    toast.error(`${what} not deleted: ${first}`)
    return
  }
  toastApiError(error)
}
