import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { toast } from 'sonner'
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
} from '@/test/handlers'
import { FolderTreePanel } from './FolderTreePanel'
import type { Endpoint } from '@/types/endpoint'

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
      sidebarSearchTrigger: 0,
      pendingNewFolderProjectId: null,
      selectedProjectId: null,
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

  it('Duplicate shows the copied folder and its endpoint in the tree', async () => {
    const user = userEvent.setup()
    const folders = [...mockFolders]
    const endpoints: Endpoint[] = []
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: folders })),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () => HttpResponse.json({ data: endpoints })),
      http.post(`${API}/folders/${mockFolders[0].id}/duplicate`, () => {
        const copy = { ...mockFolders[0], id: 'folder-copy', name: 'Users (copy)', order: 1 }
        folders.push(copy)
        endpoints.push({ ...mockEndpoints[0], id: 'ep-copy', folder_id: copy.id, path: '/users/copied' })
        return HttpResponse.json({ data: copy }, { status: 201 })
      }),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))

    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^duplicate$/i }))
    await user.click(await screen.findByRole('treeitem', { name: /^users \(copy\)$/i }))

    expect(await screen.findByText('/users/copied')).toBeInTheDocument()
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

  it('opens the new-folder row when Search everywhere asked for it before the tree mounted, once', async () => {
    useUIStore.setState({ pendingNewFolderProjectId: PROJECT_ID })
    renderPanel()
    expect(await screen.findByRole('textbox', { name: /new folder name/i })).toBeInTheDocument()
    expect(useUIStore.getState().pendingNewFolderProjectId).toBeNull()
  })

  it('opens the new-folder row when the request arrives while mounted', async () => {
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    act(() => useUIStore.getState().requestNewFolder(PROJECT_ID))
    expect(await screen.findByRole('textbox', { name: /new folder name/i })).toBeInTheDocument()
  })

  it('ignores a new-folder request for another project, and a view-only member\'s', async () => {
    useUIStore.setState({ pendingNewFolderProjectId: 'someone-elses-project' })
    const { unmount } = renderPanel()
    await waitFor(() => screen.getByText('Users'))
    expect(screen.queryByRole('textbox', { name: /new folder name/i })).not.toBeInTheDocument()
    expect(useUIStore.getState().pendingNewFolderProjectId).toBe('someone-elses-project')
    unmount()
    useUIStore.setState({ pendingNewFolderProjectId: PROJECT_ID })
    renderPanel(false)
    await waitFor(() => screen.getByText('Users'))
    expect(screen.queryByRole('textbox', { name: /new folder name/i })).not.toBeInTheDocument()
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
    // Keyboard focus returns to the button that opened the input instead of <body> (Phase 7 A2).
    expect(screen.getByRole('button', { name: /new folder/i })).toHaveFocus()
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

  it('a single click opens the endpoint as a preview tab; a double-click keeps it', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
    )
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    const row = screen.getByRole('treeitem', { name: /open get \/users/i })
    await user.click(row)
    expect(useUIStore.getState().openTabs[0].preview).toBe(true)
    await user.dblClick(row)
    expect(useUIStore.getState().openTabs[0].preview).toBe(false)
  })

  // ── Endpoint search ───────────────────────────────────────────────────────

  it('shows the filter input on mount, without a search button to click first', async () => {
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    expect(input).toHaveAttribute('placeholder', 'Filter endpoints…')
    expect(input).not.toHaveFocus()
    expect(screen.queryByRole('button', { name: /search endpoints/i })).not.toBeInTheDocument()
  })

  it('returns focus to the box when the clear button is used from the keyboard', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    await user.type(input, 'usr')
    screen.getByRole('button', { name: /clear filter/i }).focus()
    await user.keyboard('{Enter}')
    expect(input).toHaveValue('')
    expect(input).toHaveFocus()
  })

  it('shows the clear button only while the box has text', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    expect(screen.queryByRole('button', { name: /clear filter/i })).not.toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'usr')
    const clear = screen.getByRole('button', { name: /clear filter/i })
    expect(clear).toHaveClass('w-6', 'h-6')
    await user.click(clear)
    expect(screen.getByRole('textbox', { name: /filter endpoints/i })).toHaveFocus()
    expect(screen.getByRole('textbox', { name: /filter endpoints/i })).toHaveValue('')
    expect(screen.queryByRole('button', { name: /clear filter/i })).not.toBeInTheDocument()
  })

  // The first Ctrl+K after load opened the filter but left focus on <body>: the effect
  // focused the input in the same frame it asked to show it, before the input mounted.
  it('focuses the filter input on the first sidebar-search trigger (Ctrl+K)', async () => {
    useUIStore.setState({ selectedProjectId: PROJECT_ID })
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    act(() => useUIStore.getState().triggerSidebarSearch())
    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    await waitFor(() => expect(input).toHaveFocus())
  })

  // The trigger counter only grows, so a panel mounting after an earlier Ctrl+K (a project
  // expanded later) must not replay it and pull focus away from what the user just clicked.
  it('does not take focus for a Ctrl+K pressed before the panel mounted', async () => {
    useUIStore.setState({ selectedProjectId: PROJECT_ID, sidebarSearchTrigger: 1 })
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    expect(screen.getByRole('textbox', { name: /filter endpoints/i })).not.toHaveFocus()
  })

  it('does not steal focus on Ctrl+K in an expanded project that is not the selected one', async () => {
    useUIStore.setState({ selectedProjectId: 'another-project' })
    renderPanel()
    await waitFor(() => screen.getAllByText('/users'))
    act(() => useUIStore.getState().triggerSidebarSearch())
    expect(screen.getByRole('textbox', { name: /filter endpoints/i })).not.toHaveFocus()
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
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'users')
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  it('lets the user collapse and re-expand a folder while a search is active', async () => {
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
    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    await user.type(input, 'users')
    const folder = screen.getByRole('treeitem', { name: 'Users' })
    expect(folder).toHaveAttribute('aria-expanded', 'true')

    await user.click(folder)
    expect(folder).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('/users')).not.toBeInTheDocument()

    await user.click(folder)
    expect(folder).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('/users')).toBeInTheDocument()

    // A folder collapsed during one search starts open again in the next one, and the
    // pre-search (collapsed) state is what shows once the search clears.
    await user.click(folder)
    await user.clear(input)
    expect(screen.getByRole('treeitem', { name: 'Users' })).toHaveAttribute('aria-expanded', 'false')
    await user.type(input, 'users')
    expect(screen.getByRole('treeitem', { name: 'Users' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('empties the filter on Escape and blurs the box on a second Escape', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], folder_id: null }] }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('/users'))
    const input = screen.getByRole('textbox', { name: /filter endpoints/i })
    await user.type(input, 'xyz')
    await user.keyboard('{Escape}')
    expect(input).toHaveValue('')
    expect(input).toHaveFocus()
    expect(screen.getByText('/users')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(input).not.toHaveFocus()
  })

  it('moves focus from the filter to the first result on ArrowDown, and from there along the tree', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], id: 'ep-a', folder_id: null, method: 'GET', path: '/orders', name: null },
            { ...mockEndpoints[0], id: 'ep-b', folder_id: null, method: 'POST', path: '/orders/refund', name: null },
          ],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('/orders'))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'orders')
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('treeitem', { name: /open get \/orders$/i })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('treeitem', { name: /open post \/orders\/refund/i })).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('treeitem', { name: /open get \/orders$/i })).toHaveFocus()
    // ArrowUp on the first result returns to the filter box.
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('textbox', { name: /filter endpoints/i })).toHaveFocus()
  })

  it('opens the first matching endpoint on Enter in the filter, skipping folder headers', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], id: 'ep-in-folder', folder_id: mockFolders[0].id, path: '/users', name: null },
          ],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'users')
    await user.keyboard('{Enter}')
    expect(useUIStore.getState().activeTabId).toBe('ep-in-folder')
  })

  it('ArrowDown from the filter lands on the first matching endpoint inside a folder, and Enter there opens the tab', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], id: 'ep-in-folder', folder_id: mockFolders[0].id, path: '/users', name: null, method: 'GET' },
          ],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'users')
    await user.keyboard('{ArrowDown}')
    // Focus should be on the endpoint row, not the folder
    const endpointTreeitem = screen.getByRole('treeitem', { name: /open get \/users/i })
    expect(endpointTreeitem).toHaveFocus()
    // Folder should still be expanded (its endpoint row is in the document)
    expect(endpointTreeitem).toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(useUIStore.getState().activeTabId).toBe('ep-in-folder')
    // Folder should still be expanded after opening
    expect(screen.getByRole('treeitem', { name: /open get \/users/i })).toBeInTheDocument()
  })

  it('does nothing on Enter while the filter is empty', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Users'))
    await user.click(screen.getByRole('textbox', { name: /filter endpoints/i }))
    await user.keyboard('{Enter}')
    expect(useUIStore.getState().activeTabId).toBeNull()
  })

  it('shows the path beside a named endpoint only when the filter matched through its path', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/folders`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () =>
        HttpResponse.json({
          data: [
            { ...mockEndpoints[0], id: 'ep-a', folder_id: null, path: '/orders/{id}', name: 'Fetch one' },
            { ...mockEndpoints[0], id: 'ep-b', folder_id: null, path: '/health', name: 'Order status' },
          ],
        }),
      ),
    )
    renderPanel()
    await waitFor(() => screen.getByText('Fetch one'))
    expect(screen.queryByText('/orders/{id}')).not.toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /filter endpoints/i }), 'orders')
    expect(screen.getByText('/orders/{id}')).toBeInTheDocument()
    // Matched by its name, so no path hint.
    expect(screen.queryByText('/health')).not.toBeInTheDocument()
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

  // ── Filter shared with the Resources section ───────────────────────────────

  it('publishes the filter text for this project, clears it on Escape and when the panel unmounts', async () => {
    const user = userEvent.setup()
    const { unmount } = renderPanel()
    await waitFor(() => screen.getByText('Users'))

    await user.type(screen.getByRole('textbox', { name: 'Filter endpoints' }), 'usr')
    expect(useUIStore.getState().sidebarFilterQueries[PROJECT_ID]).toBe('usr')

    await user.keyboard('{Escape}')
    expect(useUIStore.getState().sidebarFilterQueries[PROJECT_ID]).toBeUndefined()

    await user.type(screen.getByRole('textbox', { name: 'Filter endpoints' }), 'usr')
    unmount()
    expect(useUIStore.getState().sidebarFilterQueries[PROJECT_ID]).toBeUndefined()
  })

  // ── Move to… on an endpoint (UX-endpoint-move-no-visible) ──────────────────
  // Rendered in the real tree, where the optimistic move unmounts the row before the request
  // settles, so these cover the toast and the focus that land after that.

  describe('endpoint Move to…', () => {
    const [usersFolder, adminFolder] = mockFolders
    const loose = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMOVE001', folder_id: null, order: 2, name: 'Loose request' }
    const inUsersA = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMOVE002', folder_id: usersFolder.id, order: 3, name: 'Users A' }
    const inUsersB = { ...mockEndpoints[0], id: '01JRTEST000000ENDPMOVE003', folder_id: usersFolder.id, order: 7, name: 'Users B' }
    let patches: Record<string, unknown>[]
    let rows: Endpoint[]

    beforeEach(() => {
      patches = []
      rows = [loose, inUsersA, inUsersB]
      server.use(
        http.get(`${API}/projects/${PROJECT_ID}/endpoints`, () => HttpResponse.json({ data: rows })),
        http.patch(`${API}/endpoints/:id`, async ({ params, request }) => {
          const body = (await request.json()) as Partial<Endpoint>
          patches.push(body)
          rows = rows.map((e) => (e.id === params.id ? { ...e, ...body } : e))
          return HttpResponse.json({ data: rows.find((e) => e.id === params.id) })
        }),
      )
    })

    async function moveLooseTo(folderName: string) {
      const user = userEvent.setup()
      const row = (await screen.findByText('Loose request')).closest('[data-testid="endpoint-row"]') as HTMLElement
      fireEvent.contextMenu(row)
      await user.click(await screen.findByRole('menuitem', { name: 'Move to…' }))
      if (folderName === adminFolder.name) {
        const usersOption = await screen.findByRole('option', { name: usersFolder.name })
        await user.click(within(usersOption).getByTestId('folder-tree-picker-expand-toggle'))
      }
      await user.click(await screen.findByRole('option', { name: folderName }))
      return user
    }

    it('puts it last in a collapsed folder, toasts with Undo and focuses that folder', async () => {
      const toastSuccessSpy = vi.spyOn(toast, 'success')
      renderPanel()
      await moveLooseTo(usersFolder.name)

      await waitFor(() => expect(patches).toEqual([{ folder_id: usersFolder.id, order: 8 }]))
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: usersFolder.name })))
      expect(toastSuccessSpy).toHaveBeenCalledWith(
        'Moved "Loose request" to Users',
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      )

      const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
      const action = options?.action as unknown as { onClick: (e: unknown) => void }
      action.onClick(undefined)
      await waitFor(() => expect(patches[1]).toEqual({ folder_id: null, order: 2 }))
      toastSuccessSpy.mockRestore()
    })

    it('focuses the nearest visible folder when the target sits inside a collapsed one', async () => {
      renderPanel()
      await moveLooseTo(adminFolder.name)
      await waitFor(() => expect(patches).toEqual([{ folder_id: adminFolder.id, order: 0 }]))
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: usersFolder.name })))
    })

    it('focuses the moved endpoint when its new folder is open', async () => {
      const user = userEvent.setup()
      renderPanel()
      await user.click(await screen.findByRole('treeitem', { name: usersFolder.name }))
      await screen.findByText('Users A')
      await moveLooseTo(usersFolder.name)
      await waitFor(() => expect(patches).toHaveLength(1))
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByText('Loose request').closest('[role="treeitem"]')),
      )
    })
  })
})
