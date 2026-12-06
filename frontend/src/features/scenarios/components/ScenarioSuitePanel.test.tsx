import { beforeEach, describe, it, expect, vi } from 'vitest'
import { playUndo } from '@/lib/sakuga/playUndo'

vi.mock('@/lib/sakuga/playUndo', () => ({ playUndo: vi.fn() }))
import { act, screen, waitFor, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetScenarioRunStore, useScenarioRunStore } from '@/stores/scenarioRunStore'
import { mockUser, mockScenarioSuites, mockProjects } from '@/test/handlers'
import { applyScenarioSuiteTemplate, defaultForm } from '@/lib/stepDraft'
import { ScenarioSuitePanel } from './ScenarioSuitePanel'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

describe('ScenarioSuitePanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetScenarioRunStore()
    resetUIStore()
  })

  it('renders section header', () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    expect(screen.getByText('Workflows')).toBeInTheDocument()
  })

  it('shows loading skeletons while fetching', () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, async () => {
        await new Promise(() => { /* never resolves */ })
      }),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    expect(screen.queryByText('Coupon Race')).not.toBeInTheDocument()
  })

  it("shows the thread and step counts in the row's tooltip, not as text", async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => expect(screen.getByText('Coupon Race')).toBeInTheDocument())
    expect(screen.queryByText('5 threads · 1 step')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open workflow Coupon Race' })).toHaveAttribute(
      'title',
      'Coupon Race · 5 threads · 1 step',
    )
  })

  // The name wraps to two lines in the narrow sidebar instead of being cut; the row's tooltip
  // (UI-07) carries the rest, so a longer name stays reachable on hover.
  it('lets a long workflow name wrap to two lines instead of cutting it', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => expect(screen.getByText('Coupon Race')).toBeInTheDocument())
    const name = screen.getByText('Coupon Race')
    expect(name).toHaveClass('line-clamp-2')
    expect(name).not.toHaveClass('truncate')
    expect(name).not.toHaveClass('font-mono')
  })

  it('shows empty state when no suites', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => expect(screen.getByText('No workflows')).toBeInTheDocument())
  })

  it('error state shown when fetch fails', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() =>
      expect(screen.getByText(/failed to load workflows/i)).toBeInTheDocument(),
    )
  })

  it('offers Retry after a failed load, and lists the workflows once it works', async () => {
    let failing = true
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () =>
        failing
          ? HttpResponse.json({ message: 'Server Error' }, { status: 500 })
          : HttpResponse.json({ data: mockScenarioSuites }),
      ),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    const retry = await screen.findByRole('button', { name: 'Retry' })
    failing = false
    fireEvent.click(retry)
    await waitFor(() => expect(screen.queryByText(/failed to load workflows/i)).not.toBeInTheDocument())
    expect(await screen.findByText(mockScenarioSuites[0].name)).toBeInTheDocument()
  })

  it('keeps Edit/Delete controls in the accessibility tree without requiring hover (Finding 13)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => expect(screen.getByText('Coupon Race')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /edit workflow/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /delete workflow/i })).toBeInTheDocument()
  })

  it('renders a Duplicate control alongside Edit/Delete (Finding 17)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => expect(screen.getByText('Coupon Race')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /duplicate workflow Coupon Race/i })).toBeInTheDocument()
  })

  // Workflow-as-a-Tab (P2-7) — ScenarioSuitePanel no longer renders the editor/run dialog
  // itself; it opens a `type: 'scenario'` tab (rendered by WorkspacePage's tab-content
  // switch, tested separately in ScenarioSuiteEditView.test.tsx/ScenarioRunView.test.tsx)
  // and, for create flows, a one-shot `pendingScenarioSeed` entry the new tab consumes.

  it('+ menu → "Blank workflow" opens a new Workflow tab in edit mode with no pending seed', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    const tabsBefore = useUIStore.getState().openTabs.length
    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    await user.click(await screen.findByText('Blank workflow'))

    const { openTabs, activeTabId, activeScenarioTabViewMode, pendingScenarioSeed } = useUIStore.getState()
    expect(openTabs).toHaveLength(tabsBefore + 1)
    const newTab = openTabs.find((t) => t.type === 'scenario')!
    expect(newTab).toBeDefined()
    expect(activeTabId).toBe(newTab.id)
    expect(activeScenarioTabViewMode[newTab.id]).toBe('edit')
    expect(pendingScenarioSeed[newTab.id]).toBeUndefined()
  })

  it('+ menu lists the two starter Workflow templates', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    expect(await screen.findByText('Race a single endpoint')).toBeInTheDocument()
    expect(screen.getByText('Login → setup → race')).toBeInTheDocument()
  })

  it('+ menu → a starter template opens a new Workflow tab with a matching pending seed', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    await user.click(await screen.findByText('Race a single endpoint'))

    const { openTabs, pendingScenarioSeed } = useUIStore.getState()
    const newTab = openTabs.find((t) => t.type === 'scenario')!
    expect(pendingScenarioSeed[newTab.id]).toEqual({ initialTemplate: 'race-single-endpoint' })
  })

  it('an empty list shows "No workflows" with Race one endpoint, Login → setup → race and Blank', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)

    expect(await screen.findByText('No workflows')).toBeInTheDocument()
    expect(screen.queryByText(/start from a template/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Login → setup → race' })).toHaveAttribute('title', expect.stringMatching(/1-thread setup/))
    expect(screen.getByRole('button', { name: 'Blank' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Race one endpoint' }))
    const { openTabs, pendingScenarioSeed } = useUIStore.getState()
    const newTab = openTabs.find((t) => t.type === 'scenario')!
    expect(pendingScenarioSeed[newTab.id]).toEqual({ initialTemplate: 'race-single-endpoint' })
  })

  it('clicking a suite row opens its tab in Run view', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    fireEvent.click(screen.getByRole('button', { name: /open workflow Coupon Race/i }))

    const { openTabs, activeTabId, activeScenarioTabViewMode } = useUIStore.getState()
    const tab = openTabs.find((t) => t.id === mockScenarioSuites[0].id)
    expect(tab).toBeDefined()
    expect(tab?.type).toBe('scenario')
    expect(activeTabId).toBe(mockScenarioSuites[0].id)
    expect(activeScenarioTabViewMode[mockScenarioSuites[0].id]).toBe('run')
  })

  it('edit pencil opens the suite\'s tab in Edit view', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    fireEvent.click(screen.getByRole('button', { name: /edit workflow Coupon Race/i }))

    const { openTabs, activeScenarioTabViewMode } = useUIStore.getState()
    expect(openTabs.find((t) => t.id === mockScenarioSuites[0].id)).toBeDefined()
    expect(activeScenarioTabViewMode[mockScenarioSuites[0].id]).toBe('edit')
  })

  it('delete button shows inline confirm, cancel restores the row', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    fireEvent.click(screen.getByRole('button', { name: /delete workflow Coupon Race/i }))
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(screen.getByText('Coupon Race')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
  })

  it('retires a Run shortcut press that finds no active workflow, so it cannot run one opened later', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    act(() => {
      useUIStore.setState({ activeScenarioSuiteId: null })
      useUIStore.getState().triggerRunActiveScenarioSuite()
    })

    const { runActiveScenarioSuiteTrigger, handledRunActiveScenarioSuiteTrigger } = useUIStore.getState()
    expect(handledRunActiveScenarioSuiteTrigger).toBe(runActiveScenarioSuiteTrigger)
  })

  it('Escape backs out of the delete confirmation without deleting', async () => {
    let deleteCallCount = 0
    server.use(
      http.delete(`${API}/scenario-suites/:id`, () => {
        deleteCallCount++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    fireEvent.click(screen.getByRole('button', { name: /delete workflow Coupon Race/i }))
    // Focus lands on the safe choice, so Escape reaches the confirmation from the keyboard.
    expect(screen.getByRole('button', { name: /^cancel$/i })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' })

    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
    expect(screen.getByText('Coupon Race')).toBeInTheDocument()
    expect(deleteCallCount).toBe(0)
  })

  it('confirming delete fires the mutation and removes the suite from the list', async () => {
    let deleteCallCount = 0
    server.use(
      http.delete(`${API}/scenario-suites/:id`, () => {
        deleteCallCount++
        return new HttpResponse(null, { status: 204 })
      }),
    )

    // WF-06 — a deleted workflow's workflow-local values go with it.
    useScenarioRunStore.getState().mergeWorkflowVariables(mockScenarioSuites[0].id, { authToken: 't' })
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () =>
        HttpResponse.json({ data: mockScenarioSuites.filter((s) => s.id !== mockScenarioSuites[0].id) }),
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: /delete workflow Coupon Race/i }))
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }))

    await waitFor(() => expect(screen.queryByText('Coupon Race')).not.toBeInTheDocument())
    expect(deleteCallCount).toBe(1)
    expect(useScenarioRunStore.getState().workflowVariables).toEqual({})
  })

  it('shows a success toast with an Undo action that restores the deleted workflow under its own id', async () => {
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    const restoredIds: string[] = []
    let createCalls = 0
    server.use(
      http.delete(`${API}/scenario-suites/:id`, () => new HttpResponse(null, { status: 204 })),
      http.post(`${API}/scenario-suites/:id/restore`, ({ params }) => {
        restoredIds.push(params.id as string)
        return HttpResponse.json({ data: mockScenarioSuites[0] })
      }),
      http.post(`${API}/projects/:projectId/scenario-suites`, () => {
        createCalls += 1
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], id: 'recreated-id' } }, { status: 201 })
      }),
    )

    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    fireEvent.click(screen.getByRole('button', { name: /delete workflow Coupon Race/i }))
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }))

    await waitFor(() =>
      expect(toastSuccessSpy).toHaveBeenCalledWith(
        `Deleted "${mockScenarioSuites[0].name}"`,
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      ),
    )
    const call = toastSuccessSpy.mock.calls.find(([msg]) => msg === `Deleted "${mockScenarioSuites[0].name}"`)
    const [, options] = call as Parameters<typeof toast.success>
    const action = options?.action as unknown as { onClick: (e: unknown) => void }
    const pressed = { currentTarget: document.createElement('button') }
    action.onClick(pressed)
    expect(playUndo).toHaveBeenCalledWith(pressed)

    await waitFor(() => expect(restoredIds).toEqual([mockScenarioSuites[0].id]))
    expect(createCalls).toBe(0)
    await waitFor(() => expect(toastSuccessSpy).toHaveBeenCalledWith(`Restored "${mockScenarioSuites[0].name}"`))
    await waitFor(() => expect(screen.getByText('Coupon Race')).toBeInTheDocument())
    toastSuccessSpy.mockRestore()
  })

  it('names the run count in the delete confirmation', async () => {
    // Two runs → "2 runs" with the tooltip, scoped to the confirmation row.
    // Asserts `2 runs`, which only the new code produces, so the test fails without the change.
    server.use(
      http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [{ id: 'run-1' }, { id: 'run-2' }] })),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    fireEvent.click(screen.getByRole('button', { name: /delete workflow Coupon Race/i }))
    const deleteButton = screen.getByRole('button', { name: /^delete$/i })
    expect(deleteButton).toBeInTheDocument()
    const confirmRow = deleteButton.closest('div')
    expect(confirmRow).not.toBeNull()
    await waitFor(() => expect(within(confirmRow!).getByText('2 runs')).toBeInTheDocument())
    expect(within(confirmRow!).getByText('2 runs')).toHaveAttribute('title', 'Its run history is deleted with it')
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
  })

  it('no longer warns that Undo loses the run history, since Undo now restores it', async () => {
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    server.use(
      http.delete(`${API}/scenario-suites/:id`, () => new HttpResponse(null, { status: 204 })),
      http.get(`${API}/scenario-suites/:suiteId/runs`, () => HttpResponse.json({ data: [{ id: 'run-1' }] })),
    )

    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    fireEvent.click(screen.getByRole('button', { name: /delete workflow Coupon Race/i }))
    const deleteButton = screen.getByRole('button', { name: /^delete$/i })
    expect(deleteButton).toBeInTheDocument()
    const confirmRow = deleteButton.closest('div')
    expect(confirmRow).not.toBeNull()
    await waitFor(() => expect(within(confirmRow!).getByText('1 run')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }))

    await waitFor(() =>
      expect(toastSuccessSpy).toHaveBeenCalledWith(
        `Deleted "${mockScenarioSuites[0].name}"`,
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      ),
    )
    const call = toastSuccessSpy.mock.calls.find(([msg]) => msg === `Deleted "${mockScenarioSuites[0].name}"`)
    expect(call?.[1]).not.toHaveProperty('description')
    toastSuccessSpy.mockRestore()
  })

  it('duplicate button fires the mutation and the new suite appears in the list (Finding 17)', async () => {
    let duplicateCallCount = 0
    server.use(
      http.post(`${API}/scenario-suites/:id/duplicate`, () => {
        duplicateCallCount++
        return HttpResponse.json(
          {
            data: {
              ...mockScenarioSuites[0],
              id: '01JRTEST000000SCEN9999998',
              name: `${mockScenarioSuites[0].name} (copy)`,
            },
          },
          { status: 201 },
        )
      }),
    )

    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () =>
        HttpResponse.json({
          data: [
            ...mockScenarioSuites,
            { ...mockScenarioSuites[0], id: '01JRTEST000000SCEN9999998', name: 'Coupon Race (copy)' },
          ],
        }),
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: /duplicate workflow Coupon Race/i }))

    await waitFor(() => expect(screen.getByText('Coupon Race (copy)')).toBeInTheDocument())
    expect(duplicateCallCount).toBe(1)
  })

  it('offers New and every row\'s Edit, Duplicate and Delete to any member: Workflows are member-level (ADR 025)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    expect(screen.getByRole('button', { name: /new workflow/i })).toBeInTheDocument()
    const rowCount = screen.getAllByTestId('scenario-suite-row').length
    expect(screen.getAllByRole('button', { name: /delete workflow/i })).toHaveLength(rowCount)
    expect(screen.getAllByRole('button', { name: /edit workflow/i })).toHaveLength(rowCount)
    expect(screen.getAllByRole('button', { name: /duplicate workflow/i })).toHaveLength(rowCount)
    expect(screen.getByRole('button', { name: /open workflow Coupon Race/i })).toBeInTheDocument()
  })

  it('clicking a suite row sets it as the active workflow (Finding 14)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    fireEvent.click(screen.getByRole('button', { name: /open workflow Coupon Race/i }))
    expect(useUIStore.getState().activeScenarioSuiteId).toBe(mockScenarioSuites[0].id)
  })

  it('Ctrl+Shift+S scroll trigger scrolls the panel into view (Finding 14)', async () => {
    const scrollSpy = vi.spyOn(window.HTMLElement.prototype, 'scrollIntoView')
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    useUIStore.getState().triggerScenarioPanel()
    await waitFor(() => expect(scrollSpy).toHaveBeenCalled())
  })

  // The actual auto-run firing (once ScenarioRunView is mounted+active for the triggered
  // suite) is covered by ScenarioRunView.test.tsx — these tests cover only what
  // ScenarioSuitePanel itself is responsible for: opening the right tab in Run view.

  it('Ctrl+Shift+R run trigger opens the active suite\'s tab in Run view (Finding 14)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    useUIStore.getState().setActiveScenarioSuiteId(mockScenarioSuites[0].id)
    useUIStore.getState().triggerRunActiveScenarioSuite()

    await waitFor(() => {
      const { openTabs, activeScenarioTabViewMode } = useUIStore.getState()
      expect(openTabs.find((t) => t.id === mockScenarioSuites[0].id)).toBeDefined()
      expect(activeScenarioTabViewMode[mockScenarioSuites[0].id]).toBe('run')
    })
  })

  it('Ctrl+Shift+R run trigger is a no-op when no suite is active (Finding 14)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    const tabsBefore = useUIStore.getState().openTabs.length
    useUIStore.getState().triggerRunActiveScenarioSuite()
    await new Promise((r) => setTimeout(r, 0))
    expect(useUIStore.getState().openTabs).toHaveLength(tabsBefore)
  })

  it('Ctrl+Shift+R run trigger is a no-op when the active suite id belongs to another project (Finding 14)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))

    const tabsBefore = useUIStore.getState().openTabs.length
    useUIStore.getState().setActiveScenarioSuiteId('01H-suite-from-a-different-project')
    useUIStore.getState().triggerRunActiveScenarioSuite()
    await new Promise((r) => setTimeout(r, 0))
    expect(useUIStore.getState().openTabs).toHaveLength(tabsBefore)
  })

  it('picking the same untouched starter template twice reuses its tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    await user.click(await screen.findByText('Race a single endpoint'))
    const first = useUIStore.getState().openTabs.filter((t) => t.type === 'scenario')
    expect(first).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    await user.click(await screen.findByText('Race a single endpoint'))
    const second = useUIStore.getState().openTabs.filter((t) => t.type === 'scenario')
    expect(second).toHaveLength(1)
    expect(useUIStore.getState().activeTabId).toBe(first[0].id)
  })

  it('reuses a template tab whose editor already mounted (its draft carries the template)', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    await user.click(await screen.findByText('Race a single endpoint'))
    const [tab] = useUIStore.getState().openTabs.filter((t) => t.type === 'scenario')
    // What the mounted editor does: it consumes the waiting seed and writes the draft.
    useUIStore.getState().clearPendingScenarioSeed(tab.id)
    useUIStore.getState().seedScenarioDraft(
      tab.id,
      applyScenarioSuiteTemplate(defaultForm(undefined), 'race-single-endpoint'),
      'race-single-endpoint',
    )

    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    await user.click(await screen.findByText('Race a single endpoint'))
    expect(useUIStore.getState().openTabs.filter((t) => t.type === 'scenario')).toHaveLength(1)
    expect(useUIStore.getState().activeTabId).toBe(tab.id)
  })

  it('opens a new blank tab, not a saved workflow, while the workflow list is still loading', async () => {
    const user = userEvent.setup()
    useUIStore.getState().openTab({ type: 'scenario', id: 'restored-saved-tab', endpointId: '', projectId })
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, async () => {
        await new Promise(() => { /* never resolves */ })
      }),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    await user.click(await screen.findByText('Blank workflow'))
    const tabs = useUIStore.getState().openTabs.filter((t) => t.type === 'scenario')
    expect(tabs).toHaveLength(2)
    expect(useUIStore.getState().activeTabId).not.toBe('restored-saved-tab')
  })

  it('a different template opens a new tab', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    await user.click(await screen.findByText('Race a single endpoint'))
    await user.click(screen.getByRole('button', { name: /new workflow/i }))
    await user.click(await screen.findByText('Login → setup → race'))
    expect(useUIStore.getState().openTabs.filter((t) => t.type === 'scenario')).toHaveLength(2)
  })
})
