import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetScenarioRunStore } from '@/stores/scenarioRunStore'
import { mockUser, mockScenarioSuites, mockProjects } from '@/test/handlers'
import { ScenarioSuitePanel } from './ScenarioSuitePanel'

const API = 'http://localhost:8000/api'
const STEP_URL = 'https://api.example.com/coupons/redeem'
const projectId = mockProjects[0].id

describe('ScenarioSuitePanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetScenarioRunStore()
    resetUIStore()
  })

  it('renders section header', () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    expect(screen.getByText('Scenario Suites')).toBeInTheDocument()
  })

  it('shows loading skeletons while fetching', () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, async () => {
        await new Promise(() => { /* never resolves */ })
      }),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    expect(screen.queryByText('Coupon Race')).not.toBeInTheDocument()
  })

  it('renders suite list after fetch, with thread/step summary', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => expect(screen.getByText('Coupon Race')).toBeInTheDocument())
    expect(screen.getByText('5× · 1 step')).toBeInTheDocument()
  })

  it('shows empty state when no suites', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => expect(screen.getByText(/no scenario suites yet/i)).toBeInTheDocument())
  })

  it('error state shown when fetch fails', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() =>
      expect(screen.getByText(/failed to load scenario suites/i)).toBeInTheDocument(),
    )
  })

  it('keeps Edit/Delete controls in the accessibility tree without requiring hover (Finding 13)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => expect(screen.getByText('Coupon Race')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /edit scenario suite/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /delete scenario suite/i })).toBeInTheDocument()
  })

  it('renders a Duplicate control alongside Edit/Delete (Finding 17)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => expect(screen.getByText('Coupon Race')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /duplicate scenario suite Coupon Race/i })).toBeInTheDocument()
  })

  it('+ button opens the create modal', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))
    fireEvent.click(screen.getByRole('button', { name: /new scenario suite/i }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    expect(screen.getByText('New Scenario Suite')).toBeInTheDocument()
  })

  it('clicking a suite row opens the run dialog', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))
    fireEvent.click(screen.getByRole('button', { name: /open scenario suite Coupon Race/i }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /^run$/i })).toBeInTheDocument()
  })

  it('edit pencil opens the form modal in edit mode', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))
    fireEvent.click(screen.getByRole('button', { name: /edit scenario suite Coupon Race/i }))
    await waitFor(() => expect(screen.getByText('Edit Scenario Suite')).toBeInTheDocument())
  })

  it('delete button shows inline confirm, cancel restores the row', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))

    fireEvent.click(screen.getByRole('button', { name: /delete scenario suite Coupon Race/i }))
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(screen.getByText('Coupon Race')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
  })

  it('confirming delete fires the mutation and removes the suite from the list', async () => {
    let deleteCallCount = 0
    server.use(
      http.delete(`${API}/scenario-suites/:id`, () => {
        deleteCallCount++
        return new HttpResponse(null, { status: 204 })
      }),
    )

    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))

    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () =>
        HttpResponse.json({ data: mockScenarioSuites.filter((s) => s.id !== mockScenarioSuites[0].id) }),
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: /delete scenario suite Coupon Race/i }))
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }))

    await waitFor(() => expect(screen.queryByText('Coupon Race')).not.toBeInTheDocument())
    expect(deleteCallCount).toBe(1)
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

    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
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

    fireEvent.click(screen.getByRole('button', { name: /duplicate scenario suite Coupon Race/i }))

    await waitFor(() => expect(screen.getByText('Coupon Race (copy)')).toBeInTheDocument())
    expect(duplicateCallCount).toBe(1)
  })

  it('hides New button and per-row edit/delete/duplicate icons when canEdit is false, but rows stay openable', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit={false} />)
    await waitFor(() => screen.getByText('Coupon Race'))
    expect(screen.queryByRole('button', { name: /new scenario suite/i })).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /delete scenario suite/i })).toHaveLength(0)
    expect(screen.queryAllByRole('button', { name: /edit scenario suite/i })).toHaveLength(0)
    expect(screen.queryAllByRole('button', { name: /duplicate scenario suite/i })).toHaveLength(0)
    expect(screen.getByRole('button', { name: /open scenario suite Coupon Race/i })).toBeInTheDocument()
  })

  it('clicking a suite row sets it as the active scenario suite (Finding 14)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))
    fireEvent.click(screen.getByRole('button', { name: /open scenario suite Coupon Race/i }))
    expect(useUIStore.getState().activeScenarioSuiteId).toBe(mockScenarioSuites[0].id)
  })

  it('Ctrl+Shift+S scroll trigger scrolls the panel into view (Finding 14)', async () => {
    const scrollSpy = vi.spyOn(window.HTMLElement.prototype, 'scrollIntoView')
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))

    useUIStore.getState().triggerScenarioPanel()
    await waitFor(() => expect(scrollSpy).toHaveBeenCalled())
  })

  it('Ctrl+Shift+R run trigger opens and auto-runs the active suite (Finding 14)', async () => {
    server.use(http.post(STEP_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))

    useUIStore.getState().setActiveScenarioSuiteId(mockScenarioSuites[0].id)
    useUIStore.getState().triggerRunActiveScenarioSuite()

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
    await waitFor(() => expect(screen.getAllByText(/^201 ·/)).toHaveLength(5))
  })

  it('Ctrl+Shift+R run trigger is a no-op when no suite is active (Finding 14)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))

    useUIStore.getState().triggerRunActiveScenarioSuite()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Ctrl+Shift+R run trigger is a no-op when the active suite id belongs to another project (Finding 14)', async () => {
    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))

    useUIStore.getState().setActiveScenarioSuiteId('01H-suite-from-a-different-project')
    useUIStore.getState().triggerRunActiveScenarioSuite()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opening a suite manually after a shortcut-triggered run does not re-auto-run it (Finding 14)', async () => {
    let callCount = 0
    server.use(
      http.post(STEP_URL, () => {
        callCount++
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    renderWithProviders(<ScenarioSuitePanel projectId={projectId} canEdit />)
    await waitFor(() => screen.getByText('Coupon Race'))

    useUIStore.getState().setActiveScenarioSuiteId(mockScenarioSuites[0].id)
    useUIStore.getState().triggerRunActiveScenarioSuite()
    await waitFor(() => expect(callCount).toBe(5))

    fireEvent.click(screen.getByRole('button', { name: /close/i }))
    fireEvent.click(screen.getByRole('button', { name: /open scenario suite Coupon Race/i }))
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())

    // Re-opening manually must not fire another auto-run — call count stays at the one shortcut-triggered run.
    await new Promise((r) => setTimeout(r, 0))
    expect(callCount).toBe(5)
  })
})
