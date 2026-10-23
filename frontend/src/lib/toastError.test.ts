import { describe, expect, it, vi, beforeEach } from 'vitest'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api'
import { toastApiError, toastSaveError } from './toastError'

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

describe('toastSaveError', () => {
  beforeEach(() => {
    vi.mocked(toast.error).mockClear()
  })

  it('names the first validation message of a 422', () => {
    toastSaveError(new ApiError(422, { message: 'Invalid', errors: { value: ['The value field is required.'] } }), 'Header')
    expect(toast.error).toHaveBeenCalledWith('Header not saved: The value field is required.')
  })

  it('falls back to the message when a 422 carries no field errors', () => {
    toastSaveError(new ApiError(422, { message: 'Invalid' }), 'Base URL')
    expect(toast.error).toHaveBeenCalledWith('Base URL not saved: Invalid')
  })

  it('reports any other error like toastApiError', () => {
    toastSaveError(new ApiError(500, { message: 'Server error' }), 'Header')
    expect(toast.error).toHaveBeenCalledWith('500 — Server error', { description: undefined })
  })
})
