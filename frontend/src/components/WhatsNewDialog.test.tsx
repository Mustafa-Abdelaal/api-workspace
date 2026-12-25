import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { API, mockProjects, mockUser } from '@/test/handlers'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { WHATS_NEW } from '@/lib/whatsNew'
import type { Project } from '@/types/project'
import { WhatsNewDialog } from './WhatsNewDialog'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

// Show me navigates to the workspace from any other page; the test router can't mount it.
const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }))
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => navigate }
})

const [alpha, beta] = mockProjects
/** The official project the Postboy API row opens; first in its list, as the real one usually is. */
const officialProject: Project = { ...mockProjects[0], id: '01JRTEST000000PROJ0000009', name: 'Postboy API', is_official: true }

function renderDialog(route = '/profile') {
  const onOpenChange = vi.fn()
  renderWithProviders(<WhatsNewDialog open onOpenChange={onOpenChange} />, {
    routerProps: { initialEntries: [route] },
  })
  return { onOpenChange }
}

function showMe(title: string) {
  return screen.getByRole('button', { name: `Show me: ${title}` })
}

describe('WhatsNewDialog', () => {
  beforeEach(() => {
    resetUIStore()
    vi.clearAllMocks()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('lists every shipped feature with its own date, newest first', () => {
    renderDialog()
    const dialog = screen.getByRole('dialog', { name: "What's new" })
    const rows = within(dialog).getAllByRole('listitem')
    expect(rows).toHaveLength(WHATS_NEW.length)

    WHATS_NEW.forEach((entry, index) => {
      expect(within(rows[index]).getByText(entry.date)).toBeInTheDocument()
      expect(within(rows[index]).getByText(entry.title)).toBeInTheDocument()
    })
    expect(within(rows[0]).getByText('Files in Workflow steps')).toBeInTheDocument()
    expect(within(rows[WHATS_NEW.length - 1]).getByText('Postboy API')).toBeInTheDocument()
  })

  it('includes what shipped after the list was first written', () => {
    renderDialog()
    for (const title of ['Check project', 'Duplicate a folder', 'Paste a cURL command', 'Find undocumented endpoints']) {
      expect(showMe(title)).toBeInTheDocument()
    }
  })

  it('gives the Show me button its row title as the name and the explanation as a description', () => {
    renderDialog()
    expect(showMe('Check folder')).toHaveAccessibleDescription('Sends every GET in a folder and lists what broke')
    expect(screen.getByText('Sends every GET in a folder and lists what broke')).toHaveClass('sr-only')
  })

  it('Check folder names the place, closes the list and lands on the workspace from another page', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog('/profile')

    await user.click(showMe('Check folder'))

    expect(toast.info).toHaveBeenCalledWith('Right-click a folder')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(navigate).toHaveBeenCalledWith('/workspace')
  })

  it('does not navigate when the workspace is already on screen', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog('/workspace')

    await user.click(showMe('Copy bug report'))

    expect(toast.info).toHaveBeenCalledWith('Response bug icon')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('Push scripts opens the selected project on Project Settings → Integrations', async () => {
    useUIStore.setState({ selectedProjectId: beta.id })
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(showMe('Push scripts')).toBeEnabled())

    await user.click(showMe('Push scripts'))

    const state = useUIStore.getState()
    expect(state.selectedProjectId).toBe(beta.id)
    expect(state.activeTabId).toBe(beta.id)
    expect(state.openTabs).toContainEqual(expect.objectContaining({ type: 'project', id: beta.id, projectId: beta.id }))
    expect(state.activeProjectSettingsSubTab[beta.id]).toBe('integrations')
  })

  it('Push scripts with nothing selected skips Postboy’s own project', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [officialProject, alpha, beta] })))
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(showMe('Push scripts')).toBeEnabled())

    await user.click(showMe('Push scripts'))

    const state = useUIStore.getState()
    expect(state.activeTabId).toBe(alpha.id)
    expect(state.activeProjectSettingsSubTab[alpha.id]).toBe('integrations')
  })

  it('Push scripts skips Postboy’s own project even when it is selected', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [officialProject, alpha] })))
    useUIStore.setState({ selectedProjectId: officialProject.id })
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(showMe('Push scripts')).toBeEnabled())

    await user.click(showMe('Push scripts'))

    expect(useUIStore.getState().activeTabId).toBe(alpha.id)
  })

  it('says the projects could not be loaded, not that there are none', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({}, { status: 500 })))
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(showMe('Push scripts')).toBeEnabled(), { timeout: 5000 })

    await user.click(showMe('Push scripts'))

    expect(toast.info).toHaveBeenCalledWith("Couldn't load projects")
    expect(toast.info).not.toHaveBeenCalledWith('No project yet')
  })

  it('Postboy API opens the official project whatever is selected', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [alpha, officialProject] })))
    useUIStore.setState({ selectedProjectId: alpha.id })
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(showMe('Postboy API')).toBeEnabled())

    await user.click(showMe('Postboy API'))

    const state = useUIStore.getState()
    expect(state.activeTabId).toBe(officialProject.id)
    expect(state.openTabs).toContainEqual(expect.objectContaining({ type: 'project', id: officialProject.id }))
    expect(state.activeProjectSettingsSubTab[officialProject.id]).toBeUndefined()
  })

  it('Postboy API says where the switcher is when no official project is listed', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog()
    await waitFor(() => expect(showMe('Postboy API')).toBeEnabled())

    await user.click(showMe('Postboy API'))

    expect(toast.info).toHaveBeenCalledWith('Project switcher')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(useUIStore.getState().openTabs).toHaveLength(0)
  })

  it('Push scripts says there is no project yet on an empty account', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [] })))
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(showMe('Push scripts')).toBeEnabled())

    await user.click(showMe('Push scripts'))

    expect(toast.info).toHaveBeenCalledWith('No project yet')
    expect(useUIStore.getState().openTabs).toHaveLength(0)
  })

  it('disables the two project rows while the project list loads', async () => {
    renderDialog()

    // The first render happens before the project list has answered.
    expect(showMe('Push scripts')).toBeDisabled()
    expect(showMe('Postboy API')).toBeDisabled()
    expect(showMe('Check folder')).toBeEnabled()

    // …and they come alive once it does.
    await waitFor(() => expect(showMe('Push scripts')).toBeEnabled())
  })
})
