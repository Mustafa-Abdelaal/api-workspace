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

  // ── Allowed path — full unmasked message shown ────────────────────────────

  it('fires toast.error for a 500 ApiError with status + full message', () => {
    toastApiError(new ApiError(500, { message: 'Server error' }))
    expect(toast.error).toHaveBeenCalledOnce()
    expect(toast.error).toHaveBeenCalledWith('500 — Server error', { description: undefined })
  })

  it('fires toast.error for a 401 ApiError with status + full message', () => {
    toastApiError(new ApiError(401, { message: 'Unauthorized' }))
    expect(toast.error).toHaveBeenCalledOnce()
    expect(toast.error).toHaveBeenCalledWith('401 — Unauthorized', { description: undefined })
  })

  it('includes validation field errors as description when present', () => {
    toastApiError(new ApiError(500, {
      message: 'The given data was invalid.',
      errors: { email: ['Already taken.'], name: ['Required.'] },
    }))
    expect(toast.error).toHaveBeenCalledOnce()
    expect(toast.error).toHaveBeenCalledWith(
      '500 — The given data was invalid.',
      { description: 'email: Already taken. · name: Required.' },
    )
  })

  it('fires toast.error for a non-ApiError (network failure) with raw message', () => {
    toastApiError(new Error('Failed to fetch'))
    expect(toast.error).toHaveBeenCalledOnce()
    expect(toast.error).toHaveBeenCalledWith('Failed to fetch')
  })
})
