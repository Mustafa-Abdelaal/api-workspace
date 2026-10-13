import { afterEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { COPY_FAILED_MESSAGE, copyToClipboard } from './clipboard'

function stubClipboard(clipboard: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
}

describe('copyToClipboard', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('resolves true once the browser accepts the write, without a toast', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard({ writeText })
    const toastError = vi.spyOn(toast, 'error')

    await expect(copyToClipboard('abc')).resolves.toBe(true)

    expect(writeText).toHaveBeenCalledWith('abc')
    expect(toastError).not.toHaveBeenCalled()
  })

  it('resolves false and says why when the browser refuses the write', async () => {
    stubClipboard({ writeText: vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')) })
    const toastError = vi.spyOn(toast, 'error')

    await expect(copyToClipboard('abc')).resolves.toBe(false)

    expect(toastError).toHaveBeenCalledWith(COPY_FAILED_MESSAGE)
  })

  it('resolves false when there is no Clipboard API at all (an insecure context)', async () => {
    stubClipboard(undefined)
    const toastError = vi.spyOn(toast, 'error')

    await expect(copyToClipboard('abc')).resolves.toBe(false)

    expect(toastError).toHaveBeenCalledWith(COPY_FAILED_MESSAGE)
  })
})
