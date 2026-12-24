import { beforeEach, describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import type { WorkspaceTab } from '@/lib/store'
import type { HttpMethod } from '@/types/endpoint'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { RequestEditors } from '../RequestEditors'

const projectId = mockProjects[0].id
const endpoint = mockEndpoints[0] // GET /users, bearer auth
const endpointTab: WorkspaceTab = { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
const historyTab: WorkspaceTab = { type: 'history', id: 'history:entry-1', endpointId: endpoint.id, projectId, historyEntryId: 'entry-1' }

// HEAD is not a method the editor offers; a draft can still arrive with one (an old import), and it has no body.
function seedDraft(tabId: string, method: 'GET' | 'POST' | 'HEAD') {
  useUIStore.setState({ requestDrafts: { [tabId]: { method: method as HttpMethod, url: '/users', headers: [], body: '' } } })
}

describe('RequestEditors', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
  })

  it('shows the sub-tab strip and the editor of the sub-tab the UI store holds for the tab', () => {
    seedDraft(endpointTab.id, 'GET')
    useUIStore.setState({ activeSubTab: { [endpointTab.id]: 'headers' } })
    renderWithProviders(<RequestEditors tab={endpointTab} endpoint={endpoint} />)

    const tablist = screen.getByRole('tablist', { name: 'Request sections' })
    expect(tablist.querySelectorAll('[role="tab"]')).toHaveLength(6)
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Params' })).toHaveAttribute('aria-selected', 'false')
  })

  it('writes the picked sub-tab to the UI store, so a later mount for the tab opens on it', async () => {
    seedDraft(endpointTab.id, 'GET')
    useUIStore.setState({ activeSubTab: { [endpointTab.id]: 'params' } })
    const first = renderWithProviders(<RequestEditors tab={endpointTab} endpoint={endpoint} />)

    await userEvent.click(screen.getByRole('tab', { name: 'Headers' }))

    expect(useUIStore.getState().activeSubTab[endpointTab.id]).toBe('headers')
    // Only one mount per tab is visible at a time, so the next one is opened after the first is gone.
    first.unmount()
    renderWithProviders(<RequestEditors tab={endpointTab} endpoint={endpoint} />)
    expect(screen.getByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
  })

  it('disables Body for a method without a body (HEAD) and shows Params instead of a stored Body pick', () => {
    seedDraft(endpointTab.id, 'HEAD')
    useUIStore.setState({ activeSubTab: { [endpointTab.id]: 'body' } })
    renderWithProviders(<RequestEditors tab={endpointTab} endpoint={endpoint} />)

    expect(screen.getByRole('tab', { name: 'Body' })).toBeDisabled()
    expect(screen.getByRole('tab', { name: 'Params' })).toHaveAttribute('aria-selected', 'true')
    // The stored pick is kept for when the method can carry a body again.
    expect(useUIStore.getState().activeSubTab[endpointTab.id]).toBe('body')
  })

  it('gives a History tab a real Auth control, never an "off" badge or a disabled tab', () => {
    seedDraft(historyTab.id, 'GET')
    useUIStore.setState({ activeSubTab: { [historyTab.id]: 'auth' } })
    renderWithProviders(<RequestEditors tab={historyTab} endpoint={endpoint} />)

    const group = screen.getByRole('radiogroup', { name: 'Send with' })
    expect(within(group).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['Endpoint\'s auth', 'My own token', 'No auth'])
    expect(screen.getByRole('tab', { name: /^Auth/ })).not.toHaveTextContent('off')
    expect(screen.getByRole('tab', { name: /^Auth/ })).toBeEnabled()
    // No recording to read yet, so nothing is hidden and nothing is added until the user picks.
    expect(within(group).getByRole('radio', { name: 'No auth' })).toBeChecked()
  })

  it('renders nothing while hidden, and nothing before the tab has a draft', () => {
    seedDraft(endpointTab.id, 'GET')
    const { container, unmount } = renderWithProviders(<RequestEditors tab={endpointTab} endpoint={endpoint} hidden />)
    expect(container).toBeEmptyDOMElement()
    unmount()

    resetUIStore()
    const second = renderWithProviders(<RequestEditors tab={endpointTab} endpoint={endpoint} />)
    expect(second.container).toBeEmptyDOMElement()
  })
})
