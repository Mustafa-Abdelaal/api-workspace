import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { playEffect } from '@/lib/sakuga'
import { BROWSER_CONNECT_FAILED_MESSAGE } from '@/lib/requestDispatcher'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
import type { ExecutionResponse, JournalEntry } from '@/types/execution'
import { ResponseViewer } from './ResponseViewer'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const TAB_ID = 'rv-sakuga-tab'

function response(status: number, overrides: Partial<ExecutionResponse> = {}): ExecutionResponse {
  return {
    status,
    statusText: 'Status',
    headers: { 'content-type': 'application/json' },
    body: '{"hello":"world"}',
    durationMs: 120,
    ...overrides,
  }
}

function kinds(): string[] {
  return vi.mocked(playEffect).mock.calls.map((call) => call[1])
}

function send(result: ExecutionResponse) {
  act(() => useExecutionStore.getState().setLoading(TAB_ID))
  act(() => useExecutionStore.getState().setSuccess(TAB_ID, result))
}

describe('ResponseViewer anime effects', () => {
  beforeEach(() => {
    resetExecutionStore()
    vi.mocked(playEffect).mockClear()
  })

  it('asks for skeleton-in when a Send starts, then load-done and response-slam when it lands', () => {
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    vi.mocked(playEffect).mockClear()
    act(() => useExecutionStore.getState().setLoading(TAB_ID))
    expect(kinds()).toEqual(['skeleton-in'])
    act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(200)))
    expect(kinds()).toEqual(['skeleton-in', 'load-done', 'response-slam'])
  })

  it.each([200, 301, 401, 404, 500])('passes the %s status to response-slam, on the status line', (status) => {
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    send(response(status))
    const slam = vi.mocked(playEffect).mock.calls.find((call) => call[1] === 'response-slam')
    expect(slam?.[0]).toBe(screen.getByLabelText('Response status code'))
    expect(slam?.[2]).toMatchObject({ status })
  })

  it('slams once per response, not on every render', () => {
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    send(response(200))
    // Unrelated store changes re-render the viewer; the same response does not slam again.
    act(() => useExecutionStore.getState().setShowsRecorded(TAB_ID, false))
    act(() => useExecutionStore.getState().setShowsRecorded(TAB_ID, false))
    expect(kinds().filter((kind) => kind === 'response-slam')).toHaveLength(1)
    send(response(500))
    expect(kinds().filter((kind) => kind === 'response-slam')).toHaveLength(2)
  })

  it('plays nothing for a tab that opens with a response it already had', () => {
    useExecutionStore.getState().setSuccess(TAB_ID, response(200))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    expect(playEffect).not.toHaveBeenCalled()
  })

  it('a network failure shows the connection failure, which asks for response-glitch', () => {
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    act(() => useExecutionStore.getState().setLoading(TAB_ID))
    act(() => useExecutionStore.getState().setError(TAB_ID, BROWSER_CONNECT_FAILED_MESSAGE))
    expect(kinds()).toContain('response-glitch')
    expect(kinds()).not.toContain('response-slam')
    expect(kinds()).not.toContain('load-done')
  })

  it('does not replay the glitch for a tab that already shows a connection failure, or after Stop', () => {
    const store = useExecutionStore.getState()
    store.setError('other-tab', BROWSER_CONNECT_FAILED_MESSAGE)
    store.setSuccess(TAB_ID, response(200))
    const { rerender } = renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    vi.mocked(playEffect).mockClear()
    rerender(<ResponseViewer tabId="other-tab" />)
    expect(kinds()).toEqual([])
    // A Send that ends in Stop after an earlier failure shows the failure again, without the static.
    const before = useExecutionStore.getState().tabs['other-tab']
    act(() => useExecutionStore.getState().setLoading('other-tab'))
    act(() => useExecutionStore.getState().setStopped('other-tab', before))
    expect(kinds()).not.toContain('response-glitch')
  })

  it('does not replay the slam when History toggles from Recorded back to Now', () => {
    const recordedResponse = response(200, { body: '{"yesterday":"answer"}' })
    const recorded = {
      id: 'hist-1', endpointName: 'List users', endpointId: 'e1', method: 'GET', url: 'http://localhost/x', status: 200,
      durationMs: 100, timestamp: '2026-11-01T10:00:00Z',
      request: { method: 'GET', url: 'http://localhost/x', headers: {}, body: null },
      response: recordedResponse,
    } as JournalEntry
    const store = useExecutionStore.getState()
    store.setRecordedEntry(TAB_ID, recorded)
    store.setSuccess(TAB_ID, recordedResponse)
    store.setLastExecutedRequest(TAB_ID, recorded.request)
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    // The tab sends again: its latest request differs from the recorded one, so Now and Recorded can be compared.
    act(() => useExecutionStore.getState().setLoading(TAB_ID))
    act(() => useExecutionStore.getState().setSuccess(TAB_ID, response(201)))
    act(() => useExecutionStore.getState().setLastExecutedRequest(TAB_ID, { ...recorded.request }))
    act(() => useExecutionStore.getState().setShowsRecorded(TAB_ID, true))
    vi.mocked(playEffect).mockClear()
    act(() => useExecutionStore.getState().setShowsRecorded(TAB_ID, false))
    expect(kinds()).toEqual([])
  })

  it('asks for subtab-switch from the old view tab to the new one, and not for the tab already showing', async () => {
    const user = userEvent.setup()
    useExecutionStore.getState().setSuccess(TAB_ID, response(200))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    const body = screen.getByRole('tab', { name: 'Body' })
    const headers = screen.getByRole('tab', { name: /Headers/ })
    await user.click(body)
    expect(kinds()).not.toContain('subtab-switch')
    await user.click(headers)
    expect(playEffect).toHaveBeenCalledWith(headers, 'subtab-switch', { from: body })
  })

  it('asks for copy-pop on the Copy response body button', async () => {
    const user = userEvent.setup()
    useExecutionStore.getState().setSuccess(TAB_ID, response(200))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    const copy = screen.getByRole('button', { name: 'Copy response body' })
    await user.click(copy)
    expect(playEffect).toHaveBeenCalledWith(copy, 'copy-pop')
  })

  describe('empty-appear', () => {
    it('plays once on the empty panel, not on every re-render', () => {
      const { rerender } = renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
      expect(kinds()).toEqual(['empty-appear'])
      const target = vi.mocked(playEffect).mock.calls[0][0] as Element
      expect(target.contains(screen.getByText('No response yet'))).toBe(true)
      act(() => useExecutionStore.getState().setShowsRecorded(TAB_ID, false))
      rerender(<ResponseViewer tabId={TAB_ID} />)
      expect(kinds()).toEqual(['empty-appear'])
    })

    it('stays quiet for a tab that shows a response, and does not announce the same empty tab twice when switching back or remounting', () => {
      useExecutionStore.getState().setSuccess('has-response', response(200))
      const view = renderWithProviders(<ResponseViewer tabId="has-response" />)
      expect(kinds()).toEqual([])
      view.rerender(<ResponseViewer tabId="empty-one" />)
      expect(kinds()).toEqual(['empty-appear'])
      view.rerender(<ResponseViewer tabId="has-response" />)
      view.rerender(<ResponseViewer tabId="empty-one" />)
      expect(kinds()).toEqual(['empty-appear'])
      view.unmount()
      renderWithProviders(<ResponseViewer tabId="empty-one" />)
      expect(kinds()).toEqual(['empty-appear'])
    })

    it('plays again once a Send has filled the panel and the tab is cleared', () => {
      renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
      send(response(200))
      expect(kinds().filter((kind) => kind === 'empty-appear')).toHaveLength(1)
      act(() => useExecutionStore.getState().clearTab(TAB_ID))
      expect(kinds().filter((kind) => kind === 'empty-appear')).toHaveLength(2)
    })

    it('does not play for a Send that was stopped before any response', () => {
      renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
      vi.mocked(playEffect).mockClear()
      const before = useExecutionStore.getState().tabs[TAB_ID]
      act(() => useExecutionStore.getState().setLoading(TAB_ID))
      act(() => useExecutionStore.getState().setStopped(TAB_ID, before))
      expect(kinds()).not.toContain('empty-appear')
    })
  })
})
