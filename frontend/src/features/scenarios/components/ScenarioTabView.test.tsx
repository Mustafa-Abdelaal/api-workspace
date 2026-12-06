import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockScenarioSuites, mockCreatedScenarioSuiteId } from '@/test/handlers'
import { ScenarioTabView } from './ScenarioTabView'

const suite = mockScenarioSuites[0]

describe('ScenarioTabView', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('marks the active view as the selected, focusable tab and labels the panel with it', async () => {
    useUIStore.getState().setScenarioTabViewMode(suite.id, 'run')
    renderWithProviders(<ScenarioTabView tabId={suite.id} projectId={suite.project_id} />)

    const runTab = await screen.findByRole('tab', { name: /run/i })
    await waitFor(() => expect(runTab).toBeEnabled())

    expect(runTab).toHaveAttribute('aria-selected', 'true')
    expect(runTab).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: /edit/i })).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', runTab.id)
  })

  it('moves between Run and Edit with the arrow and Home keys, focusing the newly selected tab', async () => {
    useUIStore.getState().setScenarioTabViewMode(suite.id, 'run')
    renderWithProviders(<ScenarioTabView tabId={suite.id} projectId={suite.project_id} />)
    const runTab = await screen.findByRole('tab', { name: /run/i })
    await waitFor(() => expect(runTab).toBeEnabled())
    const tablist = screen.getByRole('tablist', { name: 'Workflow view mode' })

    fireEvent.keyDown(tablist, { key: 'ArrowRight' })

    expect(useUIStore.getState().activeScenarioTabViewMode[suite.id]).toBe('edit')
    expect(screen.getByRole('tab', { name: /edit/i })).toHaveFocus()

    fireEvent.keyDown(tablist, { key: 'Home' })

    expect(useUIStore.getState().activeScenarioTabViewMode[suite.id]).toBe('run')
    expect(screen.getByRole('tab', { name: /run/i })).toHaveFocus()
  })

  it('keeps the arrow keys inert for an unsaved workflow, whose Run tab stays disabled', async () => {
    renderWithProviders(<ScenarioTabView tabId="unsaved-workflow-tab" projectId={suite.project_id} />)
    const editTab = await screen.findByRole('tab', { name: /edit/i })

    fireEvent.keyDown(screen.getByRole('tablist', { name: 'Workflow view mode' }), { key: 'ArrowLeft' })

    expect(useUIStore.getState().activeScenarioTabViewMode['unsaved-workflow-tab']).toBeUndefined()
    expect(screen.getByRole('tab', { name: /run/i })).toBeDisabled()
    expect(editTab).toHaveAttribute('tabindex', '0')
  })

  it('lands on the Run view after a new workflow is created', async () => {
    renderWithProviders(<ScenarioTabView tabId="unsaved-workflow-tab" projectId={suite.project_id} />)
    fireEvent.change(await screen.findByLabelText('Workflow name'), { target: { value: 'Fresh workflow' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))

    await waitFor(() => expect(useUIStore.getState().activeScenarioTabViewMode[mockCreatedScenarioSuiteId]).toBe('run'))
  })

  it('closes a restored tab whose Workflow no longer exists', async () => {
    const missing = '01JRTEST000000SCEN0000099' // a saved ULID not in the project's suites
    useUIStore.getState().openTab({ type: 'scenario', id: missing, endpointId: '', projectId: suite.project_id })

    // Mirror WorkspacePage: the view is mounted only while its tab is open, so a tab the
    // effect closes leaves no blank create form behind.
    function TabHost() {
      const open = useUIStore((s) => s.openTabs.some((t) => t.id === missing))
      return open ? <ScenarioTabView tabId={missing} projectId={suite.project_id} /> : null
    }

    renderWithProviders(<TabHost />)

    await waitFor(() => expect(useUIStore.getState().openTabs.map((t) => t.id)).not.toContain(missing))
    expect(screen.queryByLabelText('Workflow name')).not.toBeInTheDocument()
  })
})
