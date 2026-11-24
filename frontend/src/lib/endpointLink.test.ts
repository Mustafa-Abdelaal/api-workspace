import { afterEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { copyEndpointLink, endpointLink } from './endpointLink'

describe('endpointLink', () => {
  afterEach(() => vi.restoreAllMocks())

  it('builds the ?p=&e= workspace address', () => {
    expect(endpointLink('proj1', 'ep1')).toBe(`${window.location.origin}/workspace?p=proj1&e=ep1`)
  })

  it('writes the link to the clipboard and toasts "Link copied"', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const success = vi.spyOn(toast, 'success').mockImplementation(() => 1)
    await copyEndpointLink('proj1', 'ep1')
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/workspace?p=proj1&e=ep1`)
    expect(success).toHaveBeenCalledWith('Link copied')
  })

  it('does not toast success when the clipboard refuses', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('no')) }, configurable: true })
    vi.spyOn(toast, 'error').mockImplementation(() => 1)
    const success = vi.spyOn(toast, 'success').mockImplementation(() => 1)
    await copyEndpointLink('proj1', 'ep1')
    expect(success).not.toHaveBeenCalled()
  })
})
