import { beforeEach, describe, expect, it } from 'vitest'
import { useExecutionStore, resetExecutionStore } from './executionStore'
import type { ExecutionResponse } from '@/types/execution'

const TAB = 'tab-exec-store'

const RESPONSE: ExecutionResponse = {
  status: 200,
  statusText: 'OK',
  headers: { 'content-type': 'application/json' },
  body: '{"ok":true}',
  durationMs: 42,
}

describe('executionStore', () => {
  beforeEach(() => {
    resetExecutionStore()
  })

  it('starts with an empty tabs map', () => {
    expect(useExecutionStore.getState().tabs).toEqual({})
  })

  // ── setLoading ────────────────────────────────────────────────────────────

  it('setLoading sets status to loading and clears response and error', () => {
    useExecutionStore.getState().setLoading(TAB)
    const tab = useExecutionStore.getState().tabs[TAB]
    expect(tab.status).toBe('loading')
    expect(tab.response).toBeNull()
    expect(tab.error).toBeNull()
  })

  // ── setSuccess ────────────────────────────────────────────────────────────

  it('setSuccess sets status to success and stores the response', () => {
    useExecutionStore.getState().setSuccess(TAB, RESPONSE)
    const tab = useExecutionStore.getState().tabs[TAB]
    expect(tab.status).toBe('success')
    expect(tab.response).toEqual(RESPONSE)
    expect(tab.error).toBeNull()
  })

  // ── setError ──────────────────────────────────────────────────────────────

  it('setError sets status to error and stores the error string', () => {
    useExecutionStore.getState().setError(TAB, 'Network failure')
    const tab = useExecutionStore.getState().tabs[TAB]
    expect(tab.status).toBe('error')
    expect(tab.response).toBeNull()
    expect(tab.error).toBe('Network failure')
  })

  // ── Full lifecycle ─────────────────────────────────────────────────────────

  it('transitions correctly through idle → loading → success', () => {
    // Starts absent (idle)
    expect(useExecutionStore.getState().tabs[TAB]).toBeUndefined()

    useExecutionStore.getState().setLoading(TAB)
    expect(useExecutionStore.getState().tabs[TAB].status).toBe('loading')

    useExecutionStore.getState().setSuccess(TAB, RESPONSE)
    expect(useExecutionStore.getState().tabs[TAB].status).toBe('success')
  })

  it('transitions correctly through loading → error', () => {
    useExecutionStore.getState().setLoading(TAB)
    useExecutionStore.getState().setError(TAB, 'timeout')
    expect(useExecutionStore.getState().tabs[TAB].status).toBe('error')
    expect(useExecutionStore.getState().tabs[TAB].error).toBe('timeout')
  })

  // ── clearTab ──────────────────────────────────────────────────────────────

  it('clearTab removes the tab entry entirely', () => {
    useExecutionStore.getState().setLoading(TAB)
    expect(useExecutionStore.getState().tabs[TAB]).toBeDefined()

    useExecutionStore.getState().clearTab(TAB)
    expect(useExecutionStore.getState().tabs[TAB]).toBeUndefined()
  })

  it('clearTab is a no-op when the tab does not exist', () => {
    useExecutionStore.getState().clearTab('nonexistent')
    expect(useExecutionStore.getState().tabs).toEqual({})
  })

  // ── Multi-tab isolation ───────────────────────────────────────────────────

  it('mutations on one tab do not affect another tab', () => {
    const TAB_B = 'tab-b'
    useExecutionStore.getState().setLoading(TAB)
    useExecutionStore.getState().setSuccess(TAB_B, RESPONSE)

    expect(useExecutionStore.getState().tabs[TAB].status).toBe('loading')
    expect(useExecutionStore.getState().tabs[TAB_B].status).toBe('success')
  })
})
