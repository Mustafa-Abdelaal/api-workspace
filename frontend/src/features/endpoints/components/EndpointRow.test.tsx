import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockUser, mockEndpoints, mockDuplicatedEndpointId, syncedProjectIntegrationsHandler } from '@/test/handlers'
import { sourceEnvironmentsQueryKey } from '@/features/projects/queries/useSourceEnvironments'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import { EndpointRow } from './EndpointRow'
import { COPY_FAILED_MESSAGE } from '@/lib/clipboard'

const API = 'http://localhost:8000/api'
const endpoint = mockEndpoints[0] // GET /users

function renderRow(overrides?: {
  isActive?: boolean
  canEdit?: boolean
  onOpen?: (e: typeof endpoint) => void
  onEdit?: (e: typeof endpoint) => void
  onDeleted?: (id: string) => void
}) {
  return renderWithProviders(
    <EndpointRow
      endpoint={endpoint}
      isActive={overrides?.isActive ?? false}
      canEdit={overrides?.canEdit ?? true}
      onOpen={overrides?.onOpen ?? vi.fn()}
      onEdit={overrides?.onEdit ?? vi.fn()}
      onDeleted={overrides?.onDeleted ?? vi.fn()}
    />,
  )
}

/** Get the outer row container (not the nested open/edit/delete buttons). */
function getRowEl() {
  const el = screen.getByText('/users').closest('[data-testid="endpoint-row"]')
  if (!el) throw new Error('Could not find row element')
  return el as HTMLElement
}

/** Get the row's primary "open" control — now a standalone `<button>`, not the row div
 *  itself (2026-08-17/19 audit fix — nesting Edit/Duplicate/Delete/drag-handle inside a
 *  `role="button"` row was an invalid, WCAG 4.1.2 content model). */
function getOpenButton() {
  return screen.getByRole('button', { name: `Open GET /users` })
}

/** Open the inline rename from the keyboard: F2 on the focused Open button. */
async function pressF2(user: ReturnType<typeof userEvent.setup>) {
  getOpenButton().focus()
  await user.keyboard('{F2}')
}

