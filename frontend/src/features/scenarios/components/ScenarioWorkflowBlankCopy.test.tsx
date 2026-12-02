import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, fireEvent, waitFor, within } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { mockUser, mockProjects, mockEndpoints } from '@/test/handlers'
import type { EndpointChainRule } from '@/types/chain'
import { ScenarioSuiteEditView } from './ScenarioSuiteEditView'

const TAB_ID = 'test-scenario-tab'
const projectId = mockProjects[0].id

describe('ScenarioWorkflowBlankCopy', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  afterEach(() => {
    // The picker lists `mockEndpoints` itself — undo the rules the endpoint-change test gave it.
    delete mockEndpoints[0].chain_rules
  })

  it('placeholders are neutral', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)

    expect(screen.getByPlaceholderText('Log in, then fetch profile')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('What this Workflow checks')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Coupon Race')).not.toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Tests duplicate coupon redemption')).not.toBeInTheDocument()
  })

  it("Add step focuses the new step's endpoint search", async () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    await waitFor(() => {
      const searches = screen.getAllByRole('combobox', { name: /^Step \d+ search endpoints$/i })
      expect(searches).toHaveLength(2)
      expect(searches[1]).toBe(document.activeElement)
    })
  })

  it("a picked endpoint's saved extract rules fill the step", async () => {
    const chainRules: EndpointChainRule[] = [{ json_path: 'data.token', variable_key: 'token', scope: 'env' }]
    const endpoint = { ...mockEndpoints[0], chain_rules: chainRules }
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [endpoint] })

    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)

    await waitFor(() =>
      expect(screen.getAllByDisplayValue(`${endpoint.method} ${endpoint.path}`)).toHaveLength(2),
    )

    const sections = screen.getByRole('tablist', { name: 'Step 1 sections' })
    fireEvent.click(within(sections).getByRole('tab', { name: /^Extract/ }))

    const pathInputs = screen.getAllByLabelText('Extract jsonPath') as HTMLInputElement[]
    const keyInputs = screen.getAllByLabelText('Extract variable key') as HTMLInputElement[]
    expect(pathInputs).toHaveLength(1)
    expect(pathInputs[0].value).toBe('data.token')
    expect(keyInputs[0].value).toBe('token')
    expect(screen.getByTitle("Also saved to the active environment's variable")).toBeInTheDocument()
  })

  it("changing the endpoint clears the previous endpoint's prefilled rules", async () => {
    mockEndpoints[0].chain_rules = [{ json_path: 'data.token', variable_key: 'token', scope: 'env' }]
    const first = mockEndpoints[0]
    const second = mockEndpoints[1]
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [first] })

    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)

    await waitFor(() =>
      expect(screen.getAllByDisplayValue(`${first.method} ${first.path}`)).toHaveLength(2),
    )

    const sections = screen.getByRole('tablist', { name: 'Step 1 sections' })
    fireEvent.click(within(sections).getByRole('tab', { name: /^Extract/ }))
    expect((screen.getByLabelText('Extract jsonPath') as HTMLInputElement).value).toBe('data.token')

    const picker = screen.getAllByRole('combobox', { name: /^Step \d+ search endpoints$/i })[0]
    fireEvent.change(picker, { target: { value: second.method } })
    fireEvent.click(await screen.findByRole('option', { name: `${second.method} ${second.path}` }))

    await waitFor(() =>
      expect(within(sections).getByRole('tab', { name: 'Extract' })).toBeInTheDocument(),
    )
    expect(screen.queryAllByLabelText('Extract jsonPath')).toHaveLength(0)
  })
})
