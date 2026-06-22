import { describe, expect, it, vi, beforeEach } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api'
import { toastApiError } from './toastError'

vi.mock('sonner', () => ({
  toast: { error: vi.fn() },
}))

describe('toastApiError', () => {
  beforeEach(() => {
    vi.mocked(toast.error).mockClear()
  })

  // ── Blocked path — 422 is suppressed ─────────────────────────────────────

  it('does not fire a toast for 422 ApiError (inline validation handles it)', () => {
    toastApiError(new ApiError(422, { message: 'Unprocessable' }))
    expect(toast.error).not.toHaveBeenCalled()
  })

  // ── Allowed path — non-422 fires error toast ──────────────────────────────

  it('fires toast.error for a 500 ApiError with the status as description', () => {
    toastApiError(new ApiError(500, { message: 'Server error' }))
    expect(toast.error).toHaveBeenCalledOnce()
    expect(toast.error).toHaveBeenCalledWith(
      'Something went wrong. Try again.',
      { description: '500' },
    )
  })

  it('fires toast.error for a 401 ApiError', () => {
    toastApiError(new ApiError(401, { message: 'Unauthorized' }))
    expect(toast.error).toHaveBeenCalledOnce()
    expect(toast.error).toHaveBeenCalledWith(
      'Something went wrong. Try again.',
      { description: '401' },
    )
  })

  it('fires toast.error for a non-ApiError (network failure) with no description', () => {
    toastApiError(new Error('Failed to fetch'))
    expect(toast.error).toHaveBeenCalledOnce()
    expect(toast.error).toHaveBeenCalledWith(
      'Something went wrong. Try again.',
      { description: undefined },
    )
  })
})
