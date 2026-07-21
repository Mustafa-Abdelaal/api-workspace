import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockFolders, mockEndpoints, mockUser } from '@/test/handlers'
import { FolderRow } from './FolderRow'

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockFolders[0].project_id
const rootFolder = mockFolders[0]
const subFolder = mockFolders[1]

function renderRow(overrides?: Partial<Parameters<typeof FolderRow>[0]>) {
  return renderWithProviders(
    <FolderRow
      folder={rootFolder}
      endpoints={[]}
      subFolders={[subFolder]}
      endpointsInSubFolder={() => []}
      activeTabId={null}
      projectId={PROJECT_ID}
      canEdit
      onOpenEndpoint={vi.fn()}
      onEditEndpoint={vi.fn()}
      onEndpointDeleted={vi.fn()}
      onAddEndpoint={vi.fn()}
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

  it('is collapsed by default — child content is hidden', () => {
    renderRow()
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
  })

  // ── Expand / Collapse ─────────────────────────────────────────────────────

  it('expands to show sub-folders on click', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('button', { name: /toggle folder users/i }))
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })

  it('collapses on second click', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('button', { name: /toggle folder users/i }))
    await user.click(screen.getByRole('button', { name: /toggle folder users/i }))
    expect(screen.queryByText('Admin')).not.toBeInTheDocument()
  })

  // ── Collapsed-state affordance (Track E DEMO-CRITICAL) ────────────────────

  it('always renders a chevron and a folder icon, even while collapsed', () => {
    renderRow()
    const row = screen.getByRole('button', { name: /toggle folder users/i })
    expect(row.querySelector('.lucide-chevron-right')).not.toBeNull()
    expect(row.querySelector('.lucide-folder, .lucide-folder-open')).not.toBeNull()
    // The old pattern hid the chevron entirely via `invisible` — must not regress.
    expect(row.querySelector('.invisible')).toBeNull()
  })

  it('rotates the chevron and swaps to the open-folder icon when expanded', async () => {
    const user = userEvent.setup()
    renderRow()
    const row = screen.getByRole('button', { name: /toggle folder users/i })
    await user.click(row)
    expect(row.querySelector('.lucide-chevron-right')).toHaveClass('rotate-90')
    expect(row.querySelector('.lucide-folder-open')).not.toBeNull()
    expect(row.querySelector('.lucide-folder:not(.lucide-folder-open)')).toBeNull()
  })

  it('shows endpoint rows when expanded with endpoints', async () => {
    const user = userEvent.setup()
    const ep = { ...mockEndpoints[0], folder_id: rootFolder.id }
    renderRow({ endpoints: [ep] })
    await user.click(screen.getByRole('button', { name: /toggle folder users/i }))
    expect(screen.getByText('/users')).toBeInTheDocument()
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
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder users/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('cancels delete on Cancel click', async () => {
    const user = userEvent.setup()
    renderRow()
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder users/i }))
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
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder users/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(deleteCalled).toBe(true))
  })

  // ── Add subfolder ─────────────────────────────────────────────────────────

  it('shows subfolder input on right-click → New Subfolder', async () => {
    const user = userEvent.setup()
    renderRow()
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder users/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    expect(screen.getByRole('textbox', { name: /new subfolder name/i })).toBeInTheDocument()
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
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder users/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    await user.type(screen.getByRole('textbox', { name: /new subfolder name/i }), 'Auth')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(capturedBody).toMatchObject({ name: 'Auth', parent_id: rootFolder.id }))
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
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder users/i }))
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
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder users/i }))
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
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder users/i }))
    await user.click(await screen.findByRole('menuitem', { name: /new subfolder/i }))
    await user.type(screen.getByRole('textbox', { name: /new subfolder name/i }), 'Auth')
    await user.keyboard('{Enter}')
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: /new subfolder name/i })).not.toBeInTheDocument(),
    )
  })

  // ── SubFolderRow mutations ─────────────────────────────────────────────────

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
    await user.click(screen.getByRole('button', { name: /toggle folder users/i }))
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
    await user.click(screen.getByRole('button', { name: /toggle folder users/i }))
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
    await user.click(screen.getByRole('button', { name: /toggle folder users/i }))
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder admin/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(deleteCalled).toBe(true))
  })

  it('cancels subfolder delete on Cancel click', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('button', { name: /toggle folder users/i }))
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder admin/i }))
    await user.click(await screen.findByRole('menuitem', { name: /^delete$/i }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /cancel/i }))
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })

  // ── Sidebar focus follows tab ──────────────────────────────────────────────

  it('auto-expands when activeTabId matches a direct endpoint', async () => {
    const ep = { ...mockEndpoints[0], folder_id: rootFolder.id }
    renderRow({ endpoints: [ep], activeTabId: ep.id })
    expect(await screen.findByText(ep.path)).toBeInTheDocument()
  })

  it('auto-expands when activeTabId matches an endpoint in a subfolder', async () => {
    const ep = { ...mockEndpoints[0], folder_id: subFolder.id }
    renderRow({
      endpoints: [],
      subFolders: [subFolder],
      endpointsInSubFolder: (id) => (id === subFolder.id ? [ep] : []),
      activeTabId: ep.id,
    })
    // Root folder expands, revealing the subfolder name
    expect(await screen.findByText('Admin')).toBeInTheDocument()
  })

  it('does not collapse when activeTabId changes to a non-member endpoint', async () => {
    const ep = { ...mockEndpoints[0], folder_id: rootFolder.id }
    const outsideId = 'some-other-endpoint-id'
    const { rerender } = renderRow({ endpoints: [ep], activeTabId: ep.id })
    // Folder is auto-expanded for ep
    expect(await screen.findByText(ep.path)).toBeInTheDocument()
    // Tab switches to an unrelated endpoint
    rerender(
      <FolderRow
        folder={rootFolder}
        endpoints={[ep]}
        subFolders={[subFolder]}
        endpointsInSubFolder={() => []}
        activeTabId={outsideId}
        projectId={PROJECT_ID}
        canEdit
        onOpenEndpoint={vi.fn()}
        onEditEndpoint={vi.fn()}
        onEndpointDeleted={vi.fn()}
        onAddEndpoint={vi.fn()}
      />,
    )
    // Still expanded — user-controlled collapse only
    expect(screen.getByText(ep.path)).toBeInTheDocument()
  })

  it('auto-expanding one folder does not expose endpoints from unrelated folders', async () => {
    const ep = { ...mockEndpoints[0], folder_id: rootFolder.id }
    // An endpoint that belongs to a completely different folder — not passed to this FolderRow
    const unrelatedPath = '/admin/settings'

    renderRow({ endpoints: [ep], activeTabId: ep.id })

    // Root folder's endpoint is visible
    expect(await screen.findByText(ep.path)).toBeInTheDocument()
    // Unrelated endpoint is never rendered inside this FolderRow
    expect(screen.queryByText(unrelatedPath)).not.toBeInTheDocument()
  })

  // ── Role gating ────────────────────────────────────────────────────────────

  it('hides Rename/New Subfolder/Delete context menu items when canEdit is false', async () => {
    const user = userEvent.setup()
    renderRow({ canEdit: false })
    fireEvent.contextMenu(screen.getByRole('button', { name: /toggle folder users/i }))
    expect(screen.queryByRole('menuitem', { name: /^delete$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /new subfolder/i })).not.toBeInTheDocument()
    // Double-click does not open the rename input
    await user.dblClick(screen.getByText('Users'))
    expect(screen.queryByRole('textbox', { name: /rename folder/i })).not.toBeInTheDocument()
  })

  it('still allows expand/collapse when canEdit is false', async () => {
    const user = userEvent.setup()
    renderRow({ canEdit: false })
    await user.click(screen.getByRole('button', { name: /toggle folder users/i }))
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })
})
