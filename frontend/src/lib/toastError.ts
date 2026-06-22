import { toast } from 'sonner'
import { ApiError } from '@/lib/api'

export function toastApiError(error: unknown): void {
  if (error instanceof ApiError && error.status === 422) return
  const description = error instanceof ApiError ? String(error.status) : undefined
  toast.error('Something went wrong. Try again.', { description })
}
