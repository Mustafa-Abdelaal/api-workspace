import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { RequestPanel } from './RequestPanel'
import type { WorkspaceTab } from '@/lib/store'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const ep = mockEndpoints[0] // GET /users

function tab(endpoint: typeof ep): WorkspaceTab {
  return { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
}
function previewTab(endpoint: typeof ep): WorkspaceTab {
  return { ...tab(endpoint), preview: true }
}

async function waitForEndpointLoaded() {
  await screen.findByRole('combobox', { name: 'HTTP method' })
}

describe('RequestPanel — view-only member', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('keeps saveStatus "saved" while the draft still changes for a member who cannot edit', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [ep] })),
    )
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit={false} tab={tab(ep)} />)
    await waitForEndpointLoaded()
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep.id]).toBe('saved'))

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    const postOption = await screen.findByRole('option', { name: 'POST' })
    await user.click(postOption)

    // The local edit is kept in the draft ...
    expect(useUIStore.getState().requestDrafts[ep.id]?.method).toBe('POST')
    // ... but the shared save status never becomes 'unsaved', so no dot, close
    // prompt or leave warning reaches the viewer.
    expect(useUIStore.getState().saveStatus[ep.id]).toBe('saved')
    expect(useUIStore.getState().draftChanges[ep.id]?.some((c) => c.field === 'method')).toBe(true)
  })

  it('pins a preview tab when a viewer edits it, so the tab is not silently replaced', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [ep] })),
    )
    const user = userEvent.setup()
    // A single sidebar click opens endpoint A as a preview tab.
    useUIStore.setState({
      openTabs: [previewTab(ep)],
      activeTabId: ep.id,
    })
    renderWithProviders(<RequestPanel canEdit={false} tab={previewTab(ep)} />)
    await waitForEndpointLoaded()
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep.id]).toBe('saved'))

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    const postOption = await screen.findByRole('option', { name: 'POST' })
    await user.click(postOption)

    // The edit pins the preview tab even though the viewer can never save it.
    expect(useUIStore.getState().openTabs.find((t) => t.id === ep.id)?.preview).toBe(false)
    expect(useUIStore.getState().saveStatus[ep.id]).toBe('saved')
  })
})
