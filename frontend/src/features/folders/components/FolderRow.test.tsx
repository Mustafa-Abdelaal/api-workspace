import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, fireEvent, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockFolders, mockEndpoints, mockUser } from '@/test/handlers'
import { FolderRow } from './FolderRow'
import type { Folder } from '@/types/folder'
import type { Endpoint } from '@/types/endpoint'

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockFolders[0].project_id
const rootFolder = mockFolders[0]
const subFolder = mockFolders[1]
// Third level — not present in the shared handlers fixture, added here to exercise
// depth beyond what the old 2-level component could ever render.
const subSubFolder: Folder = {
  id: '01JRTEST000000FOLD0000003',
  project_id: PROJECT_ID,
  parent_id: subFolder.id,
  name: 'Permissions',
  order: 0,
  created_at: '2026-01-03T00:00:00.000000Z',
  updated_at: '2026-01-03T00:00:00.000000Z',
}

function makeChildrenOf(folders: Folder[]) {
  return (parentId: string) =>
    folders.filter((f) => f.parent_id === parentId).sort((a, b) => a.order - b.order)
}

function makeEndpointsInFolder(byFolderId: Record<string, Endpoint[]>) {
  return (folderId: string) => byFolderId[folderId] ?? []
}

function renderRow(overrides?: Partial<Parameters<typeof FolderRow>[0]>) {
  return renderWithProviders(
    <FolderRow
      folder={rootFolder}
      depth={0}
      childrenOf={makeChildrenOf([rootFolder, subFolder])}
      endpointsInFolder={makeEndpointsInFolder({})}
      allFolders={[rootFolder, subFolder]}
      invalidDropIds={new Set()}
      dragOverFolderId={null}
      dragOverPosition={null}
      activeTabId={null}
      projectId={PROJECT_ID}
      canEdit
      onOpenEndpoint={vi.fn()}
      onEditEndpoint={vi.fn()}
      onEndpointDeleted={vi.fn()}
      onAddEndpoint={vi.fn()}
      activeTreeitemId={rootFolder.id}
      onFocusTreeitem={vi.fn()}
      {...overrides}
    />,
  )
}

