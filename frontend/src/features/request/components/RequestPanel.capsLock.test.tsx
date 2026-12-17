import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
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
const tab: WorkspaceTab = { type: 'endpoint', id: ep.id, endpointId: ep.id, projectId }

// With Caps Lock on, the letter arrives in the other case: upper-case without
// Shift, lower-case with it.
describe('RequestPanel — letter shortcuts with Caps Lock on', () => {
  let savedMethods: unknown[]

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    savedMethods = []
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [ep] })),
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        const body = (await request.json()) as { method?: string }
        savedMethods.push(body.method)
        return HttpResponse.json({ data: { ...ep, ...body } })
      }),
    )
  })

  async function renderWithUnsavedMethod() {
    const user = userEvent.setup()
    renderWithProviders(<RequestPanel canEdit tab={tab} />)
    await screen.findByRole('combobox', { name: 'HTTP method' })
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep.id]).toBe('saved'))
    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    await user.click(await screen.findByRole('option', { name: 'POST' }))
    await waitFor(() => expect(useUIStore.getState().saveStatus[ep.id]).toBe('unsaved'))
  }

  it('Ctrl+S saves, and the browser Save Page dialog is prevented', async () => {
    await renderWithUnsavedMethod()

    expect(fireEvent.keyDown(document, { key: 'S', ctrlKey: true })).toBe(false)

    await waitFor(() => expect(useUIStore.getState().saveStatus[ep.id]).toBe('saved'))
    expect(savedMethods).toEqual(['POST'])
  })

  it('Ctrl+Shift+S does not save', async () => {
    await renderWithUnsavedMethod()

    fireEvent.keyDown(document, { key: 's', ctrlKey: true, shiftKey: true })

    expect(useUIStore.getState().saveStatus[ep.id]).toBe('unsaved')
    expect(savedMethods).toEqual([])
  })

  it('Ctrl+E in the URL field opens the cURL editor', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab} />)
    const url = await screen.findByRole('combobox', { name: 'Request URL' })

    expect(fireEvent.keyDown(url, { key: 'E', ctrlKey: true })).toBe(false)

    expect(await screen.findByRole('textbox', { name: 'Edit as cURL' })).toBeInTheDocument()
  })

  it('Ctrl+Shift+E in the URL field leaves the cURL editor closed', async () => {
    renderWithProviders(<RequestPanel canEdit tab={tab} />)
    const url = await screen.findByRole('combobox', { name: 'Request URL' })

    fireEvent.keyDown(url, { key: 'E', ctrlKey: true, shiftKey: true })

    expect(screen.queryByRole('textbox', { name: 'Edit as cURL' })).not.toBeInTheDocument()
  })
})
