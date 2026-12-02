import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playEffect } from '@/lib/sakuga'
import { copyToClipboard } from './clipboard'

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

function stubClipboard(clipboard: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
}

describe('copyToClipboard anime effect', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('copy-pop plays on the anchor once the browser accepted the write', async () => {
    stubClipboard({ writeText: vi.fn().mockResolvedValue(undefined) })
    const button = document.createElement('button')
    await expect(copyToClipboard('abc', button)).resolves.toBe(true)
    expect(playEffect).toHaveBeenCalledTimes(1)
    expect(vi.mocked(playEffect).mock.calls[0][0]).toBe(button)
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('copy-pop')
  })

  it('plays nothing for a refused write', async () => {
    stubClipboard({ writeText: vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')) })
    await expect(copyToClipboard('abc', document.createElement('button'))).resolves.toBe(false)
    expect(playEffect).not.toHaveBeenCalled()
  })

  it('plays nothing without an anchor', async () => {
    stubClipboard({ writeText: vi.fn().mockResolvedValue(undefined) })
    await expect(copyToClipboard('abc')).resolves.toBe(true)
    expect(playEffect).not.toHaveBeenCalled()
  })
})
