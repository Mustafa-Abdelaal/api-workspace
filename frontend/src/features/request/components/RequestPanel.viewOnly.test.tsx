import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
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
function historyTab(endpoint: typeof ep): WorkspaceTab {
  return { type: 'history', id: endpoint.id, endpointId: endpoint.id, projectId }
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

  it('offers Update on every send to editors only', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [ep] })),
    )
    const user = userEvent.setup()
    const { unmount } = renderWithProviders(<RequestPanel canEdit={true} tab={tab(ep)} />)
    await waitForEndpointLoaded()

    useExecutionStore.getState().setSuccess(ep.id, {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 42, name: 'Ada' }),
      durationMs: 10,
    })
    await waitFor(() => screen.getByText('42'))

    // Focus a leaf row to reveal its actions, then open "Use as variable".
    const leafRow = document.querySelector<HTMLElement>('[data-row-id="id"]')
    expect(leafRow).not.toBeNull()
    act(() => leafRow!.focus())
    await user.click(screen.getByRole('button', { name: 'Use as variable' }))

    // The checkbox is there for an editor.
    expect(screen.getByRole('checkbox', { name: 'Update on every send' })).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Update on every send' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(useUIStore.getState().chainRules[ep.id]).toEqual([
        expect.objectContaining({ jsonPath: 'id', variableKey: 'id', scope: 'project' }),
      ]),
    )
    expect(useUIStore.getState().chainRules[ep.id]).toHaveLength(1)
    expect(useUIStore.getState().saveStatus[ep.id]).toBe('unsaved')

    // View-only member: unmount, reset, re-render with canEdit={false} — no checkbox.
    unmount()
    resetUIStore()
    resetExecutionStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })

    renderWithProviders(<RequestPanel canEdit={false} tab={tab(ep)} />)
    await waitForEndpointLoaded()

    useExecutionStore.getState().setSuccess(ep.id, {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 42, name: 'Ada' }),
      durationMs: 10,
    })
    await waitFor(() => screen.getByText('42'))

    const leafRow2 = document.querySelector<HTMLElement>('[data-row-id="id"]')
    expect(leafRow2).not.toBeNull()
    act(() => leafRow2!.focus())
    await user.click(screen.getByRole('button', { name: 'Use as variable' }))
    expect(screen.queryByRole('checkbox', { name: 'Update on every send' })).not.toBeInTheDocument()
  })

  it('does not offer Update on every send on a History tab (isScratchCopy)', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [ep] })),
    )
    const user = userEvent.setup()
    // History tabs skip initDraft, so seed the draft directly to get past the draftMethod guard.
    useUIStore.setState({
      requestDrafts: { [ep.id]: { method: 'GET', url: ep.path, headers: [], body: '' } },
    })
    renderWithProviders(<RequestPanel canEdit={true} tab={historyTab(ep)} />)
    await waitForEndpointLoaded()

    useExecutionStore.getState().setSuccess(ep.id, {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 42, name: 'Ada' }),
      durationMs: 10,
    })
    await waitFor(() => screen.getByText('42'))

    // Focus a leaf row to reveal its actions, then open "Use as variable".
    const leafRow = document.querySelector<HTMLElement>('[data-row-id="id"]')
    expect(leafRow).not.toBeNull()
    act(() => leafRow!.focus())
    await user.click(screen.getByRole('button', { name: 'Use as variable' }))

    // The Variable key field shows, but no checkbox — History tabs never save back to the endpoint.
    expect(screen.getByLabelText('Variable key')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Update on every send' })).not.toBeInTheDocument()
  })
})
