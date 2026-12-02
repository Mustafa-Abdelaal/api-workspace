import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { toast } from 'sonner'
import { CopyValueButton } from './CopyValueButton'
import { COPY_FAILED_MESSAGE } from '@/lib/clipboard'
import { playEffect } from '@/lib/sakuga'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const writeTextMock = vi.fn().mockResolvedValue(undefined)

describe('CopyValueButton', () => {
  beforeEach(() => {
    // jsdom exposes clipboard on the prototype as non-writable; shadow it on
    // the instance so writeText can be spied on without touching the prototype.
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })
    writeTextMock.mockClear()
  })

  it('plays copy-pop on the button once the browser accepted the copy', async () => {
    render(<CopyValueButton value="x" />)
    const button = screen.getByRole('button', { name: 'Copy header value' })
    await act(async () => {
      fireEvent.click(button)
    })
    expect(playEffect).toHaveBeenCalledWith(button, 'copy-pop')
  })

  // ── Happy path ─────────────────────────────────────────────────────────────

  it('copies the given value to the clipboard when clicked', () => {
    render(<CopyValueButton value="Bearer abc123" />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy header value' }))
    expect(writeTextMock).toHaveBeenCalledWith('Bearer abc123')
  })

  // ── Feedback state ─────────────────────────────────────────────────────────

  it('swaps to a check icon after copying, then reverts after the timeout', async () => {
    vi.useFakeTimers()
    const { container } = render(<CopyValueButton value="x" />)
    const button = screen.getByRole('button', { name: 'Copy header value' })

    expect(container.querySelector('.text-emerald-500')).not.toBeInTheDocument()

    // The check waits for the browser to accept the write, a microtask after the click.
    await act(async () => {
      fireEvent.click(button)
    })
    expect(container.querySelector('.text-emerald-500')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1200)
    })
    expect(container.querySelector('.text-emerald-500')).not.toBeInTheDocument()

    vi.useRealTimers()
  })

  it('leaves no revert timer behind once it unmounts, so nothing fires after a test environment closes', async () => {
    vi.useFakeTimers()
    const { unmount } = render(<CopyValueButton value="x" />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy header value' }))
    })
    expect(vi.getTimerCount()).toBe(1)

    unmount()
    expect(vi.getTimerCount()).toBe(0)

    vi.useRealTimers()
  })

  it('restarts the revert timer on a second copy instead of stacking a second one', async () => {
    vi.useFakeTimers()
    const { container } = render(<CopyValueButton value="x" />)
    const button = screen.getByRole('button', { name: 'Copy header value' })

    await act(async () => {
      fireEvent.click(button)
    })
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    await act(async () => {
      fireEvent.click(button)
    })
    expect(vi.getTimerCount()).toBe(1)

    // 1200 ms after the first copy the check is still showing: the second copy reset the timer.
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(container.querySelector('.text-emerald-500')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(container.querySelector('.text-emerald-500')).not.toBeInTheDocument()

    vi.useRealTimers()
  })

  it('shows no check and says so when the browser refuses the write', async () => {
    writeTextMock.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'))
    const toastError = vi.spyOn(toast, 'error')
    const { container } = render(<CopyValueButton value="x" />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy header value' }))
    })

    expect(container.querySelector('.text-emerald-500')).not.toBeInTheDocument()
    expect(toastError).toHaveBeenCalledWith(COPY_FAILED_MESSAGE)
    toastError.mockRestore()
  })

  // ── Boundary edge case ─────────────────────────────────────────────────────

  it('copies an empty string without throwing', () => {
    render(<CopyValueButton value="" />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy header value' }))
    expect(writeTextMock).toHaveBeenCalledWith('')
  })

  // ── Custom label ─────────────────────────────────────────────────────────

  it('uses a custom label in its accessible name and tooltip when given one', () => {
    render(<CopyValueButton value="data.items[0].id" label="JSON path" />)
    const button = screen.getByRole('button', { name: 'Copy JSON path' })
    expect(button).toHaveAttribute('title', 'Copy JSON path')
    fireEvent.click(button)
    expect(writeTextMock).toHaveBeenCalledWith('data.items[0].id')
  })
})
