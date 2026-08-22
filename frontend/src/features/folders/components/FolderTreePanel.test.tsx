import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import {
  mockFolders,
  mockEndpoints,
  mockProjects,
  mockUser,
  mockCreatedFolderId,
  mockResources,
  mockScenarioSuites,
} from '@/test/handlers'
import { FolderTreePanel } from './FolderTreePanel'

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockProjects[0].id

function renderPanel(canEdit = true) {
  return renderWithProviders(<FolderTreePanel projectId={PROJECT_ID} canEdit={canEdit} />)
}

describe('FolderTreePanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({
      openTabs: [],
      activeTabId: null,
      requestDrafts: {},
      theme: 'dark',
      shortcutsDialogTrigger: 0,
      recentSearchQueries: [],
      sidebarSearchScope: 'project',
      sidebarGlobalSearchTrigger: 0,
    })
  })

  // ── Loading ────────────────────────────────────────────────────────────────

  it('shows skeleton while loading', () => {
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => new Promise(() => undefined)),
    )
    renderPanel()
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
  })

  // ── Empty state ────────────────────────────────────────────────────────────

  it('shows empty message when no folders or endpoints', async () => {
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () =>
        HttpResponse.json({ data: [] }),
      ),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    renderPanel()
    await waitFor(() => expect(screen.getByText('No endpoints yet.')).toBeInTheDocument())
  })

  // ── Folder tree renders ───────────────────────────────────────────────────

  it('renders root folder names', async () => {
    renderPanel()
    await waitFor(() => expect(screen.getByText('Users')).toBeInTheDocument())
  })

  it('renders ungrouped endpoints at the root level', async () => {
    renderPanel()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))
  })

  // Root folders are their own named ARIA group, distinct from the ungrouped endpoints
  // and inline-create input that sit alongside them at the root level (audit "no tree
  // semantics anywhere in the sidebar").
  it('exposes the root folder list as a named ARIA group', async () => {
    renderPanel()
    await waitFor(() => expect(screen.getByRole('group', { name: 'Folders' })).toBeInTheDocument())
  })

  it('does not render a root folder group when the project has no folders', async () => {
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
    )
    renderPanel()
    await waitFor(() => expect(screen.getAllByText('/users').length).toBeGreaterThan(0))
    expect(screen.queryByRole('group', { name: 'Folders' })).not.toBeInTheDocument()
  })

  // ── Tree semantics & keyboard navigation (audit "no tree semantics anywhere in the
  //    sidebar") — role="tree"/"treeitem"/aria-level plus roving tabindex and
  //    ArrowUp/Down/Left/Right/Home/End, delegated from one keydown handler on the tree
  //    root rather than per-row.

  it('exposes the sidebar as a role="tree" whose folder/endpoint rows are role="treeitem" with aria-level', async () => {
    renderPanel()
    await waitFor(() => expect(screen.getByText('Users')).toBeInTheDocument())
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-level', '1')
    expect(screen.getByRole('treeitem', { name: /open get \/users/i })).toHaveAttribute('aria-level', '1')
    expect(screen.getByRole('treeitem', { name: /open post \/users/i })).toHaveAttribute('aria-level', '1')
  })

  it('makes exactly one treeitem a Tab stop at a time (roving tabindex)', async () => {
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    const items = screen.getAllByRole('treeitem')
    const tabbable = items.filter((el) => el.getAttribute('tabindex') === '0')
    expect(tabbable).toHaveLength(1)
    expect(tabbable[0]).toHaveAttribute('aria-label', 'Users')
  })

  // Focuses without clicking — a real `<button>` click would also fire its own onClick
  // (toggle-expand for a folder, open-tab for an endpoint), which would confound these
  // arrow-key assertions about the *pre*-keypress state.
  function focusItem(el: HTMLElement) {
    act(() => el.focus())
  }

  it('ArrowDown moves roving focus to the next visible treeitem', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    focusItem(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('treeitem', { name: /open get \/users/i })).toHaveFocus()
  })

  it('ArrowUp moves roving focus to the previous visible treeitem', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    focusItem(screen.getByRole('treeitem', { name: /open get \/users/i }))
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveFocus()
  })

  it('ArrowRight expands a collapsed folder without moving focus off it', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    const usersFolder = screen.getByRole('treeitem', { name: /^users$/i })
    focusItem(usersFolder)
    await user.keyboard('{ArrowRight}')
    expect(usersFolder).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Admin')).toBeInTheDocument()
    expect(usersFolder).toHaveFocus()
  })

  it('ArrowRight on an already-expanded folder moves focus into its first child', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    focusItem(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.keyboard('{ArrowRight}') // expand
    await user.keyboard('{ArrowRight}') // move into first child
    expect(screen.getByRole('treeitem', { name: /^admin$/i })).toHaveFocus()
  })

  it('ArrowLeft collapses an expanded folder without moving focus off it', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    const usersFolder = screen.getByRole('treeitem', { name: /^users$/i })
    focusItem(usersFolder)
    await user.keyboard('{ArrowRight}')
    expect(screen.getByText('Admin')).toBeInTheDocument()
    await user.keyboard('{ArrowLeft}')
    expect(usersFolder).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
    expect(usersFolder).toHaveFocus()
  })

  it('ArrowLeft on a leaf/collapsed item moves focus to its parent folder', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    const usersFolder = screen.getByRole('treeitem', { name: /^users$/i })
    focusItem(usersFolder)
    await user.keyboard('{ArrowRight}{ArrowRight}') // expand, move to Admin
    const adminFolder = screen.getByRole('treeitem', { name: /^admin$/i })
    expect(adminFolder).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(usersFolder).toHaveFocus()
  })

  it('Home/End jump to the first and last visible treeitem', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    const usersFolder = screen.getByRole('treeitem', { name: /^users$/i })
    focusItem(usersFolder)
    await user.keyboard('{End}')
    expect(screen.getByRole('treeitem', { name: /open post \/users/i })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(usersFolder).toHaveFocus()
  })

  it('expands a folder and shows its sub-folder', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })

  it('shows endpoints inside their folder when expanded', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({
          data: [{ ...mockEndpoints[0], folder_id: mockFolders[0].id }],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  // ── Unlimited nesting ──────────────────────────────────────────────────────

  it('renders and expands a third level of folder nesting end-to-end', async () => {
    const user = userEvent.setup()
    const thirdLevel = {
      id: '01JRTEST000000FOLD0000003',
      project_id: PROJECT_ID,
      parent_id: mockFolders[1].id,
      name: 'Permissions',
      order: 0,
      created_at: '2026-01-03T00:00:00.000000Z',
      updated_at: '2026-01-03T00:00:00.000000Z',
    }
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () =>
        HttpResponse.json({ data: [...mockFolders, thirdLevel] }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByText('Admin')).toBeInTheDocument()
    expect(screen.queryByText('Permissions')).not.toBeInTheDocument()
    await user.click(screen.getByRole('treeitem', { name: /^admin$/i }))
    expect(screen.getByText('Permissions')).toBeInTheDocument()
  })

  // ── Create root folder ────────────────────────────────────────────────────

  it('shows folder name input when +dir is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /new folder/i }))
    expect(screen.getByRole('textbox', { name: /new folder name/i })).toBeInTheDocument()
  })

  it('creates a root folder on Enter', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.post(`${API}/projects/${PROJECT_ID}/folders`, async ({ request }) => {
        capturedBody = await request.json()
        const folder = { id: mockCreatedFolderId, project_id: PROJECT_ID, parent_id: null, name: 'Payments', order: 1, created_at: '', updated_at: '' }
        return HttpResponse.json({ data: folder }, { status: 201 })
      }),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /new folder/i }))
    await user.type(screen.getByRole('textbox', { name: /new folder name/i }), 'Payments')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(capturedBody).toMatchObject({ name: 'Payments', parent_id: null }))
  })

  it('cancels folder creation on Escape', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /new folder/i }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: /new folder name/i })).not.toBeInTheDocument()
  })

  it('does not fire mutation when root folder name is empty', async () => {
    const user = userEvent.setup()
    let mutationCalled = false
    server.use(
      http.post(`${API}/projects/${PROJECT_ID}/folders`, () => {
        mutationCalled = true
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /new folder/i }))
    // Submit with no text typed
    await user.keyboard('{Enter}')
    expect(mutationCalled).toBe(false)
  })

  it('does not fire mutation when root folder name is whitespace-only', async () => {
    const user = userEvent.setup()
    let mutationCalled = false
    server.use(
      http.post(`${API}/projects/${PROJECT_ID}/folders`, () => {
        mutationCalled = true
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /new folder/i }))
    await user.type(screen.getByRole('textbox', { name: /new folder name/i }), '   ')
    await user.keyboard('{Enter}')
    expect(mutationCalled).toBe(false)
  })

  // ── Error states ────────────────────────────────────────────────────────────

  it('shows error message on endpoint fetch failure', async () => {
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderPanel()
    await waitFor(() => expect(screen.getByText('Failed to load endpoints.')).toBeInTheDocument())
  })

  it('shows error message on folder fetch failure', async () => {
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderPanel()
    await waitFor(() => expect(screen.getByText('Failed to load endpoints.')).toBeInTheDocument())
  })

  // ── Open endpoint tab ─────────────────────────────────────────────────────

  it('opens a tab when an ungrouped endpoint is clicked', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
    )
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    await user.click(screen.getByRole('treeitem', { name: /open get \/users/i }))
    expect(useUIStore.getState().activeTabId).toBe(mockEndpoints[0].id)
  })

  // ── Endpoint search ───────────────────────────────────────────────────────

  it('shows the filter input when the search button is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    expect(screen.getByRole('textbox', { name: /filter endpoints/i })).toBeInTheDocument()
  })

  it('hides the filter input when search button is clicked again', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /close search/i }))
    expect(screen.queryByRole('textbox', { name: /filter endpoints/i })).not.toBeInTheDocument()
  })

  it('filters ungrouped endpoints by path as the user types', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], path: '/users', name: null, folder_id: null },
            { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000099', path: '/posts', name: null, folder_id: null },
          ],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('/posts'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'post')
    expect(screen.getByText('/posts')).toBeInTheDocument()
    expect(screen.queryByText('/users')).not.toBeInTheDocument()
  })

  it('filters endpoints by name when a name is present', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], path: '/ep1', name: 'Create User', folder_id: null },
            { ...mockEndpoints[1], id: '01JRTEST000000ENDP0000099', path: '/ep2', name: 'List Posts', folder_id: null },
          ],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Create User'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'post')
    expect(screen.getByText('List Posts')).toBeInTheDocument()
    expect(screen.queryByText('Create User')).not.toBeInTheDocument()
  })

  it('shows no endpoints when the filter matches nothing', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], folder_id: null }] }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('/users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'zzznomatch')
    expect(screen.queryByText('/users')).not.toBeInTheDocument()
  })

  it('hides a folder whose endpoints do not match the filter', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], folder_id: mockFolders[0].id, path: '/users', name: null },
          ],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'payments')
    expect(screen.queryByText('Users')).not.toBeInTheDocument()
  })

  it('auto-expands a folder that contains a matching endpoint', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], folder_id: mockFolders[0].id, path: '/users', name: null },
          ],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'users')
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  it('clears filter and hides search on Escape', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], folder_id: null }] }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('/users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    await user.type(input, 'xyz')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: /filter endpoints/i })).not.toBeInTheDocument()
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  // ── Cross-project (global) search — Phase 6.2 P2-5 ───────────────────────

  it('shows the "search all projects" toggle only once search is open', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    expect(screen.queryByRole('button', { name: /search all projects/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    expect(screen.getByRole('button', { name: /search all projects/i })).toBeInTheDocument()
  })

  it('defaults to this-project-only filtering when the toggle is not activated', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], folder_id: null }] }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('/users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'users')
    expect(screen.getByText('/users')).toBeInTheDocument()
    expect(screen.queryByText('No matching results in any project.')).not.toBeInTheDocument()
  })

  it('swaps to the cross-project results list when the toggle is activated and a query is typed', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], folder_id: null }] }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'users')
    // The tree (with its "Users" folder) is replaced entirely, not merely hidden.
    await waitFor(() => expect(screen.queryByText('Users')).not.toBeInTheDocument())
  })

  it('selects the result project and opens a tab when a cross-project result is clicked', async () => {
    const user = userEvent.setup()
    const otherProject = mockProjects[1]
    server.use(
      http.get(`${API}/projects/${otherProject.id}/endpoints`, () =>
        HttpResponse.json({
          data: [{ ...mockEndpoints[0], id: 'ep-in-other-project', project_id: otherProject.id, path: '/widgets', name: null }],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'widget')
    await user.click(await screen.findByRole('button', { name: /widgets/i }))
    expect(useUIStore.getState().selectedProjectId).toBe(otherProject.id)
    expect(useUIStore.getState().activeTabId).toBe('ep-in-other-project')
  })

  it('selects the result project and opens the field manager when a cross-project Resource result is clicked', async () => {
    const user = userEvent.setup()
    const otherProject = mockProjects[1]
    server.use(
      http.get(`${API}/projects/${otherProject.id}/resources`, () =>
        HttpResponse.json({
          data: [{ ...mockResources[0], id: 'res-in-other-project', project_id: otherProject.id, name: 'WidgetResource' }],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'WidgetResource')
    await user.click(await screen.findByRole('button', { name: /WidgetResource/i }))
    expect(useUIStore.getState().selectedProjectId).toBe(otherProject.id)
    expect(useUIStore.getState().fieldManagerResourceId).toBe('res-in-other-project')
  })

  it('selects the result project and opens the run dialog when a cross-project Workflow result is clicked', async () => {
    const user = userEvent.setup()
    const otherProject = mockProjects[1]
    server.use(
      http.get(`${API}/projects/${otherProject.id}/scenario-suites`, () =>
        HttpResponse.json({
          data: [{ ...mockScenarioSuites[0], id: 'suite-in-other-project', project_id: otherProject.id, name: 'Widget Race' }],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'Widget Race')
    await user.click(await screen.findByRole('button', { name: /Widget Race/i }))
    expect(useUIStore.getState().selectedProjectId).toBe(otherProject.id)
    expect(useUIStore.getState().activeScenarioSuiteId).toBe('suite-in-other-project')
    expect(useUIStore.getState().openScenarioSuiteTrigger).toBeGreaterThan(0)
  })

  it('selects the result project and activates the environment when a cross-project Environment result is clicked', async () => {
    const user = userEvent.setup()
    const otherProject = mockProjects[1]
    const mockEnvironment = {
      id: 'env-in-other-project',
      project_id: otherProject.id,
      name: 'Staging',
      is_active: false,
      created_at: '2026-01-01T00:00:00.000000Z',
      updated_at: '2026-01-01T00:00:00.000000Z',
    }
    server.use(
      http.get(`${API}/projects/${otherProject.id}/environments`, () =>
        HttpResponse.json({ data: [mockEnvironment] }),
      ),
      http.post(`${API}/environments/${mockEnvironment.id}/activate`, () =>
        HttpResponse.json({ data: { ...mockEnvironment, is_active: true } }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'Staging')
    await user.click(await screen.findByRole('button', { name: /Staging/i }))
    expect(useUIStore.getState().selectedProjectId).toBe(otherProject.id)
    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe(mockEnvironment.id))
  })

  it('reverts the optimistic activeEnvironmentId when the server-side activate call fails', async () => {
    const user = userEvent.setup()
    const otherProject = mockProjects[1]
    const mockEnvironment = {
      id: 'env-in-other-project',
      project_id: otherProject.id,
      name: 'Staging',
      is_active: false,
      created_at: '2026-01-01T00:00:00.000000Z',
      updated_at: '2026-01-01T00:00:00.000000Z',
    }
    server.use(
      http.get(`${API}/projects/${otherProject.id}/environments`, () =>
        HttpResponse.json({ data: [mockEnvironment] }),
      ),
      http.post(`${API}/environments/${mockEnvironment.id}/activate`, () =>
        HttpResponse.json({ message: 'Server error.' }, { status: 500 }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: null })
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'Staging')
    await user.click(await screen.findByRole('button', { name: /Staging/i }))
    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBeNull())
  })

  // ── Recent global search queries (2026-08-22 UX audit follow-up) ─────────

  it('records the query in recent searches when a cross-project result is selected', async () => {
    const user = userEvent.setup()
    const otherProject = mockProjects[1]
    server.use(
      http.get(`${API}/projects/${otherProject.id}/endpoints`, () =>
        HttpResponse.json({
          data: [{ ...mockEndpoints[0], id: 'ep-in-other-project', project_id: otherProject.id, path: '/widgets', name: null }],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'widget')
    await user.click(await screen.findByRole('button', { name: /widgets/i }))

    expect(useUIStore.getState().recentSearchQueries).toEqual(['widget'])
  })

  it('does not record a query when search is closed via Escape without selecting a result', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    await user.type(input, 'widget')
    await user.type(input, '{Escape}')

    expect(useUIStore.getState().recentSearchQueries).toEqual([])
  })

  it('keeps global scope selected after closing and reopening search, instead of resetting to project', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    expect(useUIStore.getState().sidebarSearchScope).toBe('global')

    // Close via Escape, then reopen.
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), '{Escape}')
    expect(useUIStore.getState().sidebarSearchScope).toBe('global')
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))

    expect(screen.getByRole('button', { name: /search this project only/i })).toBeInTheDocument()
  })

  it('opens search pre-set to global scope when sidebarGlobalSearchTrigger fires (Ctrl+Shift+K)', async () => {
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    expect(screen.queryByRole('textbox', { name: /filter endpoints/i })).not.toBeInTheDocument()

    act(() => useUIStore.getState().triggerSidebarGlobalSearch())

    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: /filter endpoints/i })).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /search this project only/i })).toBeInTheDocument()
  })

  it('shows recent searches when global scope is toggled on with an empty query', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ recentSearchQueries: ['widget', 'staging'] })
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))

    expect(screen.getByText('Recent searches')).toBeInTheDocument()
    expect(screen.getByText('widget')).toBeInTheDocument()
    expect(screen.getByText('staging')).toBeInTheDocument()
  })

  it('does not show recent searches once a query is typed', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ recentSearchQueries: ['widget'] })
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    expect(screen.getByText('Recent searches')).toBeInTheDocument()

    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'x')

    expect(screen.queryByText('Recent searches')).not.toBeInTheDocument()
  })

  it('fills the filter input when a recent search is clicked', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ recentSearchQueries: ['widget'] })
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))

    await user.click(screen.getByRole('button', { name: 'widget' }))

    expect(screen.getByRole('textbox', { name: /filter endpoints/i })).toHaveValue('widget')
  })

  it('does not show recent searches in project-scoped search', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ recentSearchQueries: ['widget'] })
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))

    expect(screen.queryByText('Recent searches')).not.toBeInTheDocument()
  })

  it('toggles the theme and closes search when the global search "Toggle theme" Action is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'theme')
    await user.click(await screen.findByRole('button', { name: /toggle theme/i }))
    expect(useUIStore.getState().theme).toBe('light')
    expect(screen.queryByRole('textbox', { name: /filter endpoints/i })).not.toBeInTheDocument()
  })

  it('bumps shortcutsDialogTrigger when the global search "Keyboard shortcuts" Action is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'shortcuts')
    await user.click(await screen.findByRole('button', { name: /keyboard shortcuts/i }))
    expect(useUIStore.getState().shortcutsDialogTrigger).toBeGreaterThan(0)
  })

  it('opens the create-project form when the global search "New project" Action is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'new project')
    await user.click(await screen.findByRole('button', { name: /new project/i }))
    expect(useUIStore.getState().isCreatingProject).toBe(true)
  })

  it('selects the project and opens its Settings tab when a cross-project Project result is clicked', async () => {
    const user = userEvent.setup()
    const otherProject = mockProjects[1]
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), otherProject.name)
    await user.click(await screen.findByRole('button', { name: new RegExp(otherProject.name, 'i') }))
    expect(useUIStore.getState().selectedProjectId).toBe(otherProject.id)
    expect(useUIStore.getState().activeTabId).toBe(otherProject.id)
  })

  // ── Global search keyboard navigation (2026-08-21 UX audit follow-up) ────────────

  it('moves focus into the first global search result when ArrowDown is pressed in the filter input', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    await user.type(input, mockProjects[0].name)
    const firstResult = await screen.findByRole('button', { name: new RegExp(mockProjects[0].name, 'i') })
    await user.keyboard('{ArrowDown}')
    expect(firstResult).toHaveFocus()
  })

  it('refocuses the filter input when ArrowUp is pressed from the first result', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('button', { name: /search endpoints/i }))
    await user.click(screen.getByRole('button', { name: /search all projects/i }))
    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    await user.type(input, mockProjects[0].name)
    const firstResult = await screen.findByRole('button', { name: new RegExp(mockProjects[0].name, 'i') })
    await user.keyboard('{ArrowDown}')
    expect(firstResult).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(input).toHaveFocus()
  })

  // ── Cache reactivity ──────────────────────────────────────────────────────

  it('reacts to query cache updates — new folder appears without remount', async () => {
    const { queryClient } = renderPanel()
    await waitFor(() => screen.getByText('Users'))

    queryClient.setQueryData(['folders', PROJECT_ID], [
      ...mockFolders,
      { id: 'new-fold', project_id: PROJECT_ID, parent_id: null, name: 'LiveAdded', order: 2, created_at: '', updated_at: '' },
    ])

    await waitFor(() => expect(screen.getByText('LiveAdded')).toBeInTheDocument())
  })

  // ── Role gating ────────────────────────────────────────────────────────────

  it('hides New folder / New endpoint header buttons when canEdit is false', async () => {
    renderPanel(false)
    await waitFor(() => screen.getByText('Users'))
    expect(screen.queryByRole('button', { name: /new folder/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /new endpoint/i })).not.toBeInTheDocument()
  })
})
