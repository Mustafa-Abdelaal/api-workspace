import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { resetUIStore, useUIStore } from '@/lib/store'
import { countUnsavedWorkflowTabs, useLeavePageGuard } from './useLeavePageGuard'

function fireBeforeUnload(): boolean {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

describe('useLeavePageGuard', () => {
  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({ openTabs: [], saveStatus: {} })
  })

  it('does not warn when only endpoint tabs are unsaved', () => {
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' }],
      saveStatus: { 'ep-1': 'unsaved' },
    })
    renderHook(() => useLeavePageGuard())

    expect(fireBeforeUnload()).toBe(false)
  })

  it('warns when a Workflow tab is unsaved', () => {
    useUIStore.setState({
      openTabs: [
        { type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' },
        { type: 'scenario', id: 'wf-1', endpointId: '', projectId: 'proj-1' },
      ],
      saveStatus: { 'ep-1': 'unsaved', 'wf-1': 'unsaved' },
    })
    renderHook(() => useLeavePageGuard())

    expect(fireBeforeUnload()).toBe(true)
  })

  it('warns when an unsaved endpoint draft holds a secret the person typed', () => {
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' }],
      saveStatus: { 'ep-1': 'unsaved' },
      requestDrafts: {
        'ep-1': { method: 'GET', url: 'https://api.test/x', headers: [{ id: 'h1', key: 'X-Api-Key', value: 'sk-typed', enabled: true }], body: '' },
      },
    })
    renderHook(() => useLeavePageGuard())

    expect(fireBeforeUnload()).toBe(true)
  })

  it('does not warn once that endpoint is saved', () => {
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' }],
      saveStatus: { 'ep-1': 'saved' },
      requestDrafts: {
        'ep-1': { method: 'GET', url: 'https://api.test/x', headers: [{ id: 'h1', key: 'X-Api-Key', value: 'sk-typed', enabled: true }], body: '' },
      },
    })
    renderHook(() => useLeavePageGuard())

    expect(fireBeforeUnload()).toBe(false)
  })

  it('does not warn for a saved Workflow tab', () => {
    useUIStore.setState({
      openTabs: [{ type: 'scenario', id: 'wf-1', endpointId: '', projectId: 'proj-1' }],
      saveStatus: { 'wf-1': 'saved' },
    })
    renderHook(() => useLeavePageGuard())

    expect(fireBeforeUnload()).toBe(false)
  })

  it('reads the store when the event fires', () => {
    renderHook(() => useLeavePageGuard())
    expect(fireBeforeUnload()).toBe(false)

    useUIStore.setState({
      openTabs: [{ type: 'scenario', id: 'wf-1', endpointId: '', projectId: 'proj-1' }],
      saveStatus: { 'wf-1': 'unsaved' },
    })

    expect(fireBeforeUnload()).toBe(true)
  })

  it('stops listening after unmount', () => {
    const { unmount } = renderHook(() => useLeavePageGuard())
    unmount()

    useUIStore.setState({
      openTabs: [{ type: 'scenario', id: 'wf-1', endpointId: '', projectId: 'proj-1' }],
      saveStatus: { 'wf-1': 'unsaved' },
    })

    expect(fireBeforeUnload()).toBe(false)
  })

  it('countUnsavedWorkflowTabs counts only unsaved Workflow tabs', () => {
    const tabs = [
      { id: 'ep-1', type: 'endpoint' },
      { id: 'wf-1', type: 'scenario' },
      { id: 'wf-2', type: 'scenario' },
      { id: 'wf-3', type: 'scenario' },
    ]

    expect(countUnsavedWorkflowTabs(tabs, { 'ep-1': 'unsaved', 'wf-1': 'unsaved', 'wf-2': 'saved', 'wf-3': 'unsaved' })).toBe(2)
  })
})
