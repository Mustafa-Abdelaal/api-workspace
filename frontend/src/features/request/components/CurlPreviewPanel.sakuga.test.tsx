import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { playEffect } from '@/lib/sakuga'
import { CurlPreviewPanel } from './CurlPreviewPanel'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

describe('CurlPreviewPanel anime effects', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true })
  })

  it('copy-pop plays on the Copy button after a successful copy', async () => {
    render(<CurlPreviewPanel curl="curl 'https://api.example.com/test'" onClose={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'Copy cURL command' })
    fireEvent.click(button)
    await waitFor(() => expect(playEffect).toHaveBeenCalledTimes(1))
    expect(vi.mocked(playEffect).mock.calls[0][0]).toBe(button)
    expect(vi.mocked(playEffect).mock.calls[0][1]).toBe('copy-pop')
  })
})