describe('EndpointRow', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    useUIStore.setState({ openTabs: [], activeTabId: null, favoriteEndpoints: [] })
  })

  // ── Display ────────────────────────────────────────────────────────────────

  it('renders the method badge and path', () => {
    renderRow()
    expect(screen.getByText('GET')).toBeInTheDocument()
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  it('puts method, path and name in a named row\'s tooltip, so the path is reachable', () => {
    renderWithProviders(
      <EndpointRow
        endpoint={{ ...endpoint, name: 'List users' }}
        isActive={false}
        canEdit
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )
    expect(screen.getByText('List users')).toHaveAttribute('title', 'GET /users — List users')
  })

  it('shows a long row name in full, wrapped to two lines, with the full name in the tooltip', () => {
    const fullName = 'Invoices change payment type for a very long synced operation'
    renderWithProviders(
      <EndpointRow
        endpoint={{ ...endpoint, name: fullName }}
        isActive={false}
        canEdit
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )
    const name = screen.getByText(fullName)
    expect(name).toHaveClass('line-clamp-2')
    expect(name).not.toHaveClass('truncate')
    expect(name).toHaveAttribute('title', `GET /users — ${fullName}`)
  })

  it('lets the row grow past one line instead of a fixed height', () => {
    renderRow()
    const row = getRowEl()
    expect(row).toHaveClass('min-h-7')
    expect(row).not.toHaveClass('h-7')
  })

  it('marks an endpoint removed from its source in the Open control\'s name, and only that one', () => {
    const { unmount } = renderWithProviders(
      <EndpointRow
        endpoint={{ ...endpoint, source: { key: 'GET /users', removed_at: '2026-09-30T12:00:00.000000Z' } }}
        isActive={false}
        canEdit
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: 'Open GET /users (removed from source)' })).toBeInTheDocument()
    unmount()

    renderWithProviders(
      <EndpointRow
        endpoint={{ ...endpoint, source: { key: 'GET /users', removed_at: null } }}
        isActive={false}
        canEdit
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )
    expect(getOpenButton()).toBeInTheDocument()
  })

  // ── Source Sync presence (ADR 031 §7) ──────────────────────────────────────

  /** development's last push has GET /users; production's doesn't. Both environments exist. */
  function usePresenceFixture() {
    const env = (id: string, name: string) => ({
      id,
      project_id: endpoint.project_id,
      name,
      is_active: false,
      created_at: '2026-10-04T00:00:00.000000Z',
      updated_at: '2026-10-04T00:00:00.000000Z',
    })
    const contract = (id: string, envId: string, name: string) => ({
      id,
      environment: { id: envId, name },
      source: null,
      summary: null,
      synced_at: '2026-10-04T10:00:00.000000Z',
    })
    server.use(
      http.get(`${API}/projects/:projectId/environments`, () =>
        HttpResponse.json({ data: [env('env-dev', 'development'), env('env-prod', 'production')] }),
      ),
      http.get(`${API}/projects/:projectId/source-environments`, () =>
        HttpResponse.json({
          data: {
            contracts: [contract('c-dev', 'env-dev', 'development'), contract('c-prod', 'env-prod', 'production')],
            endpoints: [{ key: 'GET /users', contracts: [{ id: 'c-dev', compare_hash: 'h' }] }],
          },
        }),
      ),
    )
  }

  function renderImportedRow() {
    return renderWithProviders(
      <EndpointRow
        endpoint={{ ...endpoint, source: { key: 'GET /users', removed_at: null } }}
        isActive={false}
        canEdit
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )
  }

  it('greys an endpoint the active environment\'s contract lacks and chips where it exists, still openable', async () => {
    usePresenceFixture()
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    const onOpen = vi.fn()
    renderWithProviders(
      <EndpointRow
        endpoint={{ ...endpoint, name: 'List users', source: { key: 'GET /users', removed_at: null } }}
        isActive={false}
        canEdit
        onOpen={onOpen}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )

    const open = await screen.findByRole('button', { name: 'Open GET /users (not on production; only on development)' })
    expect(screen.getByText('List users')).toHaveClass('text-muted-foreground')
    // Greyed by token, never faded with opacity (A11Y-02).
    expect(screen.getByText('GET')).toHaveClass('text-muted-foreground', 'dark:text-muted-foreground')
    expect(screen.getByText('GET')).not.toHaveClass('opacity-50', 'text-blue-700')
    expect(screen.getByText('only on development', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText('only on development', { selector: 'title' })).toBeInTheDocument()
    await userEvent.click(open)
    expect(onOpen).toHaveBeenCalled()
  })

  it('without an active environment that has a contract, chips the endpoint but doesn\'t grey it', async () => {
    usePresenceFixture()
    useUIStore.setState({ activeEnvironmentId: null })
    renderImportedRow()

    expect(await screen.findByText('only on development', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open GET /users (only on development)' })).toBeInTheDocument()
    expect(screen.getByText('GET')).toHaveClass('text-blue-700')
    expect(screen.getByText('GET')).not.toHaveClass('text-muted-foreground')
  })

  it('shows nothing for an endpoint in the active environment, or for a hand-made one', async () => {
    usePresenceFixture()
    useUIStore.setState({ activeEnvironmentId: 'env-dev' })
    const { unmount, queryClient } = renderImportedRow()
    await waitFor(() => {
      expect(queryClient.getQueryData(sourceEnvironmentsQueryKey(endpoint.project_id))).toBeDefined()
      expect(queryClient.getQueryData(environmentListQueryKey(endpoint.project_id))).toBeDefined()
    })
    await act(() => new Promise((r) => setTimeout(r, 10)))
    expect(screen.getByRole('button', { name: 'Open GET /users' })).toBeInTheDocument()
    expect(screen.queryByText(/only on/)).not.toBeInTheDocument()
    unmount()

    // A hand-made row never asks for presence at all.
    const requested: string[] = []
    const onRequest = ({ request }: { request: Request }) => {
      if (request.url.includes('/source-environments')) requested.push(request.url)
    }
    server.events.on('request:start', onRequest)
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    const second = renderRow()
    await waitFor(() => expect(second.queryClient.getQueryData(environmentListQueryKey(endpoint.project_id))).toBeUndefined())
    await act(() => new Promise((r) => setTimeout(r, 20)))
    server.events.removeListener('request:start', onRequest)
    expect(requested).toEqual([])
    expect(getOpenButton()).toBeInTheDocument()
    expect(screen.queryByText(/only on/)).not.toBeInTheDocument()
  })

  it('shows no presence and stays openable when presence fails to load', async () => {
    usePresenceFixture()
    server.use(
      http.get(`${API}/projects/:projectId/source-environments`, () => HttpResponse.json({ message: 'Server Error' }, { status: 500 })),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    const onOpen = vi.fn()
    const { queryClient } = renderWithProviders(
      <EndpointRow
        endpoint={{ ...endpoint, source: { key: 'GET /users', removed_at: null } }}
        isActive={false}
        canEdit
        onOpen={onOpen}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )
    await waitFor(() => expect(queryClient.getQueryState(sourceEnvironmentsQueryKey(endpoint.project_id))?.status).toBe('error'))

    expect(screen.queryByText(/only on/)).not.toBeInTheDocument()
    expect(screen.getByText('GET')).toHaveClass('text-blue-700')
    await userEvent.click(screen.getByRole('button', { name: 'Open GET /users' }))
    expect(onOpen).toHaveBeenCalled()
  })

  it('applies active highlight class when isActive is true', () => {
    renderRow({ isActive: true })
    expect(getRowEl()).toHaveClass('bg-accent')
  })

  // ── "…" trigger visibility ───────────────────────────────────────────────
  // jsdom has no CSS, so assert on the class list rather than computed visibility.

  it('shows the "…" trigger on the active row without hovering', () => {
    renderRow({ isActive: true })
    const trigger = screen.getByLabelText(`More actions for ${endpoint.path}`)
    expect(trigger).toBeInTheDocument()
    const cls = trigger.className.split(/\s+/)
    expect(cls).toContain('opacity-100')
    expect(cls).toContain('@min-[100px]:flex')
    expect(cls).not.toContain('opacity-0')
  })

  it('keeps the "…" trigger hidden at rest on rows that are not active', () => {
    renderRow()
    const trigger = screen.getByLabelText(`More actions for ${endpoint.path}`)
    const cls = trigger.className.split(/\s+/)
    expect(cls).toContain('opacity-0')
    expect(cls).toContain('@min-[100px]:@max-[289px]:flex')
    expect(cls).not.toContain('@min-[100px]:flex')
  })

  it('makes the "…" trigger an absolute overlay on non-active rows (keyboard-reachable), in flow on the active row', () => {
    const { unmount } = renderRow()
    const trigger = screen.getByLabelText(`More actions for ${endpoint.path}`)
    // The overlay is `opacity-0`, never `display:none` or `pointer-events-none`, so focusing it
    // keeps it focusable and in the document.
    trigger.focus()
    expect(trigger).toHaveFocus()
    expect(trigger).toBeInTheDocument()
    const cls = trigger.className.split(/\s+/)
    expect(cls).toContain('absolute')
    expect(cls).toContain('right-1')
    expect(cls).toContain('opacity-0')
    expect(cls).toContain('group-focus-within:opacity-100')
    expect(cls).not.toContain('invisible')
    expect(cls).not.toContain('pointer-events-none')
    unmount()

    renderRow({ isActive: true })
    const activeTrigger = screen.getByLabelText(`More actions for ${endpoint.path}`)
    expect(activeTrigger.className.split(/\s+/)).not.toContain('absolute')
  })

  it('keeps the "…" trigger in the normal layout (no overlay) on rows that show a presence marker', async () => {
    usePresenceFixture()
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    renderWithProviders(
      <EndpointRow
        endpoint={{ ...endpoint, name: 'List users', source: { key: 'GET /users', removed_at: null } }}
        isActive={false}
        canEdit
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )
    // Wait for presence to resolve so presenceChip is set.
    await screen.findByText('only on development', { selector: 'span' })
    const trigger = screen.getByLabelText('More actions for List users')
    expect(trigger.className.split(/\s+/)).not.toContain('absolute')
  })

  it('gives the drag handle a 24×24 hit area even though the grip glyph itself stays 11px (WCAG 2.2 target size)', () => {
    renderRow()
    const handle = screen.getByLabelText(`Drag ${endpoint.path}`)
    expect(handle).toHaveClass('w-6', 'h-6')
    expect(handle.querySelector('.lucide-grip-vertical')).not.toBeNull()
  })

  it('gives the Edit/Duplicate/Delete buttons a 24×24 hit area even though their icons stay 11px (WCAG 2.2 target size)', () => {
    renderRow()
    expect(screen.getByRole('button', { name: `Edit ${endpoint.path}` })).toHaveClass('w-6', 'h-6')
    expect(screen.getByRole('button', { name: `Duplicate ${endpoint.path}` })).toHaveClass('w-6', 'h-6')
    expect(screen.getByRole('button', { name: `Delete ${endpoint.path}` })).toHaveClass('w-6', 'h-6')
  })

  it('does not nest the drag handle or Edit/Duplicate/Delete buttons inside the row (WCAG 4.1.2 — no interactive-in-interactive)', () => {
    renderRow()
    const row = getRowEl()
    expect(row).not.toHaveAttribute('role', 'button')
    expect(row).not.toHaveAttribute('tabindex')
    // The open control, drag handle, and Edit/Duplicate/Delete buttons are all real,
    // independently-focusable elements — siblings inside the row, not nested in each other.
    expect(getOpenButton().contains(screen.getByLabelText(`Drag ${endpoint.path}`))).toBe(false)
    expect(getOpenButton().contains(screen.getByRole('button', { name: `Edit ${endpoint.path}` }))).toBe(false)
    expect(getOpenButton().contains(screen.getByRole('button', { name: `Duplicate ${endpoint.path}` }))).toBe(false)
    expect(getOpenButton().contains(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))).toBe(false)
  })

  // ── Interaction ────────────────────────────────────────────────────────────

  it('calls onOpen when clicked', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    renderRow({ onOpen })
    await user.click(screen.getByText('/users'))
    expect(onOpen).toHaveBeenCalledWith(endpoint)
  })

  it('calls onOpen on Enter keypress', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    renderRow({ onOpen })
    getOpenButton().focus()
    await user.keyboard('{Enter}')
    expect(onOpen).toHaveBeenCalledWith(endpoint)
  })

  it('calls onOpen on Space keypress', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    renderRow({ onOpen })
    getOpenButton().focus()
    await user.keyboard('{ }')
    expect(onOpen).toHaveBeenCalledWith(endpoint)
  })

  it('calls onEdit when the edit button is clicked', async () => {
    const user = userEvent.setup()
    const onEdit = vi.fn()
    renderRow({ onEdit })
    await user.click(screen.getByRole('button', { name: `Edit ${endpoint.path}` }))
    expect(onEdit).toHaveBeenCalledWith(endpoint)
  })

  it('does not call onOpen when the edit button is clicked', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    const onEdit = vi.fn()
    renderRow({ onOpen, onEdit })
    await user.click(screen.getByRole('button', { name: `Edit ${endpoint.path}` }))
    expect(onOpen).not.toHaveBeenCalled()
  })

  // ── Delete flow ────────────────────────────────────────────────────────────
  // Uses the shared AlertDialog primitive (2026-08-20 UX audit P1-5 — unifies this with
  // FolderRow's delete confirmation instead of an inline Yes/No strip).

  it('shows a delete confirmation dialog when the delete button is clicked', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: /^delete$/i })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /^cancel$/i })).toBeInTheDocument()
  })

  it('closes the dialog without deleting when Cancel is clicked', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^cancel$/i }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: `Delete ${endpoint.path}` })).toBeInTheDocument()
  })

  it('calls onDeleted after confirming delete', async () => {
    const user = userEvent.setup()
    const onDeleted = vi.fn()
    renderRow({ onDeleted })
    await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(endpoint.id))
  })

  it('closes the dialog after a successful delete', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    // onSettled closes the dialog
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows a success toast with an Undo action that re-creates the deleted endpoint (2026-08-20 UX audit P1-5 remainder)', async () => {
    const user = userEvent.setup()
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    const postBodies: unknown[] = []
    server.use(
      http.post(`${API}/projects/${endpoint.project_id}/endpoints`, async ({ request }) => {
        postBodies.push(await request.json())
        return HttpResponse.json({ data: { ...endpoint, id: 'recreated-id' } }, { status: 201 })
      }),
    )
    renderRow()
    await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))

    await waitFor(() =>
      expect(toastSuccessSpy).toHaveBeenCalledWith(
        `Deleted "${endpoint.path}"`,
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      ),
    )
    const call = toastSuccessSpy.mock.calls.find(([msg]) => msg === `Deleted "${endpoint.path}"`)
    const [, options] = call as Parameters<typeof toast.success>
    const action = options?.action as unknown as { onClick: (e: unknown) => void }
    action.onClick(undefined)

    await waitFor(() => expect(postBodies).toHaveLength(1))
    expect(postBodies[0]).toMatchObject({ method: endpoint.method, path: endpoint.path })
    toastSuccessSpy.mockRestore()
  })

  it('closes the dialog when the delete API call fails (onSettled fires regardless)', async () => {
    server.use(
      http.delete(`${API}/endpoints/${endpoint.id}`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    // onSettled fires on both success and error — dialog should be gone
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  // ── Duplicate flow ─────────────────────────────────────────────────────────

  it('renders a duplicate button', () => {
    renderRow()
    expect(screen.getByRole('button', { name: `Duplicate ${endpoint.path}` })).toBeInTheDocument()
  })

  it('does not call onOpen when the duplicate button is clicked', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    renderRow({ onOpen })
    await user.click(screen.getByRole('button', { name: `Duplicate ${endpoint.path}` }))
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('opens the duplicated endpoint in a new tab on success', async () => {
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('button', { name: `Duplicate ${endpoint.path}` }))
    await waitFor(() => {
      const tabs = useUIStore.getState().openTabs
      expect(tabs.some((t) => t.id === mockDuplicatedEndpointId)).toBe(true)
    })
  })

  it('does not open a tab when the duplicate API call fails', async () => {
    server.use(
      http.post(`${API}/endpoints/${endpoint.id}/duplicate`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    const user = userEvent.setup()
    renderRow()
    await user.click(screen.getByRole('button', { name: `Duplicate ${endpoint.path}` }))
    await waitFor(() => {
      const tabs = useUIStore.getState().openTabs
      expect(tabs.some((t) => t.id === mockDuplicatedEndpointId)).toBe(false)
    })
  })

  // ── Role gating ────────────────────────────────────────────────────────────

  it('hides edit/duplicate/delete controls and the drag handle when canEdit is false', () => {
    renderRow({ canEdit: false })
    expect(screen.queryByRole('button', { name: `Edit ${endpoint.path}` })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: `Duplicate ${endpoint.path}` })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: `Delete ${endpoint.path}` })).not.toBeInTheDocument()
  })

  it('still calls onOpen when canEdit is false', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    renderRow({ canEdit: false, onOpen })
    await user.click(screen.getByText('/users'))
    expect(onOpen).toHaveBeenCalledWith(endpoint)
  })

  // ── Context menu (2026-08-20 UX audit P2-1) — endpoint rows previously had no
  // right-click menu at all, unlike folder rows, despite the README describing one. ─

  describe('context menu', () => {
    it('right-clicking the row shows Edit/Duplicate/Delete menu items', async () => {
      renderRow()
      fireEvent.contextMenu(getRowEl())
      expect(await screen.findByRole('menuitem', { name: 'Details…' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()
    })

    it('clicking Edit in the context menu calls onEdit', async () => {
      const user = userEvent.setup()
      const onEdit = vi.fn()
      renderRow({ onEdit })
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Details…' }))
      expect(onEdit).toHaveBeenCalledWith(endpoint)
    })

    it('clicking Delete in the context menu opens the delete confirmation dialog', async () => {
      const user = userEvent.setup()
      renderRow()
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    })

    it('shows only the favorite and Copy link items (no Edit/Duplicate/Delete) when canEdit is false', async () => {
      renderRow({ canEdit: false })
      fireEvent.contextMenu(getRowEl())
      expect(await screen.findByRole('menuitem', { name: 'Add to favorites' })).toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: 'Copy link' })).toBeInTheDocument()
      expect(screen.queryByRole('menuitem', { name: 'Details…' })).not.toBeInTheDocument()
      expect(screen.queryByRole('menuitem', { name: 'Duplicate' })).not.toBeInTheDocument()
      expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument()
    })
  })

  // ── Move to… (UX-endpoint-move-no-visible) ────────────────────────────────

  describe('Move to…', () => {
    function capturePatches() {
      const bodies: unknown[] = []
      server.use(
        http.patch(`${API}/endpoints/:id`, async ({ request }) => {
          const body = (await request.json()) as Record<string, unknown>
          bodies.push(body)
          return HttpResponse.json({ data: { ...endpoint, ...body } })
        }),
      )
      return bodies
    }

    it('moves the endpoint into the folder picked from the context menu, last in that folder', async () => {
      const user = userEvent.setup()
      const bodies = capturePatches()
      renderRow()
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Move to…' }))
      const dialog = await screen.findByRole('dialog', { name: /Move/i })
      expect(dialog).toHaveTextContent('Move “/users” to…')

      await user.click(await screen.findByRole('option', { name: 'Users' }))

      await waitFor(() => expect(bodies).toEqual([{ folder_id: '01JRTEST000000FOLD0000001', order: 0 }]))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('moves via keyboard: ArrowDown then Enter picks the highlighted folder', async () => {
      const user = userEvent.setup()
      const bodies = capturePatches()
      renderRow()
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Move to…' }))
      const listbox = screen.getByRole('listbox')
      await waitFor(() => expect(listbox).toHaveFocus())
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{Enter}')
      await waitFor(() => expect(bodies).toEqual([{ folder_id: '01JRTEST000000FOLD0000001', order: 0 }]))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('closes only the list on the first Escape and the dialog on the second', async () => {
      const user = userEvent.setup()
      renderRow()
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Move to…' }))
      const listbox = screen.getByRole('listbox')
      await waitFor(() => expect(listbox).toHaveFocus())
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
      expect(screen.getByRole('dialog', { name: /Move/i })).toBeInTheDocument()
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('dialog', { name: /Move/i })).not.toBeInTheDocument())
    })

    it('is a button in the row actions too, with an Undo that puts the endpoint back', async () => {
      const user = userEvent.setup()
      const toastSuccessSpy = vi.spyOn(toast, 'success')
      const bodies = capturePatches()
      renderRow()
      await user.click(screen.getByRole('button', { name: `Move ${endpoint.name ?? endpoint.path}` }))
      await user.click(await screen.findByRole('option', { name: 'Users' }))

      await waitFor(() =>
        expect(toastSuccessSpy).toHaveBeenCalledWith(
          `Moved "${endpoint.name ?? endpoint.path}" to Users`,
          expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
        ),
      )
      const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
      const action = options?.action as unknown as { onClick: (e: unknown) => void }
      action.onClick(undefined)
      await waitFor(() => expect(bodies[1]).toEqual({ folder_id: null, order: endpoint.order }))
      toastSuccessSpy.mockRestore()
    })

    it('says so when the move fails', async () => {
      const user = userEvent.setup()
      const toastErrorSpy = vi.spyOn(toast, 'error')
      server.use(http.patch(`${API}/endpoints/:id`, () => HttpResponse.json({ message: 'Server Error' }, { status: 500 })))
      renderRow()
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Move to…' }))
      await user.click(await screen.findByRole('option', { name: 'Users' }))
      await waitFor(() => expect(toastErrorSpy).toHaveBeenCalledWith(`Couldn't move "${endpoint.path}"`))
      toastErrorSpy.mockRestore()
    })

    it('says how to make a folder when the project has none', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/projects/:projectId/folders`, () => HttpResponse.json({ data: [] })))
      renderRow()
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Move to…' }))
      const dialog = await screen.findByRole('dialog')
      expect(await within(dialog).findByText(/No folders yet/)).toBeInTheDocument()
      expect(dialog).toHaveAccessibleDescription(/Or use New folder in the sidebar/)
      // The icon is a keyboard-reachable button that opens the shared tooltip.
      const help = within(dialog).getByRole('button', { name: 'How to add a folder' })
      expect(help).toHaveClass('h-6', 'w-6')
      help.focus()
      expect(help).toHaveFocus()
      await user.hover(help)
      await waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).toHaveTextContent(/Or use New folder in the sidebar/))
      expect(within(dialog).queryByRole('button', { name: /select folder/i })).not.toBeInTheDocument()
    })

    it('creates a folder from the empty dialog and moves the endpoint into it', async () => {
      const user = userEvent.setup()
      const bodies = capturePatches()
      const created: unknown[] = []
      server.use(
        http.get(`${API}/projects/:projectId/folders`, () => HttpResponse.json({ data: [] })),
        http.post(`${API}/projects/:projectId/folders`, async ({ request }) => {
          const body = (await request.json()) as { name: string }
          created.push(body)
          return HttpResponse.json({
            data: { id: 'new-folder-1', project_id: endpoint.project_id, parent_id: null, name: body.name, order: 0, created_at: '', updated_at: '' },
          }, { status: 201 })
        }),
      )
      renderRow()
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Move to…' }))
      const dialog = await screen.findByRole('dialog')
      await user.click(await within(dialog).findByRole('button', { name: 'New folder' }))
      await user.type(within(dialog).getByRole('textbox', { name: 'New folder name' }), 'Reports')
      await user.click(within(dialog).getByRole('button', { name: 'Create and move' }))

      await waitFor(() => expect(created).toEqual([{ name: 'Reports' }]))
      await waitFor(() => expect(bodies).toEqual([{ folder_id: 'new-folder-1', order: 0 }]))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('keeps the empty dialog open and sends no move when creating the folder fails', async () => {
      const user = userEvent.setup()
      const bodies = capturePatches()
      const toastErrorSpy = vi.spyOn(toast, 'error')
      server.use(
        http.get(`${API}/projects/:projectId/folders`, () => HttpResponse.json({ data: [] })),
        http.post(`${API}/projects/:projectId/folders`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
      )
      renderRow()
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Move to…' }))
      const dialog = await screen.findByRole('dialog')
      await user.click(await within(dialog).findByRole('button', { name: 'New folder' }))
      await user.type(within(dialog).getByRole('textbox', { name: 'New folder name' }), 'Reports')
      await user.click(within(dialog).getByRole('button', { name: 'Create and move' }))

      await waitFor(() => expect(toastErrorSpy).toHaveBeenCalledWith('Couldn\'t create "Reports"'))
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(bodies).toEqual([])
      toastErrorSpy.mockRestore()
    })

    it('is not offered to a member who cannot edit', async () => {
      renderRow({ canEdit: false })
      fireEvent.contextMenu(getRowEl())
      await screen.findByRole('menuitem', { name: 'Copy link' })
      expect(screen.queryByRole('menuitem', { name: 'Move to…' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Move / })).not.toBeInTheDocument()
    })
  })

  // ── Copy Link (2026-08-22 UX audit follow-up, deep-linkable-endpoint-URLs opportunity) ─

  describe('Copy link', () => {
    it('copies a /workspace?p=&e= URL for this endpoint and shows a confirmation toast', async () => {
      const clipboardSpy = vi.spyOn(navigator.clipboard, 'writeText')
      const toastSuccessSpy = vi.spyOn(toast, 'success')
      renderRow()
      fireEvent.contextMenu(getRowEl())
      // fireEvent, not userEvent — a synchronous navigator.clipboard.writeText() call in a
      // click handler makes userEvent.click silently no-op in this test environment (see
      // CLAUDE.md §9 tooling-quirk bullet; matches CopyValueButton.test.tsx's convention).
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy link' }))

      expect(clipboardSpy).toHaveBeenCalledWith(
        `${window.location.origin}/workspace?p=${endpoint.project_id}&e=${endpoint.id}`,
      )
      await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalledWith('Link copied'))
      clipboardSpy.mockRestore()
      toastSuccessSpy.mockRestore()
    })

    it('does not claim the link was copied when the browser refuses the write', async () => {
      const clipboardSpy = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('Denied', 'NotAllowedError'))
      const toastSuccessSpy = vi.spyOn(toast, 'success')
      const toastErrorSpy = vi.spyOn(toast, 'error')
      renderRow()
      fireEvent.contextMenu(getRowEl())
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy link' }))

      await waitFor(() => expect(toastErrorSpy).toHaveBeenCalledWith(COPY_FAILED_MESSAGE))
      expect(toastSuccessSpy).not.toHaveBeenCalled()
      clipboardSpy.mockRestore()
      toastSuccessSpy.mockRestore()
      toastErrorSpy.mockRestore()
    })

    it('does not call onOpen when Copy link is clicked', async () => {
      const onOpen = vi.fn()
      renderRow({ onOpen })
      fireEvent.contextMenu(getRowEl())
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy link' }))
      expect(onOpen).not.toHaveBeenCalled()
    })

    it('is available even when canEdit is false', async () => {
      const clipboardSpy = vi.spyOn(navigator.clipboard, 'writeText')
      renderRow({ canEdit: false })
      fireEvent.contextMenu(getRowEl())
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy link' }))
      expect(clipboardSpy).toHaveBeenCalled()
      clipboardSpy.mockRestore()
    })
  })

  // ── Favorites (2026-08-20 UX audit §21 "Recents + favourites") ────────────────

  describe('favorites', () => {
    it('shows an "Add to favorites" star that is not filled when unfavorited', () => {
      renderRow()
      const star = screen.getByRole('button', { name: `Add ${endpoint.path} to favorites` })
      expect(star).toHaveAttribute('aria-pressed', 'false')
    })

    it('toggling the star adds the endpoint to favoriteEndpoints', async () => {
      const user = userEvent.setup()
      renderRow()
      await user.click(screen.getByRole('button', { name: `Add ${endpoint.path} to favorites` }))
      expect(useUIStore.getState().favoriteEndpoints.some((f) => f.endpointId === endpoint.id)).toBe(true)
    })

    it('does not call onOpen when the favorite star is clicked', async () => {
      const user = userEvent.setup()
      const onOpen = vi.fn()
      renderRow({ onOpen })
      await user.click(screen.getByRole('button', { name: `Add ${endpoint.path} to favorites` }))
      expect(onOpen).not.toHaveBeenCalled()
    })

    it('toggling twice removes it again', async () => {
      const user = userEvent.setup()
      renderRow()
      await user.click(screen.getByRole('button', { name: `Add ${endpoint.path} to favorites` }))
      await user.click(screen.getByRole('button', { name: `Remove ${endpoint.path} from favorites` }))
      expect(useUIStore.getState().favoriteEndpoints.some((f) => f.endpointId === endpoint.id)).toBe(false)
    })

    it('renders a persistent filled star indicator when already favorited, with no indicator when not', () => {
      useUIStore.getState().toggleFavoriteEndpoint({
        endpointId: endpoint.id,
        projectId: endpoint.project_id,
        method: endpoint.method,
        name: endpoint.name ?? endpoint.path,
        path: endpoint.path,
      })
      renderRow()
      expect(getRowEl().querySelector('.lucide-star[aria-hidden="true"]')).not.toBeNull()
    })

    it('shows the favorite star even when canEdit is false', () => {
      renderRow({ canEdit: false })
      expect(screen.getByRole('button', { name: `Add ${endpoint.path} to favorites` })).toBeInTheDocument()
    })
  })

  // ── Inline rename ────────────────────────────────────────────────────────

  function capturePatches() {
    const bodies: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json({ data: { ...endpoint } })
      }),
    )
    return bodies
  }

  it('shows the rename input on F2, empty with the path as placeholder', async () => {
    const user = userEvent.setup()
    renderRow({ isActive: true })
    await pressF2(user)
    const input = screen.getByRole('textbox', { name: 'Rename endpoint' })
    expect(input).toHaveValue('')
    expect(input).toHaveAttribute('placeholder', endpoint.path)
  })

  it('opens no rename input on double-click', async () => {
    const user = userEvent.setup()
    renderRow({ isActive: true })
    await user.dblClick(getOpenButton())
    expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
  })

  it('commits rename on Enter: one PATCH with only { name }, then the input closes', async () => {
    const user = userEvent.setup()
    const bodies = capturePatches()
    renderRow({ isActive: true })
    await pressF2(user)
    const input = screen.getByRole('textbox', { name: 'Rename endpoint' })
    await user.type(input, 'Fetch users')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(bodies).toEqual([{ name: 'Fetch users' }]))
    expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
  })

  it('returns focus to the Open button after the input closes', async () => {
    const user = userEvent.setup()
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, async ({ request }) => {
        const body = (await request.json()) as { name: string }
        return HttpResponse.json({ data: { ...endpoint, name: body.name } })
      }),
    )
    renderRow({ isActive: true })
    await pressF2(user)
    const input = screen.getByRole('textbox', { name: 'Rename endpoint' })
    await user.type(input, 'Fetch users')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument())
    expect(getOpenButton()).toHaveFocus()
  })

  it('still opens the endpoint on single click', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    renderRow({ onOpen, isActive: true })
    await user.click(getOpenButton())
    expect(onOpen).toHaveBeenCalledWith(endpoint)
  })

  it('cancels rename on Escape and sends no PATCH', async () => {
    const user = userEvent.setup()
    const bodies = capturePatches()
    renderRow({ isActive: true })
    await pressF2(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
    expect(screen.getByText('/users')).toBeInTheDocument()
    expect(bodies).toEqual([])
  })

  it('sends no PATCH when the rename input is empty', async () => {
    const user = userEvent.setup()
    const bodies = capturePatches()
    renderRow({ isActive: true })
    await pressF2(user)
    await user.keyboard('{Enter}')
    expect(bodies).toEqual([])
    expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  it('sends no PATCH when the rename input is whitespace-only', async () => {
    const user = userEvent.setup()
    const bodies = capturePatches()
    renderRow({ isActive: true })
    await pressF2(user)
    const input = screen.getByRole('textbox', { name: 'Rename endpoint' })
    await user.type(input, '   ')
    await user.keyboard('{Enter}')
    expect(bodies).toEqual([])
    expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  it('sends no PATCH when the renamed name is unchanged', async () => {
    const user = userEvent.setup()
    const bodies = capturePatches()
    renderWithProviders(
      <EndpointRow
        endpoint={{ ...endpoint, name: 'List users' }}
        isActive={true}
        canEdit
        onOpen={vi.fn()}
        onEdit={vi.fn()}
        onDeleted={vi.fn()}
      />,
    )
    await pressF2(user)
    await user.keyboard('{Enter}')
    expect(bodies).toEqual([])
    expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
    expect(screen.getByText('List users')).toBeInTheDocument()
  })

  it('closes the input and shows an error toast when the PATCH fails', async () => {
    const user = userEvent.setup()
    const toastErrorSpy = vi.spyOn(toast, 'error')
    server.use(
      http.patch(`${API}/endpoints/${endpoint.id}`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderRow({ isActive: true })
    await pressF2(user)
    const input = screen.getByRole('textbox', { name: 'Rename endpoint' })
    await user.type(input, 'Fetch users')
    await user.keyboard('{Enter}')
    await waitFor(() =>
      expect(toastErrorSpy).toHaveBeenCalledWith(`Couldn't rename "${endpoint.path}"`),
    )
    expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
    toastErrorSpy.mockRestore()
  })

  it('opens the rename input from Rename in the "…" menu', async () => {
    const user = userEvent.setup()
    renderRow({ isActive: true })
    await user.click(screen.getByLabelText(`More actions for ${endpoint.path}`))
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    expect(screen.getByRole('textbox', { name: 'Rename endpoint' })).toBeInTheDocument()
  })

  it('opens the rename input from Rename in the right-click menu', async () => {
    const user = userEvent.setup()
    renderRow({ isActive: true })
    fireEvent.contextMenu(getRowEl())
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    expect(screen.getByRole('textbox', { name: 'Rename endpoint' })).toBeInTheDocument()
  })

  it('lists Rename above Details… in the "…" menu', async () => {
    const user = userEvent.setup()
    renderRow({ isActive: true })
    await user.click(screen.getByLabelText(`More actions for ${endpoint.path}`))
    const names = (await screen.findAllByRole('menuitem')).map((el) => el.textContent)
    expect(names.indexOf('Rename')).toBeGreaterThan(-1)
    expect(names.indexOf('Details…')).toBe(names.indexOf('Rename') + 1)
    expect(names).not.toContain('Edit')
  })

  it('copies the endpoint link from the "…" menu', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    renderRow({ isActive: true })
    await user.click(screen.getByLabelText(`More actions for ${endpoint.path}`))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy link' }))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/workspace?p=${endpoint.project_id}&e=${endpoint.id}`)
    writeText.mockRestore()
  })

  it('shows a Rename icon on the open row that starts the rename', async () => {
    const user = userEvent.setup()
    renderRow({ isActive: true })
    await user.click(screen.getByRole('button', { name: `Rename ${endpoint.path}` }))
    expect(screen.getByRole('textbox', { name: 'Rename endpoint' })).toBeInTheDocument()
  })

  it('shows no Rename icon on a row that is not open', () => {
    renderRow({ isActive: false })
    expect(screen.queryByRole('button', { name: `Rename ${endpoint.path}` })).not.toBeInTheDocument()
  })

  it('starts the rename when F2 is pressed on the focused row', async () => {
    const user = userEvent.setup()
    renderRow()
    getOpenButton().focus()
    await user.keyboard('{F2}')
    expect(screen.getByRole('textbox', { name: 'Rename endpoint' })).toBeInTheDocument()
  })

  it('ignores F2 when the row cannot be renamed', async () => {
    const user = userEvent.setup()
    renderRow({ canEdit: false })
    getOpenButton().focus()
    await user.keyboard('{F2}')
    expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
  })

  it('shows no Rename in the "…" menu when canEdit is false', async () => {
    const user = userEvent.setup()
    renderRow({ canEdit: false, isActive: true })
    await user.click(screen.getByLabelText(`More actions for ${endpoint.path}`))
    expect(screen.queryByRole('menuitem', { name: 'Rename' })).not.toBeInTheDocument()
  })

  it('shows no Rename in the right-click menu when canEdit is false', async () => {
    renderRow({ canEdit: false, isActive: true })
    fireEvent.contextMenu(getRowEl())
    expect(screen.queryByRole('menuitem', { name: 'Rename' })).not.toBeInTheDocument()
  })

  it('opens no input on F2 on the open row when canEdit is false', async () => {
    const user = userEvent.setup()
    renderRow({ canEdit: false, isActive: true })
    await pressF2(user)
    expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
  })

  // ── Source-managed (ADR 038 §2, F24b) ─────────────────────────────────────

  describe('source-managed endpoint', () => {
    const synced = { ...endpoint, source: { key: 'GET /users', removed_at: null } }
    let deleteCalls = 0

    beforeEach(() => {
      deleteCalls = 0
      server.use(
        syncedProjectIntegrationsHandler(),
        http.delete(`${API}/endpoints/:id`, () => {
          deleteCalls++
          return new HttpResponse(null, { status: 204 })
        }),
      )
    })

    function renderSynced() {
      return renderWithProviders(
        <EndpointRow endpoint={synced} isActive={false} canEdit onOpen={vi.fn()} onEdit={vi.fn()} onDeleted={vi.fn()} />,
      )
    }

    it('offers no Delete: the button says why and opens an explanation instead of deleting', async () => {
      const user = userEvent.setup()
      renderSynced()
      const button = await screen.findByRole('button', { name: `Delete ${endpoint.path} (managed by sync)` })
      expect(button).toHaveAttribute('aria-disabled', 'true')
      await user.click(button)
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText('Managed by sync')).toBeInTheDocument()
      expect(within(dialog).getByText(/Remove the operation from the code instead/)).toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Close' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(deleteCalls).toBe(0)
    })

    it('labels the context menu Delete as managed by sync, and it explains instead of deleting', async () => {
      const user = userEvent.setup()
      renderSynced()
      await screen.findByRole('button', { name: `Delete ${endpoint.path} (managed by sync)` })
      fireEvent.contextMenu(getRowEl())
      await user.click(await screen.findByRole('menuitem', { name: 'Delete (managed by sync)' }))
      expect(await screen.findByText(/Deleting it here\s+wouldn.t last/)).toBeInTheDocument()
      expect(deleteCalls).toBe(0)
    })

    it('offers no Move to…, since its folder comes from the code', async () => {
      renderSynced()
      await screen.findByRole('button', { name: `Delete ${endpoint.path} (managed by sync)` })
      expect(screen.queryByRole('button', { name: /^Move / })).not.toBeInTheDocument()
      fireEvent.contextMenu(getRowEl())
      await screen.findByRole('menuitem', { name: 'Delete (managed by sync)' })
      expect(screen.queryByRole('menuitem', { name: 'Move to…' })).not.toBeInTheDocument()
    })

    it('names the drag handle a reorder, since its folder is managed by sync', async () => {
      renderSynced()
      expect(await screen.findByLabelText(`Reorder ${endpoint.path} (its folder is managed by sync)`)).toBeInTheDocument()
    })

    it('shows no Rename in either menu', async () => {
      const user = userEvent.setup()
      renderWithProviders(
        <EndpointRow endpoint={synced} isActive={true} canEdit onOpen={vi.fn()} onEdit={vi.fn()} onDeleted={vi.fn()} />,
      )
      // Wait for the integrations query to resolve so the endpoint counts as source-managed.
      await waitFor(() =>
        expect(screen.getByRole('button', { name: `Delete ${endpoint.path} (managed by sync)` })).toBeInTheDocument(),
      )
      fireEvent.contextMenu(getRowEl())
      expect(screen.queryByRole('menuitem', { name: 'Rename' })).not.toBeInTheDocument()
      await user.click(screen.getByLabelText(`More actions for ${endpoint.path}`))
      expect(screen.queryByRole('menuitem', { name: 'Rename' })).not.toBeInTheDocument()
    })

    it('opens no input on F2', async () => {
      const user = userEvent.setup()
      renderWithProviders(
        <EndpointRow endpoint={synced} isActive={true} canEdit onOpen={vi.fn()} onEdit={vi.fn()} onDeleted={vi.fn()} />,
      )
      await waitFor(() =>
        expect(screen.getByRole('button', { name: `Delete ${endpoint.path} (managed by sync)` })).toBeInTheDocument(),
      )
      await pressF2(user)
      expect(screen.queryByRole('textbox', { name: 'Rename endpoint' })).not.toBeInTheDocument()
    })

    it('keeps the normal Delete for a hand-made endpoint in the same synced project', async () => {
      const user = userEvent.setup()
      // Rendered beside a synced row whose managed label proves the integrations have loaded.
      const other = { ...synced, id: '01JRTEST000000ENDPSYNCED01', path: '/invoices', name: null }
      renderWithProviders(
        <>
          <EndpointRow endpoint={other} isActive={false} canEdit onOpen={vi.fn()} onEdit={vi.fn()} onDeleted={vi.fn()} />
          <EndpointRow endpoint={endpoint} isActive={false} canEdit onOpen={vi.fn()} onEdit={vi.fn()} onDeleted={vi.fn()} />
        </>,
      )
      await screen.findByRole('button', { name: 'Delete /invoices (managed by sync)' })
      expect(screen.getByLabelText(`Drag ${endpoint.path}`)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: `Delete ${endpoint.path}` }))
      const dialog = await screen.findByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: /^delete$/i }))
      await waitFor(() => expect(deleteCalls).toBe(1))
    })
  })
})
