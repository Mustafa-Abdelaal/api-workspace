import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { mockUser, mockProjects, mockEndpoints, mockFolders, mockResources } from '@/test/handlers'
import type { Environment } from '@/types/variable'
import { projectCheckTabId } from '@/lib/folderCheck'
import { useFolderCheckStore } from '@/stores/folderCheckStore'
import { ProjectNavItem } from './ProjectNavItem'
import type { Project } from '@/types/project'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/downloadPostmanExport', () => ({ downloadPostmanExport: vi.fn() }))
import { downloadPostmanExport } from '@/lib/downloadPostmanExport'

const mockProject = mockProjects[0] // Alpha API — id: '01JRTEST000000PROJ0000001'
const API = 'http://localhost:8000/api'

const mockEnvironments: Environment[] = ['development', 'production'].map((name, i) => ({
  id: `01JRTEST000000ENV00000${i}`,
  project_id: mockProject.id,
  name,
  is_active: false,
  is_local: false,
  expires_at: null,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}))

function renderItem({
  project = mockProject,
  projects,
  onSelect = vi.fn() as (id: string) => void,
  onCreate = vi.fn() as () => void,
  onDeleted = vi.fn() as (id: string) => void,
  hint,
}: {
  project?: Project
  projects?: Project[]
  onSelect?: (id: string) => void
  onCreate?: () => void
  onDeleted?: (id: string) => void
  hint?: string
} = {}) {
  const hints = new Map<string, string>(hint ? [[project.id, hint]] : [])
  const result = renderWithProviders(
    <ProjectNavItem
      project={project}
      projects={projects ?? [project]}
      hints={hints}
      onSelect={onSelect}
      onCreate={onCreate}
      onDeleted={onDeleted}
    />,
  )
  return { ...result, onSelect, onCreate, onDeleted }
}

/** The switcher button's accessible name: the header of the one project the sidebar shows. */
const switcherName = (name: string) => `Switch project, current ${name}`

async function startRename(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
  await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
}