describe('FolderRow', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  // ── Rendering ─────────────────────────────────────────────────────────────

  it('renders the folder name', () => {
    renderRow()
    expect(screen.getByText('Users')).toBeInTheDocument()
  })

  it('wraps the folder name to two lines and keeps the full name in the tooltip', () => {
    renderRow()
    const name = screen.getByText(rootFolder.name)
    expect(name).toHaveClass('line-clamp-2')
    expect(name).not.toHaveClass('truncate')
    expect(name).toHaveAttribute('title', rootFolder.name)
  })

  it('lets the folder row grow past one line and keeps the "…" trigger an absolute overlay', () => {
    renderRow()
    const row = screen.getByTestId('folder-row')
    expect(row).toHaveClass('min-h-7')
    const trigger = screen.getByLabelText(`More actions for ${rootFolder.name}`)
    const cls = trigger.className.split(/\s+/)
    expect(cls).toContain('absolute')
    expect(cls).toContain('opacity-0')
    expect(cls).toContain('group-focus-within:opacity-100')
  })

  it('indents an expanded folder\'s contents group 24px per level', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    const group = screen.getByRole('group', { name: 'Users contents' })
    expect(group).toHaveClass('ml-5.5')
    expect(group).toHaveClass('pl-px')
    expect(group).toHaveClass('border-l')
    expect(group).toHaveClass('border-border')
  })

  it('keeps a smaller visible step below the third level', async () => {
    const user = userEvent.setup()
    renderRow({ depth: 3 })
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    const group = screen.getByRole('group', { name: 'Users contents' })
    expect(group).toHaveClass('ml-2')
    expect(group).not.toHaveClass('ml-5.5')
  })

  it('stops indenting at the fourth level and below', async () => {
    const user = userEvent.setup()
    renderRow({ depth: 4 })
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    const group = screen.getByRole('group', { name: 'Users contents' })
    expect(group).toHaveClass('border-l')
    expect(group).toHaveClass('pl-px')
    expect(group).toHaveClass('border-border')
    expect(group).not.toHaveClass('ml-5.5')
    expect(group).not.toHaveClass('ml-2')
  })

  it('is collapsed by default — child content is hidden', () => {
    renderRow()
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
  })

  // ── Expand / Collapse ─────────────────────────────────────────────────────

  it('expands to show sub-folders on click', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })

  it('collapses on second click', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
  })

  // ── Collapsed-state affordance (Track E DEMO-CRITICAL) ────────────────────

  it('always renders a chevron and a folder icon, even while collapsed', () => {
    renderRow()
    const row = screen.getByRole('treeitem', { name: /^users$/i })
    expect(row.querySelector('.lucide-chevron-right')).not.toBeNull()
    expect(row.querySelector('.lucide-folder, .lucide-folder-open')).not.toBeNull()
    // The old pattern hid the chevron entirely via `invisible` — must not regress.
    expect(row.querySelector('.invisible')).toBeNull()
  })

  it('gives the drag handle a 24×24 hit area even though the grip glyph itself stays 11px (WCAG 2.2 target size)', () => {
    renderRow()
    const handle = screen.getByLabelText(`Drag folder ${rootFolder.name}`)
    expect(handle).toHaveClass('w-6', 'h-6')
    expect(handle.querySelector('.lucide-grip-vertical')).not.toBeNull()
  })

  it('does not nest the drag handle inside the toggle button (WCAG 4.1.2 — no interactive-in-interactive)', () => {
    renderRow()
    const row = screen.getByTestId('folder-row')
    expect(row).not.toHaveAttribute('role', 'button')
    expect(row).not.toHaveAttribute('tabindex')
    const toggleButton = screen.getByRole('treeitem', { name: /^users$/i })
    const handle = screen.getByLabelText(`Drag folder ${rootFolder.name}`)
    // Both are real, independently-focusable siblings inside the row — not nested in each other.
    expect(toggleButton.contains(handle)).toBe(false)
    expect(row.contains(toggleButton)).toBe(true)
    expect(row.contains(handle)).toBe(true)
  })

  it('rotates the chevron and swaps to the open-folder icon when expanded', async () => {
    const user = userEvent.setup()
    renderRow()
    const row = screen.getByRole('treeitem', { name: /^users$/i })
    await user.click(row)
    expect(row.querySelector('.lucide-chevron-right')).toHaveClass('rotate-90')
    expect(row.querySelector('.lucide-folder-open')).not.toBeNull()
    expect(row.querySelector('.lucide-folder:not(.lucide-folder-open)')).toBeNull()
  })

  it('shows endpoint rows when expanded with endpoints', async () => {
    const user = userEvent.setup()
    const ep = { ...mockEndpoints[0], folder_id: rootFolder.id }
    renderRow({ endpointsInFolder: makeEndpointsInFolder({ [rootFolder.id]: [ep] }) })
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  it('shows an empty-folder hint when expanded with no sub-folders or endpoints', async () => {
    const user = userEvent.setup()
    renderRow({ childrenOf: makeChildrenOf([rootFolder]) })
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByText('Empty folder')).toBeInTheDocument()
  })

  it('does not show the empty-folder hint once it has a sub-folder', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.queryByText('Empty folder')).not.toBeInTheDocument()
  })

  // ── Arbitrary depth (unlimited nesting) ────────────────────────────────────

  it('renders a third level of nesting when expanded all the way down', async () => {
    const user = userEvent.setup()
    renderRow({ childrenOf: makeChildrenOf([rootFolder, subFolder, subSubFolder]) })
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByText('Admin')).toBeInTheDocument()
    expect(screen.queryByText('Permissions')).not.toBeInTheDocument()
    await user.click(screen.getByRole('treeitem', { name: /^admin$/i }))
    expect(screen.getByText('Permissions')).toBeInTheDocument()
  })

  it('shows an endpoint nested three levels deep once every ancestor is expanded', async () => {
    const user = userEvent.setup()
    const ep = { ...mockEndpoints[0], folder_id: subSubFolder.id }
    renderRow({
      childrenOf: makeChildrenOf([rootFolder, subFolder, subSubFolder]),
      endpointsInFolder: makeEndpointsInFolder({ [subSubFolder.id]: [ep] }),
    })
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(screen.getByRole('treeitem', { name: /^admin$/i }))
    await user.click(screen.getByRole('treeitem', { name: /^permissions$/i }))
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  // ── Tree semantics — depth conveyed to assistive tech (audit "no tree semantics") ──

  it('is a real role="treeitem" reporting its own nesting depth via aria-level', () => {
    renderRow({ depth: 2 })
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-level', '3')
  })

  it('reports a distinct aria-level for each depth once expanded three levels deep', async () => {
    const user = userEvent.setup()
    renderRow({ childrenOf: makeChildrenOf([rootFolder, subFolder, subSubFolder]) })
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveAttribute('aria-level', '1')
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByRole('treeitem', { name: /^admin$/i })).toHaveAttribute('aria-level', '2')
    await user.click(screen.getByRole('treeitem', { name: /^admin$/i }))
    expect(screen.getByRole('treeitem', { name: /^permissions$/i })).toHaveAttribute('aria-level', '3')
  })

  it("exposes an expanded folder's contents as a named ARIA group", async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByRole('group', { name: 'Users contents' })).toBeInTheDocument()
  })

  // ── Inline rename ─────────────────────────────────────────────────────────

  it('shows rename input on double-click', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.dblClick(screen.getByText('Users'))
    expect(screen.getByRole('textbox', { name: /rename folder/i })).toBeInTheDocument()
  })

  it('commits rename on Enter', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.put(`${API}/folders/${rootFolder.id}`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { ...rootFolder, name: 'Renamed' } })
      }),
    )
    renderRow()
    await user.dblClick(screen.getByText('Users'))
    const input = screen.getByRole('textbox', { name: /rename folder/i })
    await user.clear(input)
    await user.type(input, 'Renamed')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(capturedBody).toMatchObject({ name: 'Renamed' }))
  })

  it('cancels rename on Escape', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.dblClick(screen.getByText('Users'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: /rename folder/i })).not.toBeInTheDocument()
    expect(screen.getByText('Users')).toBeInTheDocument()
    // The input replaced the row; keyboard focus returns to the row instead of <body> (Phase 7 A2).
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveFocus()
  })

  it('does not fire mutation when rename is submitted with the same name', async () => {
    const user = userEvent.setup()
    let mutationCalled = false
    server.use(
      http.put(`${API}/folders/${rootFolder.id}`, () => {
        mutationCalled = true
        return HttpResponse.json({ data: rootFolder })
      }),
    )
    renderRow()
    await user.dblClick(screen.getByText('Users'))
    // Submit without changing the value — folder.name is 'Users'
    await user.keyboard('{Enter}')
    expect(mutationCalled).toBe(false)
    expect(screen.getByText('Users')).toBeInTheDocument()
  })

  it('does not fire mutation when rename input is empty', async () => {
    const user = userEvent.setup()
    let mutationCalled = false
    server.use(
      http.put(`${API}/folders/${rootFolder.id}`, () => {
        mutationCalled = true
        return HttpResponse.json({ data: rootFolder })
      }),
    )
    renderRow()
    await user.dblClick(screen.getByText('Users'))
    const input = screen.getByRole('textbox', { name: /rename folder/i })
    await user.clear(input)
    await user.keyboard('{Enter}')
    expect(mutationCalled).toBe(false)
  })

  it('does not fire mutation when rename input is whitespace-only', async () => {
    const user = userEvent.setup()
    let mutationCalled = false
    server.use(
      http.put(`${API}/folders/${rootFolder.id}`, () => {
        mutationCalled = true
        return HttpResponse.json({ data: rootFolder })
      }),
    )
    renderRow()
    await user.dblClick(screen.getByText('Users'))
    const input = screen.getByRole('textbox', { name: /rename folder/i })
    await user.clear(input)
    await user.type(input, '   ')
    await user.keyboard('{Enter}')
    expect(mutationCalled).toBe(false)
  })

  it('closes rename input after mutation error', async () => {
    const user = userEvent.setup()
    server.use(
      http.put(`${API}/folders/${rootFolder.id}`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderRow()
    await user.dblClick(screen.getByText('Users'))
    const input = screen.getByRole('textbox', { name: /rename folder/i })
    await user.clear(input)
    await user.type(input, 'NewName')
    await user.keyboard('{Enter}')
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: /rename folder/i })).not.toBeInTheDocument(),
    )
  })

  // ── Delete confirmation ────────────────────────────────────────────────────

  it('shows delete dialog on right-click → Delete', async () => {
    const user = userEvent.setup()
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('discloses how many sub-folders will be permanently deleted, by name', async () => {
    const user = userEvent.setup()
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    // rootFolder (Users) has one descendant folder (Admin) via the default childrenOf
    expect(dialog).toHaveTextContent('1 sub-folder (Admin) will be permanently deleted')
  })

  it('discloses every level of a multi-level sub-tree, not just direct children', async () => {
    const user = userEvent.setup()
    renderRow({ childrenOf: makeChildrenOf([rootFolder, subFolder, subSubFolder]) })
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('2 sub-folders (Admin, Permissions) will be permanently deleted')
  })

  it('does not mention sub-folder deletion for a folder with no descendants', async () => {
    const user = userEvent.setup()
    renderRow({ folder: subFolder, childrenOf: makeChildrenOf([rootFolder, subFolder]) })
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^admin$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).not.toHaveTextContent('will be permanently deleted')
  })

  it('discloses how many endpoints, including sub-folders, will move to root on delete', async () => {
    const user = userEvent.setup()
    renderRow({
      childrenOf: makeChildrenOf([rootFolder, subFolder]),
      endpointsInFolder: makeEndpointsInFolder({
        [rootFolder.id]: [{ ...mockEndpoints[0], id: 'ep-1', folder_id: rootFolder.id }],
        [subFolder.id]: [
          { ...mockEndpoints[0], id: 'ep-2', folder_id: subFolder.id },
          { ...mockEndpoints[0], id: 'ep-3', folder_id: subFolder.id },
        ],
      }),
    })
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('3 endpoints (including sub-folders) will be moved to the root level')
  })

  it('says no endpoints will be affected when deleting an empty folder', async () => {
    const user = userEvent.setup()
    renderRow({ folder: subFolder, childrenOf: makeChildrenOf([rootFolder, subFolder]) })
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^admin$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('No endpoints will be affected.')
  })

  it('cancels delete on Cancel click', async () => {
    const user = userEvent.setup()
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /cancel/i }))
    expect(screen.getByText('Users')).toBeInTheDocument()
  })

  it('fires DELETE request on confirm', async () => {
    const user = userEvent.setup()
    let deleteCalled = false
    server.use(
      http.delete(`${API}/folders/${rootFolder.id}`, () => {
        deleteCalled = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(deleteCalled).toBe(true))
  })

  // ── Add subfolder ─────────────────────────────────────────────────────────

  it('shows subfolder input on right-click → New Subfolder', async () => {
    const user = userEvent.setup()
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    expect(screen.getByRole('textbox', { name: /new subfolder name/i })).toBeInTheDocument()
  })

  it('returns keyboard focus to the folder row when the new-subfolder input is cancelled', async () => {
    const user = userEvent.setup()
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    await waitFor(() => expect(screen.getByRole('textbox', { name: /new subfolder name/i })).toHaveFocus())

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('textbox', { name: /new subfolder name/i })).not.toBeInTheDocument()
    expect(screen.getByRole('treeitem', { name: /^users$/i })).toHaveFocus()
  })

  it('creates subfolder on Enter', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.post(`${API}/projects/${PROJECT_ID}/folders`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json(
          { data: { id: 'new-id', project_id: PROJECT_ID, parent_id: rootFolder.id, name: 'Auth', order: 1, created_at: '', updated_at: '' } },
          { status: 201 },
        )
      }),
    )
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    await user.type(screen.getByRole('textbox', { name: /new subfolder name/i }), 'Auth')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(capturedBody).toMatchObject({ name: 'Auth', parent_id: rootFolder.id }))
  })

  it('orders a new subfolder after the highest existing sibling order, not by sibling count', async () => {
    // A prior re-parent can leave a gap (e.g. one sibling moved away), so `children.length`
    // and `max(order) + 1` diverge — this fixture has 2 siblings but a gap up to order 5,
    // matching the scheme `handleMoveTo` already uses so new subfolders never land mid-list.
    const gappedSibling: Folder = { ...subFolder, id: 'gapped-1', order: 5 }
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.post(`${API}/projects/${PROJECT_ID}/folders`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json(
          { data: { id: 'new-id', project_id: PROJECT_ID, parent_id: rootFolder.id, name: 'Auth', order: 6, created_at: '', updated_at: '' } },
          { status: 201 },
        )
      }),
    )
    renderRow({ childrenOf: makeChildrenOf([rootFolder, subFolder, gappedSibling]) })
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    await user.type(screen.getByRole('textbox', { name: /new subfolder name/i }), 'Auth')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(capturedBody).toMatchObject({ name: 'Auth', order: 6 }))
  })

  it('does not fire mutation when subfolder name is empty', async () => {
    const user = userEvent.setup()
    let mutationCalled = false
    server.use(
      http.post(`${API}/projects/${PROJECT_ID}/folders`, () => {
        mutationCalled = true
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    // Submit without typing anything
    await user.keyboard('{Enter}')
    expect(mutationCalled).toBe(false)
  })

  it('does not fire mutation when subfolder name is whitespace-only', async () => {
    const user = userEvent.setup()
    let mutationCalled = false
    server.use(
      http.post(`${API}/projects/${PROJECT_ID}/folders`, () => {
        mutationCalled = true
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    await user.type(screen.getByRole('textbox', { name: /new subfolder name/i }), '   ')
    await user.keyboard('{Enter}')
    expect(mutationCalled).toBe(false)
  })

  it('closes subfolder input after mutation error', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API}/projects/${PROJECT_ID}/folders`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderRow()
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    await user.type(screen.getByRole('textbox', { name: /new subfolder name/i }), 'Auth')
    await user.keyboard('{Enter}')
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: /new subfolder name/i })).not.toBeInTheDocument(),
    )
  })

  // ── Recursive sub-folder mutations ─────────────────────────────────────────

  it('renames a subfolder via double-click', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.put(`${API}/folders/${subFolder.id}`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { ...subFolder, name: 'RenamedSub' } })
      }),
    )
    renderRow()
    // Expand root to reveal subfolder
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.dblClick(screen.getByText('Admin'))
    const input = screen.getByRole('textbox', { name: /rename folder/i })
    await user.clear(input)
    await user.type(input, 'RenamedSub')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(capturedBody).toMatchObject({ name: 'RenamedSub' }))
  })

  it('does not fire mutation when subfolder renamed with the same name', async () => {
    const user = userEvent.setup()
    let mutationCalled = false
    server.use(
      http.put(`${API}/folders/${subFolder.id}`, () => {
        mutationCalled = true
        return HttpResponse.json({ data: subFolder })
      }),
    )
    renderRow()
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    await user.dblClick(screen.getByText('Admin'))
    // Submit without changing 'Admin'
    await user.keyboard('{Enter}')
    expect(mutationCalled).toBe(false)
  })

  it('deletes a subfolder after confirmation via context menu', async () => {
    const user = userEvent.setup()
    let deleteCalled = false
    server.use(
      http.delete(`${API}/folders/${subFolder.id}`, () => {
        deleteCalled = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderRow()
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^admin$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(deleteCalled).toBe(true))
  })

  it('cancels subfolder delete on Cancel click', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^admin$/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /cancel/i }))
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })

  // ── Sidebar focus follows tab ──────────────────────────────────────────────

  it('auto-expands when activeTabId matches a direct endpoint', async () => {
    const ep = { ...mockEndpoints[0], folder_id: rootFolder.id }
    renderRow({
      endpointsInFolder: makeEndpointsInFolder({ [rootFolder.id]: [ep] }),
      activeTabId: ep.id,
    })
    expect(await screen.findByText(ep.path)).toBeInTheDocument()
  })

  it('auto-expands when activeTabId matches an endpoint in a subfolder', async () => {
    const ep = { ...mockEndpoints[0], folder_id: subFolder.id }
    renderRow({
      endpointsInFolder: makeEndpointsInFolder({ [subFolder.id]: [ep] }),
      activeTabId: ep.id,
    })
    // Root folder expands, revealing the subfolder name
    expect(await screen.findByText('Admin')).toBeInTheDocument()
  })

  it('auto-expands every ancestor when activeTabId matches an endpoint three levels deep', async () => {
    const ep = { ...mockEndpoints[0], folder_id: subSubFolder.id }
    renderRow({
      childrenOf: makeChildrenOf([rootFolder, subFolder, subSubFolder]),
      endpointsInFolder: makeEndpointsInFolder({ [subSubFolder.id]: [ep] }),
      activeTabId: ep.id,
    })
    expect(await screen.findByText('Admin')).toBeInTheDocument()
    expect(await screen.findByText('Permissions')).toBeInTheDocument()
    expect(await screen.findByText(ep.path)).toBeInTheDocument()
  })

  it('does not collapse when activeTabId changes to a non-member endpoint', async () => {
    const ep = { ...mockEndpoints[0], folder_id: rootFolder.id }
    const outsideId = 'some-other-endpoint-id'
    const { rerender } = renderRow({
      endpointsInFolder: makeEndpointsInFolder({ [rootFolder.id]: [ep] }),
      activeTabId: ep.id,
    })
    // Folder is auto-expanded for ep
    expect(await screen.findByText(ep.path)).toBeInTheDocument()
    // Tab switches to an unrelated endpoint
    rerender(
      <FolderRow
        folder={rootFolder}
        depth={0}
        childrenOf={makeChildrenOf([rootFolder, subFolder])}
        endpointsInFolder={makeEndpointsInFolder({ [rootFolder.id]: [ep] })}
        allFolders={[rootFolder, subFolder]}
        invalidDropIds={new Set()}
        dragOverFolderId={null}
        dragOverPosition={null}
        activeTabId={outsideId}
        projectId={PROJECT_ID}
        canEdit
        onOpenEndpoint={vi.fn()}
        onEditEndpoint={vi.fn()}
        onEndpointDeleted={vi.fn()}
        onAddEndpoint={vi.fn()}
        activeTreeitemId={rootFolder.id}
        onFocusTreeitem={vi.fn()}
      />,
    )
    // Still expanded — user-controlled collapse only
    expect(screen.getByText(ep.path)).toBeInTheDocument()
  })

  it('auto-expanding one folder does not expose endpoints from unrelated folders', async () => {
    const ep = { ...mockEndpoints[0], folder_id: rootFolder.id }
    // An endpoint that belongs to a completely different folder — not reachable from this FolderRow
    const unrelatedPath = '/admin/settings'

    renderRow({
      endpointsInFolder: makeEndpointsInFolder({ [rootFolder.id]: [ep] }),
      activeTabId: ep.id,
    })

    // Root folder's endpoint is visible
    expect(await screen.findByText(ep.path)).toBeInTheDocument()
    // Unrelated endpoint is never rendered inside this FolderRow's subtree
    expect(screen.queryByText(unrelatedPath)).not.toBeInTheDocument()
  })

  // ── Role gating ────────────────────────────────────────────────────────────

  it('hides Rename/New Subfolder/Delete context menu items when canEdit is false', async () => {
    const user = userEvent.setup()
    renderRow({ canEdit: false })
    fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.queryByRole('menuitem', { name: /^delete$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /new subfolder/i })).not.toBeInTheDocument()
    // Double-click does not open the rename input
    await user.dblClick(screen.getByText('Users'))
    expect(screen.queryByRole('textbox', { name: /rename folder/i })).not.toBeInTheDocument()
  })

  it('still allows expand/collapse when canEdit is false', async () => {
    const user = userEvent.setup()
    renderRow({ canEdit: false })
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })

  // ── Drag-to-reparent affordance ─────────────────────────────────────────────

  it('shows a drag handle for the folder when canEdit is true', () => {
    renderRow({ canEdit: true })
    expect(screen.getByLabelText(/drag folder users/i)).toBeInTheDocument()
  })

  it('hides the drag handle when canEdit is false', () => {
    renderRow({ canEdit: false })
    expect(screen.queryByLabelText(/drag folder users/i)).not.toBeInTheDocument()
  })

  // ── Move to… (keyboard-reachable re-parenting) ──────────────────────────────

  describe('Move to…', () => {
    // Audit 2026-08-17 §5 P2 — FolderRow no longer fetches the folder list itself; the
    // "Move to…" picker's candidate folders come from the `allFolders` prop instead
    // (threaded down from `FolderTreePanel`'s own `useFolderList` read), so tests pass
    // whatever tree shape they need directly rather than through an MSW GET override.
    const threeLevelFolders = [rootFolder, subFolder, subSubFolder]

    it('opens a folder-picker dialog from the context menu', async () => {
      const user = userEvent.setup()
      renderRow({ allFolders: threeLevelFolders })
      fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
      await user.click(await screen.findByRole('menuitem', { name: /move to/i }))
      expect(await screen.findByRole('dialog', { name: /Move/i })).toHaveTextContent('Move “Users” to…')
    })

    it('moves the folder to the selected target', async () => {
      const user = userEvent.setup()
      let capturedBody: unknown = null
      server.use(
        http.put(`${API}/folders/${subFolder.id}`, async ({ request }) => {
          capturedBody = await request.json()
          return HttpResponse.json({ data: { ...subFolder, parent_id: null } })
        }),
      )
      renderRow({
        folder: subFolder,
        childrenOf: makeChildrenOf([rootFolder, subFolder, subSubFolder]),
        allFolders: threeLevelFolders,
      })
      fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^admin$/i }))
      await user.click(await screen.findByRole('menuitem', { name: /move to/i }))
      await user.click(await screen.findByText('None (root)'))
      await waitFor(() => expect(capturedBody).toMatchObject({ parent_id: null }))
    })

    it('shows a success toast with an Undo action that restores the folder to its previous parent (audit Pattern #8)', async () => {
      const user = userEvent.setup()
      const toastSuccessSpy = vi.spyOn(toast, 'success')
      const putBodies: unknown[] = []
      server.use(
        http.put(`${API}/folders/${subFolder.id}`, async ({ request }) => {
          putBodies.push(await request.json())
          return HttpResponse.json({ data: { ...subFolder, parent_id: null } })
        }),
      )
      renderRow({
        folder: subFolder,
        childrenOf: makeChildrenOf([rootFolder, subFolder, subSubFolder]),
        allFolders: threeLevelFolders,
      })
      fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^admin$/i }))
      await user.click(await screen.findByRole('menuitem', { name: /move to/i }))
      await user.click(await screen.findByText('None (root)'))
      await waitFor(() => expect(putBodies).toHaveLength(1))

      expect(toastSuccessSpy).toHaveBeenCalledWith(
        'Moved "Admin" to root',
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      )
      const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
      const action = options?.action as unknown as { onClick: (e: unknown) => void }
      action.onClick(undefined)

      await waitFor(() => expect(putBodies).toHaveLength(2))
      expect(putBodies[1]).toMatchObject({ parent_id: rootFolder.id, order: subFolder.order })
      toastSuccessSpy.mockRestore()
    })

    it('excludes the folder itself and its own descendants from the move-target picker', async () => {
      const user = userEvent.setup()
      renderRow({
        folder: subFolder,
        childrenOf: makeChildrenOf([rootFolder, subFolder, subSubFolder]),
        allFolders: threeLevelFolders,
      })
      fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^admin$/i }))
      await user.click(await screen.findByRole('menuitem', { name: /move to/i }))
      // Users (a valid ancestor target, not a descendant of Admin) is offered...
      expect(await screen.findByRole('option', { name: 'Users' })).toBeInTheDocument()
      // ...but Admin (itself) and Permissions (its own descendant) are not.
      expect(screen.queryByRole('option', { name: 'Admin' })).not.toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'Permissions' })).not.toBeInTheDocument()
    })

    it('does not show Move to… when canEdit is false', () => {
      renderRow({ canEdit: false })
      fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
      expect(screen.queryByRole('menuitem', { name: /move to/i })).not.toBeInTheDocument()
    })

    it('explains the dead end instead of showing a picker when no other folder exists to move into (audit §5 "Move dialog can be a dead end")', async () => {
      const user = userEvent.setup()
      // Default renderRow: a single root folder (parent_id: null) with no sibling/other
      // tree to move into — moveTargetFolders resolves empty and the folder is already
      // at root, so the picker's only row would be the already-selected "None (root)".
      renderRow()
      fireEvent.contextMenu(screen.getByRole('treeitem', { name: /^users$/i }))
      await user.click(await screen.findByRole('menuitem', { name: /move to/i }))
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText('No other folders')).toBeInTheDocument()
      expect(dialog).toHaveAccessibleDescription(/already at the root/)
      const help = within(dialog).getByRole('button', { name: 'Why there is no folder to move into' })
      expect(help).toHaveClass('h-6', 'w-6')
      help.focus()
      expect(help).toHaveFocus()
      await user.hover(help)
      await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).toHaveTextContent(/already at the root/))
      expect(within(dialog).queryByRole('button', { name: /select folder/i })).not.toBeInTheDocument()
    })
  })

  // ── Filter query change re-opens folders ────────────────────────────────────

  it('re-opens a folder collapsed during a search when the query changes', async () => {
    const user = userEvent.setup()
    // Add an endpoint in the subfolder so forceExpand shows it
    const epInSub = { ...mockEndpoints[0], id: 'ep-sub', folder_id: subFolder.id, path: '/admin/users', name: null }
    let currentFilter = 'a'
    function TestWrapper() {
      return (
        <FolderRow
          folder={rootFolder}
          depth={0}
          childrenOf={makeChildrenOf([rootFolder, subFolder])}
          endpointsInFolder={makeEndpointsInFolder({ [subFolder.id]: [epInSub] })}
          allFolders={[rootFolder, subFolder]}
          invalidDropIds={new Set()}
          dragOverFolderId={null}
          dragOverPosition={null}
          activeTabId={null}
          projectId={PROJECT_ID}
          canEdit
          onOpenEndpoint={vi.fn()}
          onEditEndpoint={vi.fn()}
          onEndpointDeleted={vi.fn()}
          onAddEndpoint={vi.fn()}
          forceExpand={true}
          filterQuery={currentFilter}
          activeTreeitemId={rootFolder.id}
          onFocusTreeitem={vi.fn()}
        />
      )
    }
    const { rerender } = renderWithProviders(<TestWrapper />)
    // Collapse the folder
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
    // Change the query — folder should re-open (state reset during render schedules an update; flush it)
    currentFilter = 'b'
    rerender(<TestWrapper />)
    await act(async () => { await Promise.resolve() })
    await waitFor(() => expect(screen.getByText('Admin')).toBeInTheDocument())
  })

  it('stays collapsed when the query is unchanged after a click-collapse', async () => {
    const user = userEvent.setup()
    const epInSub = { ...mockEndpoints[0], id: 'ep-sub', folder_id: subFolder.id, path: '/admin/users', name: null }
    const currentFilter = 'a'
    function TestWrapper() {
      return (
        <FolderRow
          folder={rootFolder}
          depth={0}
          childrenOf={makeChildrenOf([rootFolder, subFolder])}
          endpointsInFolder={makeEndpointsInFolder({ [subFolder.id]: [epInSub] })}
          allFolders={[rootFolder, subFolder]}
          invalidDropIds={new Set()}
          dragOverFolderId={null}
          dragOverPosition={null}
          activeTabId={null}
          projectId={PROJECT_ID}
          canEdit
          onOpenEndpoint={vi.fn()}
          onEditEndpoint={vi.fn()}
          onEndpointDeleted={vi.fn()}
          onAddEndpoint={vi.fn()}
          forceExpand={true}
          filterQuery={currentFilter}
          activeTreeitemId={rootFolder.id}
          onFocusTreeitem={vi.fn()}
        />
      )
    }
    const { rerender } = renderWithProviders(<TestWrapper />)
    // Admin should be visible before the click
    expect(screen.getByText('Admin')).toBeInTheDocument()
    // Collapse the folder
    await user.click(screen.getByRole('treeitem', { name: /^users$/i }))
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
    // Rerender with the same query — folder should stay collapsed
    rerender(<TestWrapper />)
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
  })
})
