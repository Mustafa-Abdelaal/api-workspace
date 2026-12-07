import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { resetUIStore, useUIStore } from '@/lib/store'
import { useSendActiveRequestCommand } from './useSendActiveRequestCommand'

describe('useSendActiveRequestCommand (Search everywhere "Send request")', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('sends once per command for its tab, never on a plain mount', () => {
    const send = vi.fn()
    renderHook(() => useSendActiveRequestCommand('tab-a', send))
    expect(send).not.toHaveBeenCalled()

    act(() => useUIStore.getState().triggerSendActiveRequest('tab-a'))
    expect(send).toHaveBeenCalledTimes(1)
    act(() => useUIStore.getState().triggerSendActiveRequest('tab-a'))
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('answers a command issued before the panel mounted (the Run view opening for it), exactly once', () => {
    act(() => useUIStore.getState().triggerSendActiveRequest('tab-a'))
    const send = vi.fn()
    const { unmount } = renderHook(() => useSendActiveRequestCommand('tab-a', send))
    expect(send).toHaveBeenCalledTimes(1)

    unmount()
    const again = vi.fn()
    renderHook(() => useSendActiveRequestCommand('tab-a', again))
    expect(again).not.toHaveBeenCalled()
  })

  it('with a split open, the other pane\'s panel leaves the command for the pane that owns it', () => {
    useUIStore.setState({ activeTabId: 'tab-b' })
    const sendA = vi.fn()
    const sendB = vi.fn()
    // The first pane's panel mounts (and runs its effect) before the second pane's.
    renderHook(() => useSendActiveRequestCommand('tab-a', sendA))
    renderHook(() => useSendActiveRequestCommand('tab-b', sendB))

    act(() => useUIStore.getState().triggerSendActiveRequest('tab-b'))
    expect(sendA).not.toHaveBeenCalled()
    expect(sendB).toHaveBeenCalledTimes(1)
  })

  it('a pending command for another tab is retired unsent, and does not fire when its tab comes back', () => {
    useUIStore.setState({ activeTabId: 'tab-b' })
    act(() => useUIStore.getState().triggerSendActiveRequest('tab-a'))
    const sendB = vi.fn()
    const b = renderHook(() => useSendActiveRequestCommand('tab-b', sendB))
    expect(sendB).not.toHaveBeenCalled()
    b.unmount()

    const sendA = vi.fn()
    renderHook(() => useSendActiveRequestCommand('tab-a', sendA))
    expect(sendA).not.toHaveBeenCalled()
  })
})
