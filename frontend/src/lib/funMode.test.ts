import { afterEach, describe, expect, it, vi } from 'vitest'
import { triggerCrazyMode } from './funMode'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn() }) }))

describe('crazy mode', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const overlays = () => document.querySelectorAll('#crazy-mode-overlay')

  it('lays one overlay over the window and removes it when it wears off', () => {
    vi.useFakeTimers()
    triggerCrazyMode()
    expect(overlays()).toHaveLength(1)
    vi.advanceTimersByTime(6000)
    expect(overlays()).toHaveLength(0)
  })

  it('goes away at once when triggered again', () => {
    vi.useFakeTimers()
    triggerCrazyMode()
    triggerCrazyMode()
    expect(overlays()).toHaveLength(0)
  })
})
