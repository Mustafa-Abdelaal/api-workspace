import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, type WorkspaceTab } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { TabBar } from './TabBar'

const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0] // GET /users
const ep2 = mockEndpoints[1] // POST /users
const ep3 = { ...mockEndpoints[0], id: 'ep-3', method: 'PUT', path: '/posts' }

function tab(endpoint: typeof ep1) {
  return { type: 'endpoint' as const, id: endpoint.id, endpointId: endpoint.id, projectId }
}

/**
 * Renders the TabBar with openTabs already set, then seeds the TanStack QueryClient
 * cache with the mock endpoint list and forces a re-render so the tabs show
 * real method badges and paths instead of the "Loading…" fallback.
 */
function renderTabBarWithCache(tabs: WorkspaceTab[] = [tab(ep1), tab(ep2)], activeTabId = ep1.id) {
  useUIStore.setState({ openTabs: tabs, activeTabId })
  const rendered = renderWithProviders(<TabBar />)
  rendered.queryClient.setQueryData(endpointListQueryKey(projectId), [ep1, ep2, ep3])
  rendered.rerender(<TabBar />)
  return rendered
}

describe('TabBar active tab scroll', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ openTabs: [], activeTabId: null, requestDrafts: {}, saveStatus: {} })
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  const scrollSpy = vi.spyOn(window.HTMLElement.prototype, 'scrollIntoView')

  beforeEach(() => {
    scrollSpy.mockClear()
  })

  it('switching the active tab scrolls the new active tab into view', async () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    // ep1 is active initially

    // Switch to ep2
    act(() => useUIStore.getState().setActiveTab(ep2.id))

    // scrollIntoView should have been called with the correct options
    expect(scrollSpy).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest' })
    // The last call's `this` should be the newly active tab (ep2)
    const lastContext = scrollSpy.mock.contexts.at(-1)
    expect(lastContext).toBeDefined()
    const activeTabEl = lastContext as HTMLElement
    expect(activeTabEl).toHaveAttribute('aria-selected', 'true')
    expect(activeTabEl.textContent).toContain('/users')
    expect(activeTabEl.textContent).toContain('POST')
    // The scroll margin lives on the element that is scrolled, not on its wrapper.
    expect(activeTabEl).toHaveClass('scroll-mx-6')
  })

  it('opening a third tab scrolls it into view', async () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)

    // Open a third tab
    act(() => useUIStore.getState().openTab({ type: 'endpoint', id: ep3.id, endpointId: ep3.id, projectId }))

    // scrollIntoView should have been called for the new tab
    expect(scrollSpy).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest' })
    const lastContext = scrollSpy.mock.contexts.at(-1)
    expect(lastContext).toBeDefined()
    const activeTabEl = lastContext as HTMLElement
    expect(activeTabEl).toHaveAttribute('aria-selected', 'true')
    expect(activeTabEl.textContent).toContain('/posts')
    expect(activeTabEl.textContent).toContain('PUT')
  })

  it('re-rendering with no change to active tab or tab count adds no scroll call', async () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    // The initial render with an active tab must have scrolled (proves the hook is wired)
    expect(scrollSpy).toHaveBeenCalled()
    const callCountBefore = scrollSpy.mock.calls.length

    // Re-render by setting the same active tab
    act(() => useUIStore.getState().setActiveTab(ep1.id))

    // No new scrollIntoView call
    expect(scrollSpy.mock.calls.length).toBe(callCountBefore)
  })

  it('does not scroll when there is only one tab and it stays active', async () => {
    renderTabBarWithCache([tab(ep1)], ep1.id)
    const callCountBefore = scrollSpy.mock.calls.length

    // Re-render with same single tab
    act(() => useUIStore.getState().setActiveTab(ep1.id))

    expect(scrollSpy.mock.calls.length).toBe(callCountBefore)
  })

  it('closing a tab scrolls the newly active tab into view', async () => {
    renderTabBarWithCache([tab(ep1), tab(ep2)], ep1.id)
    scrollSpy.mockClear()

    // Close ep1 (the active tab) — ep2 becomes active
    act(() => useUIStore.getState().closeTab(ep1.id))

    expect(scrollSpy).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest' })
    const lastContext = scrollSpy.mock.contexts.at(-1)
    expect(lastContext).toBeDefined()
    const activeTabEl = lastContext as HTMLElement
    expect(activeTabEl).toHaveAttribute('aria-selected', 'true')
    expect(activeTabEl.textContent).toContain('POST')
  })
})