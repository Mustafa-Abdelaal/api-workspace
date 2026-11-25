import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { isMacPlatform } from '@/lib/platform'
import { playEffect } from '@/lib/sakuga'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
import type { ExecutionResponse } from '@/types/execution'
import { SendButton } from './SendButton'

vi.mock('@/lib/platform', () => ({ isMacPlatform: vi.fn(() => false) }))
vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()) }))

describe('SendButton', () => {
  // ── Label ─────────────────────────────────────────────────────────────────

  it('shows "Send" label when not loading', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
    expect(screen.getByRole('button', { name: 'Send request' })).toHaveTextContent('Send')
  })

  it('shows "Sending…" label while loading', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={true} />)
    expect(screen.getByRole('button', { name: 'Sending request' })).toHaveTextContent('Sending…')
  })

  // ── Shortcut hint ───────────────────────────────────────────────────────────

  describe('shortcut hint', () => {
    afterEach(() => {
      vi.mocked(isMacPlatform).mockReturnValue(false)
    })

    it('names Ctrl+Enter off a Mac', () => {
      renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
      expect(screen.getByRole('button', { name: 'Send request' })).toHaveAttribute('title', 'Send (Ctrl+↵)')
    })

    it('names ⌘Enter on a Mac', () => {
      vi.mocked(isMacPlatform).mockReturnValue(true)
      renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
      expect(screen.getByRole('button', { name: 'Send request' })).toHaveAttribute('title', 'Send (⌘↵)')
    })
  })

  // ── Disabled state ────────────────────────────────────────────────────────

  it('is enabled when isLoading is false', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
    expect(screen.getByRole('button', { name: 'Send request' })).not.toBeDisabled()
  })

  it('is disabled while isLoading is true', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={true} />)
    expect(screen.getByRole('button', { name: 'Sending request' })).toBeDisabled()
  })

  // ── Stop ──────────────────────────────────────────────────────────────────

  it('turns into an enabled Stop button while loading when onCancel is given', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={true} onCancel={onCancel} />)

    const stop = screen.getByRole('button', { name: 'Stop request' })
    expect(stop).not.toBeDisabled()
    await user.click(stop)
    expect(onCancel).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Sending request' })).not.toBeInTheDocument()
  })

  it('stays a Send button when not loading, even with onCancel', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} onCancel={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Send request' })).toBeInTheDocument()
  })

  // ── Click behaviour ───────────────────────────────────────────────────────

  it('calls onSend when clicked while not loading', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()
    renderWithProviders(<SendButton onSend={onSend} isLoading={false} />)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(onSend).toHaveBeenCalledOnce()
  })

  it('does not call onSend when clicked while loading (button disabled)', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()
    renderWithProviders(<SendButton onSend={onSend} isLoading={true} />)

    await user.click(screen.getByRole('button', { name: 'Sending request' }))

    expect(onSend).not.toHaveBeenCalled()
  })

  // ── Effects ───────────────────────────────────────────────────────────────

  describe('effects', () => {
    const TAB_ID = 'tab-send-button-effects-test'

    function response(status: number): ExecutionResponse {
      return { status, statusText: '', headers: {}, body: '', durationMs: 5 }
    }

    function sendButton() {
      return screen.getByRole('button', { name: 'Send request' })
    }

    beforeEach(() => {
      vi.mocked(playEffect).mockClear()
      resetExecutionStore()
    })

    it('plays send-ok when a Send lands with a 2xx', () => {
      renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} tabId={TAB_ID} />)

      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(201)))

      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
      expect(vi.mocked(playEffect)).toHaveBeenCalledWith(sendButton(), 'send-ok')
    })

    it('plays send-fail when a Send lands with a 4xx or 5xx', () => {
      renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} tabId={TAB_ID} />)

      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(404)))

      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
      expect(vi.mocked(playEffect)).toHaveBeenLastCalledWith(sendButton(), 'send-fail')

      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(500)))

      const button = sendButton()
      expect(vi.mocked(playEffect).mock.calls).toEqual([
        [button, 'send-fail'],
        [button, 'send-fail'],
      ])
    })

    it('plays nothing on a network error, then plays for the next 2xx', () => {
      renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} tabId={TAB_ID} />)

      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setError(TAB_ID, 'Network Error', true))
      expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(200)))

      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
      expect(vi.mocked(playEffect)).toHaveBeenCalledWith(sendButton(), 'send-ok')
    })

    it('plays nothing for a 3xx, then plays for the next 2xx', () => {
      renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} tabId={TAB_ID} />)

      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(302)))
      expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(200)))

      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
      expect(vi.mocked(playEffect)).toHaveBeenCalledWith(sendButton(), 'send-ok')
    })

    it('plays nothing when the Send is stopped, even if the tab goes back to a success', () => {
      renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} tabId={TAB_ID} />)

      // The tab showed a success before the Send: no loading transition, so nothing plays.
      act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(200)))
      expect(vi.mocked(playEffect)).not.toHaveBeenCalled()
      const previousSuccess = useExecutionStore.getState().tabs[TAB_ID]

      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setStopped(TAB_ID, previousSuccess))
      expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(200)))

      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
      expect(vi.mocked(playEffect)).toHaveBeenCalledWith(sendButton(), 'send-ok')
    })

    it('plays nothing when the tab switches from a loading one to a finished one', () => {
      const OTHER_TAB_ID = 'tab-send-button-effects-other'
      const { rerender } = renderWithProviders(
        <SendButton onSend={vi.fn()} isLoading={false} tabId={TAB_ID} />,
      )
      act(() => useExecutionStore.getState().setLoading(TAB_ID))

      // The reused button now shows a tab that already has a result: no Send happened here.
      act(() => useExecutionStore.getState().setSuccess(OTHER_TAB_ID, response(200)))
      rerender(<SendButton onSend={vi.fn()} isLoading={false} tabId={OTHER_TAB_ID} />)
      expect(vi.mocked(playEffect)).not.toHaveBeenCalled()

      act(() => useExecutionStore.getState().setLoading(OTHER_TAB_ID))
      act(() => useExecutionStore.getState().setSuccess(OTHER_TAB_ID, response(200)))

      expect(vi.mocked(playEffect)).toHaveBeenCalledOnce()
      expect(vi.mocked(playEffect)).toHaveBeenCalledWith(sendButton(), 'send-ok')
    })
  })
})