describe('ProjectNavItem', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Normal display ─────────────────────────────────────────────────────────

  it('renders the project name', () => {
    renderItem()
    expect(screen.getByText(mockProject.name)).toBeInTheDocument()
  })

  // ── Hint (same-name disambiguation) ────────────────────────────────────────

  it('with hint appends it to the switcher, gear button, "…" button and visible text', () => {
    renderItem({ project: { ...mockProject, name: 'Alpha API' }, hint: 'Storefront' })
    expect(screen.getByRole('button', { name: 'Switch project, current Alpha API (Storefront)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open settings for Alpha API (Storefront)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More actions for Alpha API (Storefront)' })).toBeInTheDocument()
    expect(screen.getByText(/Storefront/)).toBeInTheDocument()
  })

  it('without hint keeps the exact accessible name and shows no extra text', () => {
    renderItem({ project: { ...mockProject, name: 'Alpha API' } })
    expect(screen.getByRole('button', { name: 'Switch project, current Alpha API' })).toBeInTheDocument()
    expect(screen.queryByText('Storefront')).not.toBeInTheDocument()
    expect(screen.queryByText('(Storefront)')).not.toBeInTheDocument()
  })

  it('shows a verified badge when the project is verified', () => {
    renderItem({ project: { ...mockProject, is_verified: true } })
    expect(screen.getByTitle('Verified project — this is the canonical version')).toBeInTheDocument()
  })

  it('does not show a verified badge when the project is not verified', () => {
    renderItem({ project: { ...mockProject, is_verified: false } })
    expect(screen.queryByTitle('Verified project — this is the canonical version')).not.toBeInTheDocument()
  })

  it('shows an Official badge with its tooltip on the official project', () => {
    renderItem({ project: { ...mockProject, name: 'Postboy API', is_official: true } })
    expect(screen.getByText('Official')).toBeInTheDocument()
    expect(screen.getByTitle("Postboy's own API, kept current on each deploy. View-only.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: switcherName('Postboy API') + ' (Official)' })).toBeInTheDocument()
  })

  it('shows no Official badge on an ordinary project', () => {
    renderItem({ project: { ...mockProject, is_official: false } })
    expect(screen.queryByText('Official')).not.toBeInTheDocument()
  })

  // ── Switcher ───────────────────────────────────────────────────────────────

  it('lists every project in the switcher, a view-only one included, and calls onSelect with the chosen id', async () => {
    const user = userEvent.setup()
    const viewOnly: Project = { ...mockProjects[1], my_role: 'qa', my_can_edit: false }
    const { onSelect } = renderItem({ projects: [mockProject, viewOnly] })
    await user.click(screen.getByRole('button', { name: switcherName(mockProject.name) }))
    expect(await screen.findByRole('menuitem', { name: mockProject.name })).toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: viewOnly.name }))
    expect(onSelect).toHaveBeenCalledWith(viewOnly.id)
  })

  it('opens the project list when Enter is pressed on the focused switcher', async () => {
    const user = userEvent.setup()
    renderItem()
    screen.getByRole('button', { name: switcherName(mockProject.name) }).focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('menuitem', { name: mockProject.name })).toBeInTheDocument()
  })

  it('offers New project in the switcher', async () => {
    const user = userEvent.setup()
    const { onCreate } = renderItem()
    await user.click(screen.getByRole('button', { name: switcherName(mockProject.name) }))
    await user.click(await screen.findByRole('menuitem', { name: 'New project' }))
    expect(onCreate).toHaveBeenCalled()
  })

  it('does not nest the settings and "…" buttons inside the switcher (WCAG 4.1.2 — no interactive-in-interactive)', () => {
    renderItem()
    const row = screen.getByTestId('project-row')
    expect(row).not.toHaveAttribute('role', 'button')
    const selectButton = screen.getByRole('button', { name: switcherName(mockProject.name) })
    expect(selectButton.contains(screen.getByRole('button', { name: `Open settings for ${mockProject.name}` }))).toBe(false)
    expect(selectButton.contains(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))).toBe(false)
  })

  // ── Settings button ──────────────────────────────────────────────────────

  it('shows a settings button in the hover area', () => {
    renderItem()
    expect(screen.getByRole('button', { name: `Open settings for ${mockProject.name}` })).toBeInTheDocument()
  })

  it('keeps the settings gear and the "…" menu always visible (UX-settings-entry-hidden)', () => {
    renderItem()
    expect(screen.getByRole('button', { name: `Open settings for ${mockProject.name}` })).not.toHaveClass('hidden')
    expect(screen.getByRole('button', { name: `More actions for ${mockProject.name}` })).not.toHaveClass('hidden')
  })

  it('opens the project settings tab from the gear', async () => {
    resetUIStore()
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `Open settings for ${mockProject.name}` }))
    expect(useUIStore.getState().openTabs.some((t) => t.type === 'project' && t.projectId === mockProject.id)).toBe(true)
  })

  // ── Rename — entering edit mode from the "…" menu (the name itself is the switcher) ──

  it('pre-fills the rename input with the current project name', async () => {
    const user = userEvent.setup()
    renderItem()
    await startRename(user)
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue(mockProject.name)
  })

  // ── Rename — Enter key ────────────────────────────────────────────────────

  it('fires the update mutation and closes edit mode on Enter with a changed name', async () => {
    const user = userEvent.setup()
    let capturedName: string | undefined
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, async ({ request }) => {
        const body = (await request.json()) as { name?: string }
        capturedName = body.name
        return HttpResponse.json({ data: { ...mockProject, name: body.name ?? mockProject.name } })
      }),
    )
    renderItem()
    await startRename(user)
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.type(input, 'Renamed Project{Enter}')

    await waitFor(() => expect(capturedName).toBe('Renamed Project'))
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
  })

  it('closes edit mode without mutation on Enter when the name is unchanged', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () => {
        callCount++
        return HttpResponse.json({ data: mockProject })
      }),
    )
    renderItem()
    await startRename(user)
    // Press Enter without changing the pre-filled name
    await user.keyboard('{Enter}')

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
    expect(callCount).toBe(0)
  })

  it('closes edit mode without mutation on Enter when the name is cleared to empty', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () => {
        callCount++
        return HttpResponse.json({ data: mockProject })
      }),
    )
    renderItem()
    await startRename(user)
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.keyboard('{Enter}')

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
    expect(callCount).toBe(0)
  })

  // ── Rename — Escape key ───────────────────────────────────────────────────

  it('aborts rename without mutation when Escape is pressed', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () => {
        callCount++
        return HttpResponse.json({ data: mockProject })
      }),
    )
    renderItem()
    await startRename(user)
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.type(input, 'About To Cancel')
    await user.keyboard('{Escape}')

    expect(input).not.toBeInTheDocument()
    expect(callCount).toBe(0)
    expect(screen.getByRole('button', { name: switcherName(mockProject.name) })).toHaveFocus()
  })

  // ── Rename — blur ─────────────────────────────────────────────────────────

  it('commits rename on blur when the name has changed', async () => {
    const user = userEvent.setup()
    let capturedName: string | undefined
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, async ({ request }) => {
        const body = (await request.json()) as { name?: string }
        capturedName = body.name
        return HttpResponse.json({ data: { ...mockProject, name: body.name ?? mockProject.name } })
      }),
    )
    renderItem()
    await startRename(user)
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.type(input, 'Blurred Rename')
    await user.tab() // triggers blur → handleRenameCommit

    await waitFor(() => expect(capturedName).toBe('Blurred Rename'))
  })

  it('closes edit mode without mutation on blur when the name is unchanged', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () => {
        callCount++
        return HttpResponse.json({ data: mockProject })
      }),
    )
    renderItem()
    await startRename(user)
    await user.tab() // blur without changing value

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
    expect(callCount).toBe(0)
  })

  // ── Rename — error recovery ───────────────────────────────────────────────

  it('closes edit mode even when the rename API call fails (onSettled fires regardless)', async () => {
    const user = userEvent.setup()
    server.use(
      http.patch(`${API}/projects/${mockProject.id}`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderItem()
    await startRename(user)
    const input = screen.getByRole('textbox', { name: 'Project name' })
    await user.clear(input)
    await user.type(input, 'Will Fail{Enter}')

    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Project name' })).not.toBeInTheDocument(),
    )
  })

  // ── "…" and right-click menu (UX-project-row-menu) ───────────────────────

  it('shows no bare trash button on the row', () => {
    renderItem()
    expect(screen.queryByRole('button', { name: `Delete ${mockProject.name}` })).not.toBeInTheDocument()
  })

  it('lists Settings, Rename, Export and Delete in the "…" menu for the owner', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
    await screen.findByRole('menuitem', { name: 'Settings' })
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(['Settings', 'Rename', 'Export to Postman', 'Check project', 'Delete'])
  })

  it('opens the same menu on right-click', async () => {
    renderItem()
    fireEvent.contextMenu(screen.getByTestId('project-row'))
    await screen.findByRole('menuitem', { name: 'Settings' })
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(['Settings', 'Rename', 'Export to Postman', 'Check project', 'Delete'])
  })

  it('Settings in the menu opens the project settings tab', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Settings' }))
    expect(useUIStore.getState().openTabs.some((t) => t.type === 'project' && t.id === mockProject.id)).toBe(true)
  })

  it('Rename in the menu swaps the row for the rename input', async () => {
    const user = userEvent.setup()
    renderItem()
    await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    expect(await screen.findByRole('textbox', { name: 'Project name' })).toBeInTheDocument()
  })

  it('Export in the menu downloads the project and toasts the file name', async () => {
    const user = userEvent.setup()
    vi.mocked(downloadPostmanExport).mockResolvedValue({ fileName: 'Alpha.postman_collection.json', endpointCount: 1, environmentNames: [] })
    renderItem()
    await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Export to Postman' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Exported Alpha.postman_collection.json'))
    expect(vi.mocked(downloadPostmanExport)).toHaveBeenCalledWith(mockProject)
  })

  it('Check project opens one results tab and reruns when chosen again', async () => {
    const user = userEvent.setup()
    renderItem()
    const id = projectCheckTabId(mockProject.id)
    await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Check project' }))
    // Choosing it again focuses the same tab and reruns instead of opening a second one.
    await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Check project' }))

    const tabs = useUIStore.getState().openTabs.filter((t) => t.id === id)
    expect(tabs).toHaveLength(1)
    expect(tabs[0]).toMatchObject({ type: 'folder-check', label: mockProject.name, projectId: mockProject.id })
    expect(tabs[0].folderId).toBeUndefined()
    expect(useFolderCheckStore.getState().runs[id].status).toBe('requested')
  })

  it('Check project requests a rerun when an earlier run is already done', async () => {
    const user = userEvent.setup()
    renderItem()
    const id = projectCheckTabId(mockProject.id)
    await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Check project' }))
    expect(useFolderCheckStore.getState().runs[id].status).toBe('requested')
    // Pretend the first run finished, so the second click must request a rerun, not just focus.
    const prev = useFolderCheckStore.getState().runs[id]
    useFolderCheckStore.setState({
      runs: { ...useFolderCheckStore.getState().runs, [id]: { ...prev, status: 'done' as const, results: [] } },
    })
    await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Check project' }))
    expect(useFolderCheckStore.getState().runs[id].status).toBe('requested')
  })

  it('Delete in the right-click menu still asks first', async () => {
    const { onDeleted } = renderItem()
    fireEvent.contextMenu(screen.getByTestId('project-row'))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: `Delete project “${mockProject.name}”?` })).toBeInTheDocument()
    expect(onDeleted).not.toHaveBeenCalled()
  })

  // ── Delete — confirmation dialog with cascade counts ─────────────────────

  async function openRowMenu(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: `More actions for ${mockProject.name}` }))
  }

  async function openDeleteDialog(user: ReturnType<typeof userEvent.setup>) {
    await openRowMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog')
    // Delete stays disabled until the counts are in.
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Delete project' })).toBeEnabled())
    return dialog
  }

  it('opens a dialog naming the project and listing what is deleted with it', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${mockProject.id}/endpoints`, () => HttpResponse.json({ data: mockEndpoints })),
      http.get(`${API}/projects/${mockProject.id}/folders`, () => HttpResponse.json({ data: mockFolders.slice(0, 1) })),
      http.get(`${API}/projects/${mockProject.id}/resources`, () => HttpResponse.json({ data: mockResources })),
      http.get(`${API}/projects/${mockProject.id}/scenario-suites`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/${mockProject.id}/environments`, () => HttpResponse.json({ data: mockEnvironments })),
    )
    renderItem({ project: { ...mockProject, member_count: 4 } })
    const dialog = await openDeleteDialog(user)

    expect(within(dialog).getByRole('heading', { name: `Delete project “${mockProject.name}”?` })).toBeInTheDocument()
    expect(within(dialog).getByText(/can’t be undone/)).toBeInTheDocument()
    const items = within(within(dialog).getByRole('list', { name: 'Deleted with it' })).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([
      `${mockEndpoints.length} endpoints, with their examples and history`,
      '1 folder',
      `${mockResources.length} Resources`,
      '2 environments and their variables',
      '3 members lose access',
    ])
  })

  it('warns that a Source Sync connection stops accepting pushes when the project has one', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${mockProject.id}/integrations`, () =>
        HttpResponse.json({ data: [{ id: '01JRTEST000000INTG0000001', project_id: mockProject.id, key: 'pms' }] }),
      ),
    )
    renderItem()
    const dialog = await openDeleteDialog(user)
    expect(
      within(within(dialog).getByRole('list', { name: 'Deleted with it' })).getByText(
        'Source Sync connection — pushes with its token stop working',
      ),
    ).toBeInTheDocument()
  })

  it('offers no Delete or Rename to a member who is not the owner (the server would 404)', async () => {
    const user = userEvent.setup()
    renderItem({ project: { ...mockProject, my_role: 'backend', my_can_edit: true } })
    expect(screen.getByRole('button', { name: `Open settings for ${mockProject.name}` })).toBeInTheDocument()
    await openRowMenu(user)
    expect(await screen.findByRole('menuitem', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Export to Postman' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Rename' })).not.toBeInTheDocument()
  })

  it('keeps Delete disabled while the counts load', async () => {
    const user = userEvent.setup()
    server.use(http.get(`${API}/projects/${mockProject.id}/endpoints`, () => new Promise(() => undefined)))
    renderItem()
    await openRowMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Delete project' })).toBeDisabled()
    expect(within(dialog).getByText('Counting what’s in this project…')).toBeInTheDocument()
  })

  it('still allows the delete when a count fails to load, and says so', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${mockProject.id}/endpoints`, () => HttpResponse.json({ message: 'x' }, { status: 500 })),
    )
    renderItem()
    const dialog = await openDeleteDialog(user)
    expect(within(dialog).getByText('Some counts couldn’t be loaded.')).toBeInTheDocument()
  })

  // ── Delete — cancellation ─────────────────────────────────────────────────

  it('Cancel closes the dialog without deleting and returns focus to the row', async () => {
    const user = userEvent.setup()
    const { onDeleted } = renderItem()
    screen.getByRole('button', { name: `More actions for ${mockProject.name}` }).focus()
    await user.keyboard('{Enter}')
    const deleteItem = await screen.findByRole('menuitem', { name: 'Delete' })
    deleteItem.focus()
    await user.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(onDeleted).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: switcherName(mockProject.name) })).toHaveFocus(),
    )
  })

  it('Escape closes the dialog', async () => {
    const user = userEvent.setup()
    renderItem()
    await openDeleteDialog(user)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByText(mockProject.name)).toBeInTheDocument()
  })

  // ── Delete — success ─────────────────────────────────────────────────────

  it('calls onDeleted with the project id after a successful delete', async () => {
    const user = userEvent.setup()
    const { onDeleted } = renderItem()
    const dialog = await openDeleteDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }))

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(mockProject.id))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('does not move focus onto a row whose project was just deleted', async () => {
    // The row re-renders until the project list refetch drops it; returning focus there would
    // let Enter select the deleted project.
    const user = userEvent.setup()
    const { onDeleted } = renderItem()
    const dialog = await openDeleteDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }))

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(mockProject.id))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: switcherName(mockProject.name) })).not.toHaveFocus()
  })

  // ── Delete — error recovery ───────────────────────────────────────────────

  it('keeps the dialog open with an error when the delete API call fails, so the user can retry', async () => {
    const user = userEvent.setup()
    server.use(
      http.delete(`${API}/projects/${mockProject.id}`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    const { onDeleted } = renderItem()
    const dialog = await openDeleteDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Couldn’t delete the project. Try again.')
    expect(within(dialog).getByRole('button', { name: 'Delete project' })).toBeEnabled()
    expect(onDeleted).not.toHaveBeenCalled()
  })

  // ── Endpoints tree ─────────────────────────────────────────────────────────

  it('always shows the project\'s endpoint tree under its header', () => {
    renderItem()
    expect(screen.getByText('Endpoints')).toBeInTheDocument()
  })

  it('opens the new-folder row when Search everywhere asks for a new folder in this project', async () => {
    renderItem()
    act(() => useUIStore.getState().requestNewFolder(mockProject.id))

    expect(await screen.findByRole('textbox', { name: /new folder name/i })).toBeInTheDocument()
    expect(useUIStore.getState().pendingNewFolderProjectId).toBeNull()
  })
})
