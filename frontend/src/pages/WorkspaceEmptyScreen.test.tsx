import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { WorkspacePage } from './WorkspacePage'

const API = 'http://localhost:8000/api'

// UX-empty-screen-dead-cards: no card on the empty screen of a project does nothing, and each
// card's old sentence lives in its tooltip.
describe('WorkspacePage — empty screen cards', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ selectedProjectId: mockProjects[0].id, openTabs: [], activeTabId: null })
  })

  function cards() {
    return within(screen.getByRole('group', { name: 'Get started' }))
  }

  function asViewer() {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({
          data: mockProjects.map((p) => ({ ...p, my_role: 'viewer', my_can_edit: false })),
        }),
      ),
    )
  }

  it('an editor sees New endpoint, Import and New workflow, each with its sentence as a tooltip', async () => {
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select an endpoint')).toBeInTheDocument())

    expect(cards().getByRole('button', { name: 'New endpoint' })).toHaveAttribute('title', expect.stringMatching(/method \+ path/))
    expect(cards().getByRole('button', { name: 'Import' })).toHaveAttribute('title', expect.stringMatching(/Postman collection/))
    expect(cards().getByRole('button', { name: 'New workflow' })).toHaveAttribute('title', expect.stringMatching(/race one request/))
  })

  it('the Import card opens the import dialog', async () => {
    const user = userEvent.setup()
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select an endpoint')).toBeInTheDocument())

    await user.click(cards().getByRole('button', { name: 'Import' }))

    expect(await screen.findByRole('dialog', { name: /Import a Collection or OpenAPI File/i })).toBeInTheDocument()
  })

  it('a view-only member sees Send a quick request and New workflow, and no dead card', async () => {
    asViewer()
    renderWithProviders(<WorkspacePage />)
    await waitFor(() => expect(screen.getByText('Select an endpoint')).toBeInTheDocument())

    expect(await screen.findByRole('button', { name: 'Send a quick request' })).toBeInTheDocument()
    expect(cards().getAllByRole('button').map((b) => b.textContent)).toEqual(['Send a quick request', 'New workflow'])
  })

  it('the quick request card of a view-only member opens a Scratchpad tab', async () => {
    const user = userEvent.setup()
    asViewer()
    renderWithProviders(<WorkspacePage />)

    await user.click(await screen.findByRole('button', { name: 'Send a quick request' }))

    expect(useUIStore.getState().activeTabId).toBe('scratchpad')
  })

  it('the New workflow card of a view-only member opens a new workflow tab', async () => {
    const user = userEvent.setup()
    asViewer()
    renderWithProviders(<WorkspacePage />)

    await screen.findByRole('button', { name: 'Send a quick request' })
    await user.click(cards().getByRole('button', { name: 'New workflow' }))

    expect(useUIStore.getState().openTabs.some((t) => t.type === 'scenario' && t.projectId === mockProjects[0].id)).toBe(true)
  })

  it('a view-only member is not invited to create an endpoint', async () => {
    asViewer()
    renderWithProviders(<WorkspacePage />)

    await screen.findByRole('button', { name: 'Send a quick request' })
    expect(screen.queryByText(/Or create one to start/)).not.toBeInTheDocument()
  })

  it('the returning-user screen no longer tells the user to pick from the sidebar', async () => {
    useUIStore.setState({ selectedProjectId: null })
    renderWithProviders(<WorkspacePage />)

    expect(await screen.findByText('Select a project')).toBeInTheDocument()
    expect(screen.queryByText(/Pick one from the sidebar/)).not.toBeInTheDocument()
  })
})
