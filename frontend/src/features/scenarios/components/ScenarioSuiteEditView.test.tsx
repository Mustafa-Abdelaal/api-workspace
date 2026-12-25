import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import {
  mockUser,
  mockScenarioSuites,
  mockProjects,
  mockEndpoints,
  mockExamples,
  mockDTO,
  mockDTOFields,
  mockVariableOverrides,
  setMockGlobalVariables,
  authAreasHandler,
  makeAuthArea,
  makeAuthLogin,
} from '@/test/handlers'
import { globalVariableQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { projectVariableQueryKey } from '@/features/variables/queries/useProjectVariables'
import { resetScenarioRunStore, useScenarioRunStore } from '@/stores/scenarioRunStore'
import type { ScenarioSuite } from '@/types/scenario'
import { ScenarioSuiteEditView } from './ScenarioSuiteEditView'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
// A fixed tab id is safe to reuse across tests — `resetUIStore()` in every `beforeEach`
// wipes `scenarioDrafts`/`pendingScenarioSeed`, so each test's first render always seeds fresh.
const TAB_ID = 'test-scenario-tab'

// Both Body and Assertions have their own Form/Raw toggle strip, each with its own
// "Raw" tab — scope by tablist name to avoid ambiguous-match errors.
function clickBodyRawTab() {
  fireEvent.click(within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Raw' }))
}
// An open step shows one section at a time behind small tabs (Request, Checks, Extract, Options).
function openSection(name: 'Request' | 'Checks' | 'Extract' | 'Options', step = 1) {
  fireEvent.click(within(screen.getByRole('tablist', { name: `Step ${step} sections` })).getByRole('tab', { name: new RegExp(`^${name}`) }))
}
// A saved step opens closed: one click on its chevron opens it.
function openStep(step = 1) {
  fireEvent.click(screen.getByRole('button', { name: `Expand step ${step}` }))
}
function clickAssertionsRawTab() {
  openSection('Checks')
  fireEvent.click(within(screen.getByRole('tablist', { name: 'Assertions input mode' })).getByRole('tab', { name: 'Raw' }))
}

describe('ScenarioSuiteEditView — create mode', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    // useUIStore is module-scoped — reset per test so one test's state doesn't leak into the next.
    resetUIStore()
  })

  it('renders "New Workflow" heading', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    expect(screen.getByText('New Workflow')).toBeInTheDocument()
  })

  it('Create button is disabled when name is empty', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: /create/i })).toBeDisabled()
  })

  it('shows "No steps yet" empty state before any step is added', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    expect(screen.getByText(/no steps yet/i)).toBeInTheDocument()
  })

  it('Add step button appends an editable step row', async () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    expect(screen.getByPlaceholderText('Label')).toBeInTheDocument()
    expect(screen.queryByText(/no steps yet/i)).not.toBeInTheDocument()
  })

  it('removing a step restores the empty state', async () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /remove step 1/i }))
    expect(screen.getByText(/no steps yet/i)).toBeInTheDocument()
  })

  it('reports the draft to the tab as unsaved only once something real was typed', async () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('saved'))

    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Registration Flood' } })
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('unsaved'))

    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: '' } })
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('saved'))
  })

  it('a starter-template tab nobody touched is saved, and an edit makes it unsaved', async () => {
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialTemplate: 'race-single-endpoint' })
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    await waitFor(() => expect(useUIStore.getState().scenarioDrafts[TAB_ID]?.template).toBe('race-single-endpoint'))
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('saved'))
    expect((screen.getByLabelText('Workflow name') as HTMLInputElement).value).not.toBe('')

    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'My own name' } })
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('unsaved'))
  })

  it('marks the tab saved after a successful create, before the view is replaced', async () => {
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Registration Flood' } })
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('unsaved'))

    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('saved')
  })

  it('submitting creates a suite without steps and calls onSaved', async () => {
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Registration Flood' } })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('submitting with a step sends the step payload and calls onSaved', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'With Step' } }, { status: 201 })
      }),
    )
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'With Step' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Register' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/register' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(capturedBody).toMatchObject({
      name: 'With Step',
      steps: [{ label: 'Register', method: 'GET', url: 'https://api.example.com/register' }],
    })
  })

  it('adding a header row includes it in the submitted step payload', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'With Header' } }, { status: 201 })
      }),
    )
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'With Header' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Step' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/x' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add header/i }))
    fireEvent.change(screen.getByLabelText(/^Step \d+ header name$/i), { target: { value: 'X-Custom' } })
    fireEvent.change(screen.getByLabelText(/^Step \d+ header value$/i), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].headers).toEqual({ 'X-Custom': 'abc' })
  })

  it('removing a header row excludes it from the submitted step payload', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'No Header' } }, { status: 201 })
      }),
    )
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'No Header' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Step' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/x' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add header/i }))
    fireEvent.change(screen.getByLabelText(/^Step \d+ header name$/i), { target: { value: 'X-Custom' } })
    fireEvent.click(screen.getByRole('button', { name: /remove header/i }))
    expect(screen.queryByLabelText(/^Step \d+ header name$/i)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].headers).toEqual({})
  })

  it('a header row with a blank key is dropped from the submitted step payload', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'Blank Key' } }, { status: 201 })
      }),
    )
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Blank Key' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Step' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/x' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add header/i }))
    fireEvent.change(screen.getByLabelText(/^Step \d+ header value$/i), { target: { value: 'orphaned' } })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].headers).toEqual({})
  })

  it('invalid JSON in a step body blocks submission with an inline error', async () => {
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Bad JSON' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Step' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/x' },
    })
    clickBodyRawTab()
    fireEvent.change(screen.getByPlaceholderText('{ "code": "SAVE10" }'), {
      target: { value: '{not valid json' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/body must be valid json/i))
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('submitting with valid assertions JSON includes it in the step payload', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'With Assertions' } }, { status: 201 })
      }),
    )
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'With Assertions' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Redeem' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/coupons/redeem' },
    })
    clickAssertionsRawTab()
    fireEvent.change(screen.getByPlaceholderText(/perThread/), {
      target: { value: '{ "perThread": [{ "type": "status", "operator": "eq", "expected": 201 }] }' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(capturedBody).toMatchObject({
      steps: [
        {
          label: 'Redeem',
          assertions: { perThread: [{ type: 'status', operator: 'eq', expected: 201 }] },
        },
      ],
    })
  })

  it('an assertions JSON payload with an unrecognized type blocks submission with an inline error', async () => {
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Bad Assertions' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Step' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/x' },
    })
    clickAssertionsRawTab()
    fireEvent.change(screen.getByPlaceholderText(/perThread/), {
      target: { value: '{ "perThread": [{ "type": "not-a-real-type" }] }' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/assertions must be valid json/i))
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('submitting with an extract rule includes it in the step payload', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'With Extract' } }, { status: 201 })
      }),
    )
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'With Extract' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Redeem' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/coupons/redeem' },
    })
    openSection('Extract')
    fireEvent.click(screen.getByRole('button', { name: /add rule to extract/i }))
    fireEvent.change(screen.getByLabelText('Extract jsonPath'), { target: { value: 'data.token' } })
    fireEvent.change(screen.getByLabelText('Extract variable key'), { target: { value: 'couponToken' } })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(capturedBody).toMatchObject({
      steps: [
        {
          label: 'Redeem',
          // A typed-in name is workflow-local (WF-06).
          extract: [{ jsonPath: 'data.token', variableKey: 'couponToken', scope: 'workflow' }],
        },
      ],
    })
  })

  it('an extract rule with a blank variable key is dropped from the submitted payload', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'Blank Extract' } }, { status: 201 })
      }),
    )
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Blank Extract' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Step' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/x' },
    })
    openSection('Extract')
    fireEvent.click(screen.getByRole('button', { name: /add rule to extract/i }))
    fireEvent.change(screen.getByLabelText('Extract jsonPath'), { target: { value: 'data.token' } })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(capturedBody).toMatchObject({ steps: [{ extract: null }] })
  })

  it('picking an existing project variable as the extract name saves the rule to project scope', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'With Scoped Extract' } }, { status: 201 })
      }),
      http.get(`${API}/projects/:projectId/variables`, () =>
        HttpResponse.json({ data: [{ id: 'pv-1', project_id: projectId, key: 'authToken', value: 'old', created_at: '', updated_at: '' }] }),
      ),
    )
    const user = userEvent.setup()
    const onSaved = vi.fn()
    const { queryClient } = renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    await waitFor(() => expect(queryClient.getQueryData(projectVariableQueryKey(projectId))).toHaveLength(1))
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'With Scoped Extract' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Login' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/login' },
    })
    openSection('Extract')
    fireEvent.click(screen.getByRole('button', { name: /add rule to extract/i }))
    fireEvent.change(screen.getByLabelText('Extract jsonPath'), { target: { value: 'data.token' } })
    await user.click(screen.getByLabelText('Extract variable key'))
    const list = await screen.findByRole('listbox', { name: 'Variables to extract into' })
    await user.click(within(within(list).getByRole('group', { name: 'Project' })).getByRole('option', { name: /authToken/ }))
    // The scope it now writes to is shown beside the name.
    expect(screen.getByTitle("Also saved to the project's variable")).toHaveTextContent('project')
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(capturedBody).toMatchObject({
      steps: [{ extract: [{ jsonPath: 'data.token', variableKey: 'authToken', scope: 'project' }] }],
    })
  })

  it('blurring an invalid Assertions field shows an inline error without submitting', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    clickAssertionsRawTab()
    const assertionsField = screen.getByPlaceholderText(/perThread/)
    fireEvent.change(assertionsField, { target: { value: '{ not valid json' } })

    expect(screen.queryByText(/invalid json — expected/i)).not.toBeInTheDocument()
    fireEvent.blur(assertionsField)
    expect(screen.getByText(/invalid json — expected \{ perThread/i)).toBeInTheDocument()
  })

  it('blurring a valid Assertions field shows no inline error', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    clickAssertionsRawTab()
    const assertionsField = screen.getByPlaceholderText(/perThread/)
    fireEvent.change(assertionsField, {
      target: { value: '{ "perThread": [{ "type": "status", "operator": "eq", "expected": 201 }] }' },
    })
    fireEvent.blur(assertionsField)

    expect(screen.queryByText(/invalid json — expected \{ perThread/i)).not.toBeInTheDocument()
  })

  it('correcting an invalid Assertions field after it was touched clears the inline error', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    clickAssertionsRawTab()
    const assertionsField = screen.getByPlaceholderText(/perThread/)
    fireEvent.change(assertionsField, { target: { value: '{ not valid json' } })
    fireEvent.blur(assertionsField)
    expect(screen.getByText(/invalid json — expected \{ perThread/i)).toBeInTheDocument()

    fireEvent.change(assertionsField, {
      target: { value: '{ "perThread": [{ "type": "status", "operator": "eq", "expected": 201 }] }' },
    })
    expect(screen.queryByText(/invalid json — expected \{ perThread/i)).not.toBeInTheDocument()
  })

  it('submitting with per-step thread count/delay overrides includes them in the step payload', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'Setup Then Race' } }, { status: 201 })
      }),
    )
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Setup Then Race' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Redeem Coupon' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/coupons/redeem' },
    })
    openSection('Options')
    fireEvent.change(screen.getByLabelText('Step threads'), { target: { value: '50' } })
    fireEvent.change(screen.getByLabelText('Step pause before (ms)'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(capturedBody).toMatchObject({
      steps: [{ label: 'Redeem Coupon', thread_count: 50, delay_ms: 100 }],
    })
  })

  it('leaves per-step thread count/delay as null when the override fields are left blank', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'No Override' } }, { status: 201 })
      }),
    )
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'No Override' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Step' } })
    fireEvent.change(screen.getByPlaceholderText('/path or full URL'), {
      target: { value: 'https://api.example.com/x' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(capturedBody).toMatchObject({
      steps: [{ label: 'Step', thread_count: null, delay_ms: null }],
    })
  })

  it('shows validation error message from API', async () => {
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, () =>
        HttpResponse.json(
          { message: 'Name taken.', errors: { name: ['Name taken.'] } },
          { status: 422 },
        ),
      ),
    )
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Dup' } })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))
    await waitFor(() => expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Name taken.'))
  })

  it('shows "Saving…" while the create request is in flight', async () => {
    const user = userEvent.setup()
    let resolve!: () => void
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, () =>
        new Promise<Response>((res) => {
          resolve = () =>
            res(HttpResponse.json({ data: mockScenarioSuites[0] }, { status: 201 }) as unknown as Response)
        }),
      ),
    )
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'InFlight' } })
    await user.click(screen.getByRole('button', { name: /^create$/i }))

    expect(screen.getByText('Saving…')).toBeInTheDocument()
    resolve()
    await waitFor(() => expect(screen.queryByText('Saving…')).not.toBeInTheDocument())
  })
})

function addCustomStep(label: string, url: string) {
  fireEvent.click(screen.getByRole('button', { name: /add step/i }))
  fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
  fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: label } })
  fireEvent.change(screen.getByPlaceholderText('/path or full URL'), { target: { value: url } })
}

describe('ScenarioSuiteEditView — new steps start in Form (Rule 14)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('seeds a new step in Form mode by default (no prior preference)', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step 1', 'https://api.example.com/one')
    expect(within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Fields' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    openSection('Checks')
    expect(
      within(screen.getByRole('tablist', { name: 'Assertions input mode' })).getByRole('tab', { name: 'Form' }),
    ).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps a Raw Body and Assertions pick on its own step: the next new step starts in Form', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step 1', 'https://api.example.com/one')
    clickBodyRawTab()
    clickAssertionsRawTab()
    // Step 2 is left unlabeled/URL-less — only its Body/Assertions tab state is under test,
    // and setting its Label would collide with Step 1's still-visible "Label" placeholder.
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    // Each step shows one section at a time: Request holds Body, Checks holds Assertions.
    openSection('Request', 1)
    const step1Body = within(screen.getAllByRole('tablist', { name: 'Body input mode' })[0])
    expect(step1Body.getByRole('tab', { name: 'Raw' })).toHaveAttribute('aria-selected', 'true')
    const step2Body = within(screen.getAllByRole('tablist', { name: 'Body input mode' })[1])
    expect(step2Body.getByRole('tab', { name: 'Fields' })).toHaveAttribute('aria-selected', 'true')
    openSection('Checks', 1)
    openSection('Checks', 2)
    const step1Assertions = within(screen.getAllByRole('tablist', { name: 'Assertions input mode' })[0])
    expect(step1Assertions.getByRole('tab', { name: 'Raw' })).toHaveAttribute('aria-selected', 'true')
    const step2Assertions = within(screen.getAllByRole('tablist', { name: 'Assertions input mode' })[1])
    expect(step2Assertions.getByRole('tab', { name: 'Form' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('ScenarioSuiteEditView — step dry run', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    // useUIStore is module-scoped — reset per test so one test's state doesn't leak into the next.
    resetUIStore()
    resetScenarioRunStore()
  })

  it('clicking Send dry-runs just that step and shows the response inline', async () => {
    server.use(
      http.get('https://api.example.com/coupons/redeem', () => HttpResponse.json({ id: 'abc' }, { status: 201 })),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Redeem', 'https://api.example.com/coupons/redeem')
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(screen.getByText('201')).toBeInTheDocument())
    expect(screen.getByText(/^\d+ms$/)).toBeInTheDocument()
    // A JSON body reads as a count, not as a line of JSON; expanding it shows the readable tree.
    expect(screen.queryByText('{"id":"abc"}')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Expand response body' }))
    expect(screen.getByText('abc')).toBeInTheDocument()
  })

  // WF-02 — the tree's arrows sit inside the Edit view's <form>: one that submits saves the
  // workflow and swaps to the Run view, so a dry-run 422 could never be inspected.
  it('opening a branch of the dry-run response tree only expands it — nothing is saved', async () => {
    server.use(
      http.get('https://api.example.com/users', () =>
        HttpResponse.json({ message: 'Invalid', errors: { name: ['Name is required.', 'Name is too short.'] } }, { status: 422 }),
      ),
    )
    const onSaved = vi.fn()
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />)
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Signup' } })
    addCustomStep('Create user', 'https://api.example.com/users')
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(screen.getByText('422')).toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Expand response body' }))
    // A submit fires synchronously on the click, so this check needs no wait for a save request.
    const onSubmit = vi.fn()
    ;(screen.getByLabelText('Workflow name').closest('form') as HTMLFormElement).addEventListener('submit', onSubmit)
    await userEvent.click(screen.getByRole('button', { name: 'Expand errors.name (2 items)' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Name is too short.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Collapse errors.name' })).toHaveAttribute('aria-expanded', 'true')
    expect(onSaved).not.toHaveBeenCalled()
  })

  // P0 regression — a custom-mode step's scheme-less url must be combined with the
  // project's base URL before dispatch, the same way the single-request builder
  // (useExecuteRequest.ts) does. Without this, dry-running a step typed as a bare path
  // (or a host with no protocol) silently resolves against the app's own dev server
  // instead of the intended host.
  it('combines a scheme-less step url with the project base URL on dry run', async () => {
    let called = false
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], base_url: 'https://api.example.com/v1' }] }),
      ),
      http.get('https://api.example.com/v1/pos/cart', () => {
        called = true
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )
    const { queryClient } = renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Cart', '/pos/cart')
    // effectiveBase (memoized from the project query) must have resolved before Send is
    // clicked — otherwise the click races an unresolved project.base_url and no combining happens.
    await waitFor(() => expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined())
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(screen.getByText('200')).toBeInTheDocument())
    expect(called).toBe(true)
  })

  it("tells the proxy which header a step's API key goes in on dry run", async () => {
    // Tests default `window.electronAPI` to a stub, which sends direct; `test/setup.ts` puts it back.
    delete (window as { electronAPI?: unknown }).electronAPI
    let sent: { credential_headers?: string[] } = {}
    server.use(
      http.post(`${API}/proxy/dispatch`, async ({ request }) => {
        sent = (await request.json()) as typeof sent
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 1 })
      }),
    )
    const suite: ScenarioSuite = {
      ...mockScenarioSuites[0],
      steps: [{
        ...mockScenarioSuites[0].steps[0], endpoint_id: null, method: 'GET', url: 'https://api.example.com/x',
        auth_type: 'api_key', auth_config: { type: 'api_key', keyHeader: 'X-Access-Code' },
      }],
    }
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={suite} onSaved={vi.fn()} />)
    openStep(1)
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(sent.credential_headers).toEqual(['X-Access-Code']))
  })

  it("tells the proxy to wait as long as the step's endpoint says on dry run", async () => {
    delete (window as { electronAPI?: unknown }).electronAPI
    let sent: { timeout_seconds?: number } | undefined
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [{ ...mockEndpoints[0], wait_seconds: 90 }] })),
      http.post(`${API}/proxy/dispatch`, async ({ request }) => {
        sent = (await request.json()) as typeof sent
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 1 })
      }),
    )
    const suite: ScenarioSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], endpoint_id: mockEndpoints[0].id, method: 'GET', url: 'https://api.example.com/x' }],
    }
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={suite} onSaved={vi.fn()} />)
    openStep(1)
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(sent).toBeDefined())
    expect(sent!.timeout_seconds).toBe(90)
  })

  it('a GET step with a body can’t be sent directly to a private address on dry run, and says why', async () => {
    const sent = vi.fn()
    server.use(
      http.get('http://localhost:4000/x', async ({ request }) => {
        sent(await request.text())
        return HttpResponse.json({}, { status: 200 })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step', 'http://localhost:4000/x')
    clickBodyRawTab()
    fireEvent.change(screen.getByPlaceholderText('{ "code": "SAVE10" }'), {
      target: { value: '{"leftover": true}' },
    })
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    // A private address is sent directly, where fetch refuses a GET body.
    expect(await screen.findByText(/GET with a body can’t be sent directly/)).toBeInTheDocument()
    expect(sent).not.toHaveBeenCalled()
  })


  it('merges the project\'s default headers (e.g. Content-Type/Accept seeded on project creation) into the dry run', async () => {
    let capturedHeaders: Headers | null = null
    server.use(
      http.get(`${API}/projects/${projectId}/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: projectId, key: 'Accept', value: 'application/json', order: 0 },
          { id: 'dh2', project_id: projectId, key: 'X-From-Project', value: 'yes', order: 1 },
        ] }),
      ),
      http.get('https://api.example.com/x', ({ request }) => {
        capturedHeaders = request.headers
        return HttpResponse.json({})
      }),
    )
    const { queryClient } = renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step', 'https://api.example.com/x')
    // Wait for the project's default headers to load before dry-running the step —
    // otherwise the click can race the query and fire with an empty list.
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', projectId, 'default-headers'])).toBeDefined(),
    )
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(capturedHeaders).not.toBeNull())
    expect(capturedHeaders!.get('accept')).toBe('application/json')
    expect(capturedHeaders!.get('x-from-project')).toBe('yes')
  })

  it('a step\'s own explicit header overrides a project default header of the same key', async () => {
    let capturedHeaders: Headers | null = null
    server.use(
      http.get(`${API}/projects/${projectId}/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: projectId, key: 'Accept', value: 'application/json', order: 0 },
        ] }),
      ),
      http.get('https://api.example.com/x', ({ request }) => {
        capturedHeaders = request.headers
        return HttpResponse.json({})
      }),
    )
    const { queryClient } = renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step', 'https://api.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: /add header/i }))
    fireEvent.change(screen.getByLabelText(/^Step \d+ header name$/i), { target: { value: 'Accept' } })
    fireEvent.change(screen.getByLabelText(/^Step \d+ header value$/i), { target: { value: 'text/plain' } })
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', projectId, 'default-headers'])).toBeDefined(),
    )
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(capturedHeaders).not.toBeNull())
    expect(capturedHeaders!.get('accept')).toBe('text/plain')
  })

  // F-H4 — the dry-run builder was the one header-assembly path that never deduped
  // project default headers, the one surface that would re-expose a legacy duplicate row.
  it('dedupes duplicate (case-insensitive) project default header rows before merging into the dry run', async () => {
    let capturedHeaders: Headers | null = null
    server.use(
      http.get(`${API}/projects/${projectId}/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: projectId, key: 'Accept', value: 'application/json', order: 0 },
          { id: 'dh2', project_id: projectId, key: 'accept', value: 'text/plain', order: 1 },
        ] }),
      ),
      http.get('https://api.example.com/x', ({ request }) => {
        capturedHeaders = request.headers
        return HttpResponse.json({})
      }),
    )
    const { queryClient } = renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step', 'https://api.example.com/x')
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', projectId, 'default-headers'])).toBeDefined(),
    )
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(capturedHeaders).not.toBeNull())
    // Without dedupe, `fetch`'s Headers constructor comma-joins same-name entries into
    // "application/json, text/plain" — the exact garbled-wire failure mode from audit F-H1.
    expect(capturedHeaders!.get('accept')).toBe('application/json')
  })

  // F-H1 — a step's own header must override a project default of the same name even
  // when the two differ only by case, not survive alongside it as a second wire header
  // that `fetch`'s Headers constructor then comma-joins into one garbled value.
  it("overrides a project default header with the step's own header when they differ only by case", async () => {
    let capturedHeaders: Headers | null = null
    server.use(
      http.get(`${API}/projects/${projectId}/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: projectId, key: 'ACCEPT', value: 'application/json', order: 0 },
        ] }),
      ),
      http.get('https://api.example.com/x', ({ request }) => {
        capturedHeaders = request.headers
        return HttpResponse.json({})
      }),
    )
    const { queryClient } = renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step', 'https://api.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: /add header/i }))
    fireEvent.change(screen.getByLabelText(/^Step \d+ header name$/i), { target: { value: 'accept' } })
    fireEvent.change(screen.getByLabelText(/^Step \d+ header value$/i), { target: { value: 'text/plain' } })
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', projectId, 'default-headers'])).toBeDefined(),
    )
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(capturedHeaders).not.toBeNull())
    expect(capturedHeaders!.get('accept')).toBe('text/plain')
  })

  // F-A3 — a query-param API key is injected into the URL, not a header.
  it('appends a query-param API key auth to the dry run URL instead of a header', async () => {
    let capturedUrl = ''
    server.use(
      http.get('https://api.example.com/x', ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({}, { status: 200 })
      }),
    )
    setMockGlobalVariables([{ key: 'api_key', value: 'secret-key' }])
    const { queryClient } = renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    await waitFor(() => expect(queryClient.getQueryData(globalVariableQueryKey)).toHaveLength(1))
    addCustomStep('Step', 'https://api.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: /more auth types/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'API Key' }))
    fireEvent.click(screen.getByRole('button', { name: 'Query Param' }))
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(screen.getByText('200')).toBeInTheDocument())
    expect(capturedUrl).toBe('https://api.example.com/x?api_key=secret-key')
  })

  it('invalid JSON in the step body blocks the dry run with an inline error and never dispatches', async () => {
    let dispatched = false
    server.use(
      http.get('https://api.example.com/x', () => {
        dispatched = true
        return HttpResponse.json({})
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step', 'https://api.example.com/x')
    clickBodyRawTab()
    fireEvent.change(screen.getByPlaceholderText('{ "code": "SAVE10" }'), {
      target: { value: '{not valid json' },
    })
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    // dnd-kit's own hidden a11y live region also has role="status" (always empty in these tests) —
    // filter to the dry-run result's status element specifically.
    await waitFor(() => {
      const result = screen.getAllByRole('status').find((el) => el.textContent)
      expect(result).toHaveTextContent(/body must be valid json/i)
    })
    expect(dispatched).toBe(false)
  })

  it('a rejected/failed fetch renders an inline network-error message instead of a status code', async () => {
    server.use(http.get('https://api.example.com/x', () => HttpResponse.error()))
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step', 'https://api.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    // dnd-kit's own hidden a11y live region also has role="status" (always empty in these tests) —
    // filter to the dry-run result's status element specifically.
    await waitFor(() => {
      const result = screen.getAllByRole('status').find((el) => el.textContent)
      expect(result?.textContent).not.toBe('')
    })
    expect(screen.queryByText('201')).not.toBeInTheDocument()
  })

  it('a saved env-scoped extract rule still persists its dry run value to the environment (Finding 10, legacy rules)', async () => {
    let capturedPayload: { key: string; value: string } | null = null
    server.use(
      http.post('https://api.example.com/coupons/redeem', () =>
        HttpResponse.json({ data: { token: 'abc123' } }, { status: 200 }),
      ),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        capturedPayload = (await request.json()) as { key: string; value: string }
        return HttpResponse.json(
          { data: { id: 'new-ev', environment_id: 'env-1', key: capturedPayload.key, value: capturedPayload.value, created_at: '', updated_at: '' } },
          { status: 201 },
        )
      }),
      // Must belong to this suite's own `projectId` — `useGoverningEnvironment` only
      // treats `activeEnvironmentId` as governing when it's a member of the project's
      // own environment list (F-V3, mirrors useRunScenarioSuite.test.ts's Phase 6.2 P0-6 fixture).
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: projectId, name: 'Env 1', is_active: true, created_at: '', updated_at: '' }] }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const suite: ScenarioSuite = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], extract: [{ jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' }] }],
    }

    const { queryClient } = renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={suite} onSaved={vi.fn()} />,
    )
    // Let the project-scoped environment membership check resolve before firing the dry
    // run — mirrors a real mount, which has time to settle this query before a
    // user can physically click Send.
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(projectId))).toBeDefined())
    openStep()
    openSection('Extract')
    expect(screen.getByTitle("Also saved to the active environment's variable")).toHaveTextContent('env')
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(capturedPayload).not.toBeNull())
    expect(capturedPayload!.key).toBe('authToken')
    expect(capturedPayload!.value).toBe('abc123')
  })

  it("a member who can't edit the project dry-runs env and project extractions into their own overrides, with no shared write (WF-ANY-01)", async () => {
    const sharedWrites: string[] = []
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], my_role: 'qa', my_can_edit: false }] }),
      ),
      http.post('https://api.example.com/coupons/redeem', () =>
        HttpResponse.json({ data: { token: 'qa-token', tenant: 'qa-tenant' } }, { status: 200 }),
      ),
      http.post(`${API}/environments/env-1/variables`, () => {
        sharedWrites.push('env')
        return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
      }),
      http.post(`${API}/projects/${projectId}/variables`, () => {
        sharedWrites.push('project')
        return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
      }),
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: projectId, name: 'Env 1', is_active: true, created_at: '', updated_at: '' }] }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })
    const suite: ScenarioSuite = {
      ...mockScenarioSuites[0],
      steps: [{
        ...mockScenarioSuites[0].steps[0],
        extract: [
          { jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' },
          { jsonPath: 'data.tenant', variableKey: 'tenant', scope: 'project' },
        ],
      }],
    }

    const { queryClient } = renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={suite} onSaved={vi.fn()} />,
    )
    await waitFor(() => {
      expect(queryClient.getQueryData(environmentListQueryKey(projectId))).toBeDefined()
      expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined()
    })
    // The rules say where the values go before anything is sent.
    openStep()
    openSection('Extract')
    expect(screen.getAllByTitle("Saved as your personal value (you can't edit shared variables)")).toHaveLength(2)
    expect(screen.getByText(/saved as your personal value \(you can't edit shared variables\)\.$/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(mockVariableOverrides).toHaveLength(2))
    expect(mockVariableOverrides.find((o) => o.key === 'authToken')).toMatchObject({ environment_id: 'env-1', value: 'qa-token' })
    expect(mockVariableOverrides.find((o) => o.key === 'tenant')).toMatchObject({ environment_id: null, value: 'qa-tenant' })
    expect(sharedWrites).toEqual([])
  })

  it('a typed extract name stays in the workflow: step 1\'s Send feeds step 2\'s, and no variable is written (WF-06)', async () => {
    let capturedAuthHeader: string | null = null
    let storeWrites = 0
    server.use(
      http.get('https://api.example.com/login', () => HttpResponse.json({ data: { token: 'wf-token' } }, { status: 200 })),
      http.get('https://api.example.com/me', ({ request }) => {
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.post(`${API}/environments/:id/variables`, () => {
        storeWrites += 1
        return HttpResponse.json({}, { status: 201 })
      }),
      http.post(`${API}/projects/:projectId/variables`, () => {
        storeWrites += 1
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Login', 'https://api.example.com/login')
    openSection('Extract')
    fireEvent.click(screen.getByRole('button', { name: /add rule to extract/i }))
    fireEvent.change(screen.getByLabelText('Extract jsonPath'), { target: { value: 'data.token' } })
    fireEvent.change(screen.getByLabelText('Extract variable key'), { target: { value: 'authToken' } })
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))
    await waitFor(() => expect(useScenarioRunStore.getState().workflowVariables[TAB_ID]).toEqual({ authToken: 'wf-token' }))

    fireEvent.click(screen.getAllByRole('button', { name: /add step/i })[0])
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getAllByPlaceholderText('Label')[1], { target: { value: 'Me' } })
    fireEvent.change(screen.getAllByPlaceholderText('/path or full URL')[1], {
      target: { value: 'https://api.example.com/me' },
    })
    // Step 1 is on its Extract tab, so only step 2's Auth is on screen.
    fireEvent.click(screen.getByRole('button', { name: 'Bearer Token' }))
    fireEvent.change(screen.getByLabelText('Bearer token'), { target: { value: '{{authToken}}' } })
    fireEvent.click(screen.getByRole('button', { name: /send step 2/i }))

    await waitFor(() => expect(capturedAuthHeader).toBe('Bearer wf-token'))
    expect(storeWrites).toBe(0)
    expect(useUIStore.getState().sessionOverrides).toEqual({})
  })

  it('a later step\'s chip is amber until the step that extracts it has been sent, then green (UX-workflow-dryrun-chain)', async () => {
    server.use(
      http.get('https://api.example.com/login', () => HttpResponse.json({ data: { token: 'wf-token' } }, { status: 200 })),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Login', 'https://api.example.com/login')
    openSection('Extract')
    fireEvent.click(screen.getByRole('button', { name: /add rule to extract/i }))
    fireEvent.change(screen.getByLabelText('Extract jsonPath'), { target: { value: 'data.token' } })
    fireEvent.change(screen.getByLabelText('Extract variable key'), { target: { value: 'authToken' } })

    fireEvent.click(screen.getAllByRole('button', { name: /add step/i })[0])
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getAllByPlaceholderText('Label')[1], { target: { value: 'Me' } })
    fireEvent.change(screen.getAllByPlaceholderText('/path or full URL')[1], {
      target: { value: 'https://api.example.com/me/{{authToken}}' },
    })
    // Nothing has sent step 1 yet: the chip says which step sets it.
    expect(screen.getByText('{{authToken}}')).toHaveClass('text-amber-800')

    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))
    await waitFor(() => expect(screen.getByText('{{authToken}}')).toHaveClass('text-green-800'))
  })

  it('a Send that lands after logout writes nothing it extracted (WF-06)', async () => {
    let release!: () => void
    server.use(
      http.get(
        'https://api.example.com/login',
        () =>
          new Promise<Response>((resolve) => {
            release = () => resolve(HttpResponse.json({ data: { token: 'user-a-token' } }, { status: 200 }))
          }),
      ),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Login', 'https://api.example.com/login')
    openSection('Extract')
    fireEvent.click(screen.getByRole('button', { name: /add rule to extract/i }))
    fireEvent.change(screen.getByLabelText('Extract jsonPath'), { target: { value: 'data.token' } })
    fireEvent.change(screen.getByLabelText('Extract variable key'), { target: { value: 'authToken' } })
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))
    await waitFor(() => expect(release).toBeDefined())

    resetScenarioRunStore() // what logout does (clearSessionOnLogout)
    release()

    await waitFor(() => expect(screen.getByText('200')).toBeInTheDocument())
    expect(useScenarioRunStore.getState().workflowVariables).toEqual({})
  })

  it('a Send reads no workflow value that only a later step extracts (WF-06)', async () => {
    let capturedAuthHeader: string | null = null
    server.use(
      http.get('https://api.example.com/me', ({ request }) => {
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )
    // As if a Run had extracted it: step 2 below extracts `orderId`, step 1 reads it.
    useScenarioRunStore.getState().mergeWorkflowVariables(TAB_ID, { orderId: 'o-1' })
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Me', 'https://api.example.com/me')
    fireEvent.click(screen.getByRole('button', { name: 'Bearer Token' }))
    fireEvent.change(screen.getByLabelText('Bearer token'), { target: { value: '{{orderId}}' } })
    fireEvent.click(screen.getAllByRole('button', { name: /add step/i })[0])
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getAllByPlaceholderText('Label')[1], { target: { value: 'Order' } })
    fireEvent.change(screen.getAllByPlaceholderText('/path or full URL')[1], {
      target: { value: 'https://api.example.com/orders' },
    })
    openSection('Extract', 2)
    fireEvent.click(screen.getByRole('button', { name: /add rule to extract/i }))
    fireEvent.change(screen.getByLabelText('Extract jsonPath'), { target: { value: 'data.id' } })
    fireEvent.change(screen.getByLabelText('Extract variable key'), { target: { value: 'orderId' } })
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(capturedAuthHeader).not.toBeNull())
    expect(capturedAuthHeader).not.toBe('Bearer o-1')
  })

  it('a stale workflow value doesn\'t beat the project variable a rule now writes to (WF-06)', async () => {
    let capturedAuthHeader: string | null = null
    server.use(
      http.get('https://api.example.com/login', () => HttpResponse.json({ data: { token: 'wf-token' } }, { status: 200 })),
      http.get('https://api.example.com/me', ({ request }) => {
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(`${API}/projects/:projectId/variables`, () =>
        HttpResponse.json({ data: [{ id: 'pv-1', project_id: projectId, key: 'authToken', value: 'proj-val', created_at: '', updated_at: '' }] }),
      ),
    )
    const user = userEvent.setup()
    const { queryClient } = renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    await waitFor(() => expect(queryClient.getQueryData(projectVariableQueryKey(projectId))).toHaveLength(1))
    // A Send leaves `authToken` in the workflow's pool while the rule is still workflow-local…
    useScenarioRunStore.getState().mergeWorkflowVariables(TAB_ID, { authToken: 'wf-token' })
    addCustomStep('Login', 'https://api.example.com/login')
    openSection('Extract')
    fireEvent.click(screen.getByRole('button', { name: /add rule to extract/i }))
    fireEvent.change(screen.getByLabelText('Extract jsonPath'), { target: { value: 'data.token' } })
    // …then the user points the rule at the project's own `authToken` instead.
    await user.click(screen.getByLabelText('Extract variable key'))
    const list = await screen.findByRole('listbox', { name: 'Variables to extract into' })
    await user.click(within(within(list).getByRole('group', { name: 'Project' })).getByRole('option', { name: /authToken/ }))

    fireEvent.click(screen.getAllByRole('button', { name: /add step/i })[0])
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    fireEvent.change(screen.getAllByPlaceholderText('Label')[1], { target: { value: 'Me' } })
    fireEvent.change(screen.getAllByPlaceholderText('/path or full URL')[1], {
      target: { value: 'https://api.example.com/me' },
    })
    // Step 1 is on its Extract tab, so only step 2's Auth is on screen.
    fireEvent.click(screen.getByRole('button', { name: 'Bearer Token' }))
    fireEvent.change(screen.getByLabelText('Bearer token'), { target: { value: '{{authToken}}' } })
    fireEvent.click(screen.getByRole('button', { name: /send step 2/i }))

    await waitFor(() => expect(capturedAuthHeader).toBe('Bearer proj-val'))
  })

  it('injects the step auth config into the dry run request (Finding 11)', async () => {
    let capturedAuthHeader: string | null = null
    server.use(
      http.get('https://api.example.com/x', ({ request }) => {
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({}, { status: 200 })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step', 'https://api.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: 'Bearer Token' }))
    fireEvent.change(screen.getByLabelText('Bearer token'), { target: { value: 'literal-token' } })
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(screen.getByText('200')).toBeInTheDocument())
    expect(capturedAuthHeader).toBe('Bearer literal-token')
  })

  it('the Send button is disabled while its own dry run is in flight', async () => {
    const user = userEvent.setup()
    let resolve!: () => void
    server.use(
      http.get(
        'https://api.example.com/x',
        () =>
          new Promise<Response>((res) => {
            resolve = () => res(HttpResponse.json({}, { status: 200 }))
          }),
      ),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Step', 'https://api.example.com/x')
    const sendButton = screen.getByRole('button', { name: /send step 1/i })
    await user.click(sendButton)

    expect(sendButton).toBeDisabled()
    resolve()
    await waitFor(() => expect(sendButton).not.toBeDisabled())
  })
})

describe('ScenarioSuiteEditView — endpoint picker', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    // useUIStore is module-scoped — reset per test so one test's state doesn't leak into the next.
    resetUIStore()
  })

  it('a new step defaults to endpoint-picker mode with a search input, not the freeform URL field', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    expect(screen.getByLabelText(/^Step \d+ search endpoints$/i)).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('/path or full URL')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /use custom url instead/i })).toBeInTheDocument()
  })

  it('selecting an endpoint auto-fills method/url and the default example headers, and submits endpoint_id', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'Endpoint Step' } }, { status: 201 })
      }),
    )
    const endpoint = mockEndpoints[0]
    const defaultExample = mockExamples.find((e) => e.endpoint_id === endpoint.id && e.order === 0)!

    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Endpoint Step' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    const search = screen.getByLabelText(/^Step \d+ search endpoints$/i)
    await user.click(search)
    const option = await screen.findByRole('option', { name: `${endpoint.method} ${endpoint.path}` })
    await user.click(option)

    await waitFor(() =>
      expect(screen.getAllByDisplayValue(`${endpoint.method} ${endpoint.path}`)).toHaveLength(2),
    )
    await waitFor(() => {
      const keyInputs = screen.getAllByLabelText(/^Step \d+ header name$/i) as HTMLInputElement[]
      const valueInputs = screen.getAllByLabelText(/^Step \d+ header value$/i) as HTMLInputElement[]
      const headers = Object.fromEntries(keyInputs.map((k, i) => [k.value, valueInputs[i].value]))
      expect(headers).toEqual(defaultExample.request_headers)
    })

    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))
    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].endpoint_id).toBe(endpoint.id)
    expect(steps[0].method).toBe(endpoint.method)
    expect(steps[0].url).toBe(endpoint.path)
    expect(steps[0].headers).toEqual(defaultExample.request_headers)
    // Finding 11 — the endpoint's own auth is snapshotted into the step alongside headers/body.
    expect(steps[0].auth_type).toBe(endpoint.auth_type)
  })

  it("leaves a masked [redacted] credential out of the default example's headers, so the step keeps the endpoint's auth", async () => {
    const endpoint = mockEndpoints[0]
    const defaultExample = mockExamples.find((e) => e.endpoint_id === endpoint.id && e.order === 0)!
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({ data: [{ ...defaultExample, request_headers: { Authorization: '[redacted]', 'X-Key': '[redacted]', Accept: 'application/json' } }] })),
    )
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [endpoint] })

    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )

    await waitFor(() => {
      const keyInputs = screen.getAllByLabelText(/^Step \d+ header name$/i) as HTMLInputElement[]
      const valueInputs = screen.getAllByLabelText(/^Step \d+ header value$/i) as HTMLInputElement[]
      expect(Object.fromEntries(keyInputs.map((k, i) => [k.value, valueInputs[i].value]))).toEqual({ Accept: 'application/json' })
    })
  })

  it("restores a masked header from the endpoint's own row of that name, and drops one the endpoint has none of (UX-request-header-masking-gap)", async () => {
    const endpoint = { ...mockEndpoints[0], headers: [{ key: 'Cookie', value: 'sid={{sid}}', enabled: true }] }
    const defaultExample = mockExamples.find((e) => e.endpoint_id === endpoint.id && e.order === 0)!
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json({ data: [{ ...defaultExample, request_headers: { Cookie: '[redacted]', 'X-Session-Key': '[redacted]', Accept: 'application/json' } }] })),
    )
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [endpoint] })

    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )

    await waitFor(() => {
      const keyInputs = screen.getAllByLabelText(/^Step \d+ header name$/i) as HTMLInputElement[]
      const valueInputs = screen.getAllByLabelText(/^Step \d+ header value$/i) as HTMLInputElement[]
      expect(Object.fromEntries(keyInputs.map((k, i) => [k.value, valueInputs[i].value]))).toEqual({ Cookie: 'sid={{sid}}', Accept: 'application/json' })
    })
  })

  // Workflow-as-a-Tab (P2-7) — `initialEndpoints`/`initialTemplate` are no longer component
  // props; the opener (ScenarioSuitePanel/ContractView) sets them via `pendingScenarioSeed`
  // in the store before opening the tab. Set it directly here to exercise the same seeding
  // path `ScenarioSuiteEditView`'s one-time seed effect consumes.

  it('P1-14: a pending "Add to Workflow" seed binds a step to that endpoint on mount, without a manual picker interaction', async () => {
    const endpoint = mockEndpoints[0]
    const defaultExample = mockExamples.find((e) => e.endpoint_id === endpoint.id && e.order === 0)!
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [endpoint] })

    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )

    expect(screen.queryByText(/no steps yet/i)).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getAllByDisplayValue(`${endpoint.method} ${endpoint.path}`)).toHaveLength(2),
    )
    await waitFor(() => {
      const keyInputs = screen.getAllByLabelText(/^Step \d+ header name$/i) as HTMLInputElement[]
      const valueInputs = screen.getAllByLabelText(/^Step \d+ header value$/i) as HTMLInputElement[]
      const headers = Object.fromEntries(keyInputs.map((k, i) => [k.value, valueInputs[i].value]))
      expect(headers).toEqual(defaultExample.request_headers)
    })
    // Consumed and cleared once applied.
    expect(useUIStore.getState().pendingScenarioSeed[TAB_ID]).toBeUndefined()
  })

  it('P1-14: a pending endpoint seed is ignored in edit mode — the suite\'s own steps seed the form instead', () => {
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [mockEndpoints[0]] })
    renderWithProviders(
      <ScenarioSuiteEditView
        tabId={TAB_ID}
        projectId={projectId}
        suite={mockScenarioSuites[0]}
        onSaved={vi.fn()}
      />,
    )
    expect(screen.getByText('Edit Workflow')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Expand step/ })).toHaveLength(mockScenarioSuites[0].steps.length)
    mockScenarioSuites[0].steps.forEach((step) => expect(screen.getByText(step.label)).toBeInTheDocument())
  })

  it('a pending seed of several endpoints makes one open step each, in order, with the given name', async () => {
    const [first, second] = [mockEndpoints[0], mockEndpoints[1]]
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [first, second], initialName: 'Users' })
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    expect(screen.getByLabelText('Workflow name')).toHaveValue('Users')
    await waitFor(() => {
      expect(screen.getByDisplayValue(`${first.method} ${first.path}`)).toBeInTheDocument()
      expect(screen.getByDisplayValue(`${second.method} ${second.path}`)).toBeInTheDocument()
    })
    expect(screen.queryAllByRole('button', { name: /^Expand step/ })).toHaveLength(0)
    expect(screen.getByRole('tablist', { name: 'Step 2 sections' })).toBeInTheDocument()
    expect(useUIStore.getState().pendingScenarioSeed[TAB_ID]).toBeUndefined()
  })

  it("an append seed adds one prefilled open step after a saved workflow's own steps, which stay closed", async () => {
    const suite = mockScenarioSuites[0]
    const endpoint = mockEndpoints[0]
    useUIStore.getState().setPendingScenarioSeed(suite.id, { appendEndpoints: [endpoint] })
    renderWithProviders(
      <ScenarioSuiteEditView tabId={suite.id} projectId={projectId} suite={suite} onSaved={vi.fn()} />,
    )
    const n = suite.steps.length
    await waitFor(() => expect(screen.getByRole('tablist', { name: `Step ${n + 1} sections` })).toBeInTheDocument())
    expect(screen.getAllByRole('button', { name: /^Expand step/ })).toHaveLength(n)
    // The picked endpoint fills both the new step's label and its endpoint search.
    expect(screen.getByLabelText(`Step ${n + 1} label`)).toHaveValue(`${endpoint.method} ${endpoint.path}`)
    expect(screen.getByRole('combobox', { name: /^Step \d+ search endpoints$/i })).toHaveValue(`${endpoint.method} ${endpoint.path}`)
    expect(useUIStore.getState().scenarioDrafts[suite.id].form.steps).toHaveLength(n + 1)
    expect(useUIStore.getState().pendingScenarioSeed[suite.id]).toBeUndefined()
  })

  it('an append seed reaches a draft the tab already held, and keeps the edits made in it', async () => {
    const suite = mockScenarioSuites[0]
    const first = renderWithProviders(
      <ScenarioSuiteEditView tabId={suite.id} projectId={projectId} suite={suite} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Renamed in the draft' } })
    first.unmount()

    useUIStore.getState().setPendingScenarioSeed(suite.id, { appendEndpoints: [mockEndpoints[0]] })
    renderWithProviders(
      <ScenarioSuiteEditView tabId={suite.id} projectId={projectId} suite={suite} onSaved={vi.fn()} />,
    )

    const n = suite.steps.length
    await waitFor(() => expect(screen.getByRole('tablist', { name: `Step ${n + 1} sections` })).toBeInTheDocument())
    expect(screen.getByLabelText('Workflow name')).toHaveValue('Renamed in the draft')
    expect(useUIStore.getState().scenarioDrafts[suite.id].form.steps).toHaveLength(n + 1)
    expect(useUIStore.getState().pendingScenarioSeed[suite.id]).toBeUndefined()
  })

  it('an append seed set while the tab is already showing Edit adds the step once', async () => {
    const suite = mockScenarioSuites[0]
    renderWithProviders(
      <ScenarioSuiteEditView tabId={suite.id} projectId={projectId} suite={suite} onSaved={vi.fn()} />,
    )
    act(() => {
      useUIStore.getState().setPendingScenarioSeed(suite.id, { appendEndpoints: [mockEndpoints[0]] })
    })
    const n = suite.steps.length
    await waitFor(() => expect(screen.getByRole('tablist', { name: `Step ${n + 1} sections` })).toBeInTheDocument())
    expect(useUIStore.getState().scenarioDrafts[suite.id].form.steps).toHaveLength(n + 1)
  })

  it('a pending template seed "race-single-endpoint" seeds one step and a 20 suite thread count', async () => {
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialTemplate: 'race-single-endpoint' })
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    expect(screen.getByDisplayValue('Race a single endpoint')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Threads')[0]).toHaveValue(20)
    // A new workflow's seeded step is empty, so it opens: the user fills it in.
    expect(screen.getAllByRole('button', { name: /^Collapse step/ })).toHaveLength(1)
    expect(screen.getByDisplayValue('Race target')).toBeInTheDocument()
  })

  it('a pending template seed "login-setup-race" seeds two steps with per-step thread overrides', async () => {
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialTemplate: 'login-setup-race' })
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    expect(screen.getByDisplayValue('Login → setup → race')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Threads')[0]).toHaveValue(1)
    expect(screen.queryByRole('button', { name: /^Expand step/ })).not.toBeInTheDocument()
    const labelInputs = screen.getAllByPlaceholderText('Label') as HTMLInputElement[]
    expect(labelInputs.map((i) => i.value)).toEqual(['Setup: Login', 'Race: target endpoint'])
  })

  it('a pending template seed is ignored in edit mode — the suite\'s own steps seed the form instead', () => {
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialTemplate: 'race-single-endpoint' })
    renderWithProviders(
      <ScenarioSuiteEditView
        tabId={TAB_ID}
        projectId={projectId}
        suite={mockScenarioSuites[0]}
        onSaved={vi.fn()}
      />,
    )
    expect(screen.getByText('Edit Workflow')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Expand step/ })).toHaveLength(mockScenarioSuites[0].steps.length)
    expect(screen.queryByDisplayValue('Race a single endpoint')).not.toBeInTheDocument()
  })

  it('P0-7: falls back to seeding Body rows from the endpoint\'s linked DTO fields when no saved Example exists', async () => {
    const user = userEvent.setup()
    const endpoint = mockEndpoints[1] // POST /users — no mockExamples entry; mockDTO.endpoint_id points here.
    expect(mockExamples.some((e) => e.endpoint_id === endpoint.id)).toBe(false)
    expect(mockDTO.endpoint_id).toBe(endpoint.id)

    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    const search = screen.getByLabelText(/^Step \d+ search endpoints$/i)
    await user.click(search)
    const option = await screen.findByRole('option', { name: `${endpoint.method} ${endpoint.path}` })
    await user.click(option)

    await waitFor(() => {
      const keyInputs = screen.getAllByLabelText(/^Step \d+ body row key$/i) as HTMLInputElement[]
      const valueInputs = screen.getAllByLabelText(/^Step \d+ body row value$/i) as HTMLInputElement[]
      const rows = Object.fromEntries(keyInputs.map((k, i) => [k.value, valueInputs[i].value]))
      expect(rows).toEqual({
        [mockDTOFields[0].name]: mockDTOFields[0].default_value ?? '',
        [mockDTOFields[1].name]: mockDTOFields[1].default_value ?? '',
      })
    })
    expect(
      within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Fields' }),
    ).toHaveAttribute('aria-selected', 'true')
  })

  it('P0-7: still seeds Body rows from a saved Example when its request body exists, not the linked DTO', async () => {
    const user = userEvent.setup()
    const endpoint = mockEndpoints[1] // has a linked DTO (mockDTO) — this test overrides its examples to have a body.
    const exampleBody = { email: 'seed@example.com', role: 'admin' }
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, ({ params }) => {
        if (params.endpointId !== endpoint.id) return HttpResponse.json({ data: [] })
        return HttpResponse.json({
          data: [
            {
              id: 'ex-1',
              endpoint_id: endpoint.id,
              name: 'Happy Path',
              request_method: null,
              request_url: null,
              request_headers: null,
              request_query_params: null,
              request_body: exampleBody,
              response_status_code: 201,
              response_body: null,
              order: 0,
              created_at: '2026-01-01T00:00:00.000000Z',
              updated_at: '2026-01-01T00:00:00.000000Z',
            },
          ],
        })
      }),
    )

    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    const search = screen.getByLabelText(/^Step \d+ search endpoints$/i)
    await user.click(search)
    const option = await screen.findByRole('option', { name: `${endpoint.method} ${endpoint.path}` })
    await user.click(option)

    await waitFor(() => {
      const keyInputs = screen.getAllByLabelText(/^Step \d+ body row key$/i) as HTMLInputElement[]
      const valueInputs = screen.getAllByLabelText(/^Step \d+ body row value$/i) as HTMLInputElement[]
      const rows = Object.fromEntries(keyInputs.map((k, i) => [k.value, valueInputs[i].value]))
      expect(rows).toEqual(exampleBody)
    })
  })

  async function pickEndpointWithExampleBody(exampleBody: unknown) {
    const user = userEvent.setup()
    const endpoint = mockEndpoints[1]
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, ({ params }) => {
        if (params.endpointId !== endpoint.id) return HttpResponse.json({ data: [] })
        return HttpResponse.json({
          data: [
            {
              id: 'ex-1',
              endpoint_id: endpoint.id,
              name: 'Happy Path',
              request_method: null,
              request_url: null,
              request_headers: null,
              request_query_params: null,
              request_body: exampleBody,
              response_status_code: 201,
              response_body: null,
              order: 0,
              created_at: '2026-01-01T00:00:00.000000Z',
              updated_at: '2026-01-01T00:00:00.000000Z',
            },
          ],
        })
      }),
    )
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    await user.click(screen.getByLabelText(/^Step \d+ search endpoints$/i))
    await user.click(await screen.findByRole('option', { name: `${endpoint.method} ${endpoint.path}` }))
  }

  it('prefills a typed Example body into Form rows that keep their types', async () => {
    await pickEndpointWithExampleBody({ qty: 2, vip: true, tags: ['a'] })

    expect(await screen.findByRole('combobox', { name: 'Sent as for qty' })).toHaveTextContent('Number')
    expect(screen.getByRole('combobox', { name: 'Sent as for vip' })).toHaveTextContent('True/false')
    expect(screen.getByRole('combobox', { name: 'Sent as for tags' })).toHaveTextContent('List')
    expect(
      within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Fields' }),
    ).toHaveAttribute('aria-selected', 'true')
  })

  it('opens an Example body the rows cannot hold, a list, in Raw with its text intact', async () => {
    await pickEndpointWithExampleBody([{ sku: 'A1' }])

    await waitFor(() => {
      expect(
        within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Raw' }),
      ).toHaveAttribute('aria-selected', 'true')
    })
    expect(screen.getByDisplayValue(/"sku": "A1"/)).toBeInTheDocument()
  })

  it('does not prefix the project base URL onto an endpoint that already has an absolute URL', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null
    const absoluteEndpoint = { ...mockEndpoints[0], path: 'https://other-service.example.com/webhook' }
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], base_url: 'https://api.example.com' }] }),
      ),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [absoluteEndpoint] })),
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'Webhook Test' } }, { status: 201 })
      }),
    )

    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Webhook Test' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    const search = screen.getByLabelText(/^Step \d+ search endpoints$/i)
    await user.click(search)
    const option = await screen.findByRole('option', { name: `${absoluteEndpoint.method} ${absoluteEndpoint.path}` })
    await user.click(option)

    await waitFor(() =>
      expect(screen.getAllByDisplayValue(`${absoluteEndpoint.method} ${absoluteEndpoint.path}`)).toHaveLength(2),
    )

    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))
    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    // The base URL must never be prepended onto an endpoint path that is already absolute.
    expect(steps[0].url).toBe(absoluteEndpoint.path)
  })

  // UX-workflow-step-host-frozen — the step stores the endpoint's path; the Base URL resolves
  // when the step is sent, and the card shows it resolved. `baseUrl` is reserved (2026-09-12):
  // an environment variable of that name is filtered out and never overrides project.base_url.
  it('stores the endpoint path, not the Base URL resolved for the environment active at pick time', async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], base_url: 'https://real-project-base.example.com' }] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [{ id: 'ev-1', environment_id: 'env-1', key: 'baseUrl', value: 'https://env.example.com', created_at: '', updated_at: '' }] }),
      ),
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'Env Base URL' } }, { status: 201 })
      }),
      // Must belong to this suite's own `projectId` — `useGoverningEnvironment` only
      // treats `activeEnvironmentId` as governing when it's a member of the project's
      // own environment list (F-V3, mirrors useRunScenarioSuite.test.ts's Phase 6.2 P0-6 fixture).
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: projectId, name: 'Env 1', is_active: true, created_at: '', updated_at: '' }] }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })

    const endpoint = mockEndpoints[0]
    const { queryClient } = renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    // Let the project-scoped environment membership check resolve before interacting —
    // mirrors a real mount, which has time to settle this query before a user
    // can physically pick an endpoint.
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(projectId))).toBeDefined())
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Env Base URL' } })
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))

    const search = screen.getByLabelText(/^Step \d+ search endpoints$/i)
    await user.click(search)
    const option = await screen.findByRole('option', { name: `${endpoint.method} ${endpoint.path}` })
    await user.click(option)

    await waitFor(() =>
      expect(screen.getAllByDisplayValue(`${endpoint.method} ${endpoint.path}`)).toHaveLength(2),
    )

    expect(await screen.findByText(`${endpoint.method} https://real-project-base.example.com${endpoint.path}`)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))
    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].url).toBe(endpoint.path)
  })

  it('toggling back to custom URL mode clears the selected endpoint and reveals freeform inputs', async () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))
    expect(screen.getByPlaceholderText('/path or full URL')).toBeInTheDocument()
    expect(screen.getByTitle('A path starting with / is added to the project Base URL.')).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Step \d+ search endpoints$/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /pick an existing endpoint instead/i })).toBeInTheDocument()
  })

  it('editing a suite whose step references an endpoint opens that step in endpoint-picker mode', () => {
    const suiteWithEndpointStep = {
      ...mockScenarioSuites[0],
      steps: [{ ...mockScenarioSuites[0].steps[0], endpoint_id: mockEndpoints[0].id }],
    }
    renderWithProviders(
      <ScenarioSuiteEditView
        tabId={TAB_ID}
        projectId={projectId}
        suite={suiteWithEndpointStep}
        onSaved={vi.fn()}
      />,
    )
    openStep()
    expect(screen.getByLabelText(/^Step \d+ search endpoints$/i)).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('/path or full URL')).not.toBeInTheDocument()
  })

  // ── Rapid cross-step selection — Phase 6.2 P2-10 ──────────────────────────────
  // Each step's EndpointPicker now carries a stepKey-scoped data-testid (rather than
  // the identical aria-label/placeholder every instance shares) — this proves 3
  // simultaneously-rendered pickers get genuinely distinct identifiers, and that
  // back-to-back selections across all 3 (no artificial delay between them) each land
  // on their own step.

  it('rapid back-to-back selections across 3 steps each land on their own step, not a neighboring one', async () => {
    const thirdEndpoint = { ...mockEndpoints[0], id: '01JRTEST000000ENDP0000003', method: 'GET', path: '/orders' }
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [...mockEndpoints, thirdEndpoint] }),
      ),
    )
    const user = userEvent.setup()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )

    const addStep = screen.getByRole('button', { name: /add step/i })
    fireEvent.click(addStep)
    fireEvent.click(addStep)
    fireEvent.click(addStep)

    const inputs = screen.getAllByLabelText(/^Step \d+ search endpoints$/i)
    expect(inputs).toHaveLength(3)
    const testIds = inputs.map((el) => el.getAttribute('data-testid'))
    testIds.forEach((id) => expect(id).toMatch(/^endpoint-picker-input-/))
    // Each step's picker carries a genuinely distinct identifier — not shared across instances.
    expect(new Set(testIds).size).toBe(3)

    const targets = [mockEndpoints[0], mockEndpoints[1], thirdEndpoint]

    // Add step's reveal (lib/revealStep) puts the cursor in a new step's picker once the endpoint
    // list loads (the last step's, or the first one's when the list answers late), opening it;
    // each picker it passes through closes 150 ms after losing focus (its onBlur timer). Let that
    // settle first: a timer still pending when the test opens picker 1 closes it mid-pick, a
    // scheduling-dependent failure that is not the cross-wiring this test is about.
    await waitFor(() => {
      expect(inputs.filter((el) => el === document.activeElement)).toHaveLength(1)
      inputs
        .filter((el) => el !== document.activeElement)
        .forEach((el) => expect(el).toHaveAttribute('aria-expanded', 'false'))
    })

    async function selectInStep(testId: string, endpoint: (typeof targets)[number]) {
      await user.click(screen.getByTestId(testId))
      const listbox = await screen.findByTestId(testId.replace('-input-', '-listbox-'))
      const option = await within(listbox).findByRole('option', { name: `${endpoint.method} ${endpoint.path}` })
      await user.click(option)
    }

    // Back-to-back, with no wait for re-renders/refetches to settle between steps (P2-10's
    // cross-wiring regression). Not Promise.all: three simultaneous click sequences can't come
    // from one real user, and interleaving them let picker 2's click blur-close picker 1 before
    // its option was clicked — a scheduling-dependent flake under full-suite load, not the bug.
    for (const [i, id] of testIds.entries()) {
      await selectInStep(id!, targets[i])
    }

    await waitFor(() => {
      testIds.forEach((id, i) => {
        expect(screen.getByTestId(id!)).toHaveValue(`${targets[i].method} ${targets[i].path}`)
      })
    })
  })
})

describe('ScenarioSuiteEditView — step auth (Finding 11)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    // useUIStore is module-scoped — reset per test so one test's state doesn't leak into the next.
    resetUIStore()
  })

  it('submits auth_type/auth_config for a step with bearer auth configured', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: mockScenarioSuites[0] }, { status: 201 })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Bearer Suite' } })
    addCustomStep('Step', 'https://api.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: 'Bearer Token' }))
    fireEvent.change(screen.getByLabelText('Bearer token'), { target: { value: '{{authToken}}' } })
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].auth_type).toBe('bearer')
    expect(steps[0].auth_config).toEqual({ type: 'bearer', token: '{{authToken}}' })
  })

  it('submits a null auth_config for a step left at No Auth', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: mockScenarioSuites[0] }, { status: 201 })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'No Auth Suite' } })
    addCustomStep('Step', 'https://api.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].auth_type).toBe('none')
    expect(steps[0].auth_config).toBeNull()
  })
})

describe('ScenarioSuiteEditView — non-blocking step flag (Phase 6.2 P1-11)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('submits blocking: true for a freshly-added step left at its default', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: mockScenarioSuites[0] }, { status: 201 })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Default Blocking Suite' } })
    addCustomStep('Step', 'https://api.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].blocking).toBe(true)
  })

  it('submits blocking: false after checking "Continue on failure"', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: mockScenarioSuites[0] }, { status: 201 })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Non-blocking Setup Step Suite' } })
    addCustomStep('Register', 'https://api.example.com/register')
    openSection('Options')
    fireEvent.click(screen.getByRole('checkbox', { name: /continue on failure/i }))
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].blocking).toBe(false)
  })
})

describe('ScenarioSuiteEditView — reorder & collapse', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    // useUIStore is module-scoped — reset per test so one test's state doesn't leak into the next.
    resetUIStore()
  })

  it('renders a drag handle per step', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    addCustomStep('Register', 'https://api.example.com/register')
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /use custom url instead/i }))

    expect(screen.getByLabelText('Reorder step 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Reorder step 2')).toBeInTheDocument()
  })

  describe('focus after a step is removed (A11Y-09)', () => {
    function renderThreeSteps() {
      renderWithProviders(
        <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
      )
      for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    }

    it('moves focus to the step that took the removed step’s place', async () => {
      renderThreeSteps()
      const stepTwoRemove = screen.getByRole('button', { name: 'Remove step 2' })
      stepTwoRemove.focus()
      fireEvent.click(stepTwoRemove)
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Collapse step 2' })))
    })

    it('moves focus to the step above when the last step is removed', async () => {
      renderThreeSteps()
      const lastRemove = screen.getByRole('button', { name: 'Remove step 3' })
      lastRemove.focus()
      fireEvent.click(lastRemove)
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Collapse step 2' })))
    })

    it('moves focus to Add step when no step is left', async () => {
      renderWithProviders(
        <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
      )
      fireEvent.click(screen.getByRole('button', { name: /add step/i }))
      fireEvent.click(screen.getByRole('button', { name: 'Remove step 1' }))
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /add step/i })))
    })
  })

  it('names every section and picker for its own step, so two steps never share a name', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    expect(screen.getByRole('group', { name: 'Step 1 Headers' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Step 2 Headers' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Step 2 Body' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Step 1 search endpoints' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Step 2 search endpoints' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Search endpoints' })).not.toBeInTheDocument()
  })

  it('collapsing a step hides its fields but a subsequent submit still includes its data', async () => {
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/projects/:projectId/scenario-suites`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockScenarioSuites[0], name: 'Collapsed Step' } }, { status: 201 })
      }),
    )
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Collapsed Step' } })
    addCustomStep('Register', 'https://api.example.com/register')

    fireEvent.click(screen.getByRole('button', { name: 'Collapse step 1' }))
    expect(screen.queryByPlaceholderText('Label')).not.toBeInTheDocument()
    expect(screen.getByText('Register')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    expect(capturedBody).toMatchObject({
      name: 'Collapsed Step',
      steps: [{ label: 'Register', method: 'GET', url: 'https://api.example.com/register' }],
    })
  })

  it('expanding a collapsed step restores its editable fields', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />,
    )
    addCustomStep('Register', 'https://api.example.com/register')
    fireEvent.click(screen.getByRole('button', { name: 'Collapse step 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expand step 1' }))
    expect(screen.getByPlaceholderText('Label')).toBeInTheDocument()
  })
})

// A saved workflow opens with each step as one summary row (the editor was 5,700px for 7 steps).
describe('ScenarioSuiteEditView — closed steps', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  function twoStepSuite(): ScenarioSuite {
    const base = mockScenarioSuites[0].steps[0]
    return {
      ...mockScenarioSuites[0],
      steps: [
        { ...base, id: 'step-a', label: 'Log in', method: 'POST', sort_order: 0 },
        { ...base, id: 'step-b', label: 'Charge the cart', method: 'POST', sort_order: 1, assertions: { perThread: [{ type: 'status', operator: 'eq', expected: 201 }] } },
      ],
    }
  }

  it('opens a saved workflow with every step closed: a summary row each, no fields', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={twoStepSuite()} onSaved={vi.fn()} />)
    expect(screen.getAllByRole('button', { name: /^Expand step/ })).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Expand step 1' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('Log in')).toBeInTheDocument()
    expect(screen.getByText('Charge the cart')).toBeInTheDocument()
    expect(screen.getByText('1 check')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Label')).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist', { name: 'Step 1 sections' })).not.toBeInTheDocument()
  })

  it('opens one step with a click on its row, leaving the others closed, and closes it again', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={twoStepSuite()} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByText('Charge the cart'))
    expect(screen.getByRole('button', { name: 'Collapse step 2' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Expand step 1' })).toBeInTheDocument()
    expect(screen.getAllByPlaceholderText('Label')).toHaveLength(1)
    expect(screen.getByRole('tablist', { name: 'Step 2 sections' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Collapse step 2' }))
    expect(screen.getByRole('button', { name: 'Expand step 2' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByPlaceholderText('Label')).not.toBeInTheDocument()
  })

  it('opens a step from the keyboard alone: Tab to its chevron, Enter opens, Enter closes', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={twoStepSuite()} onSaved={vi.fn()} />)
    screen.getByRole('button', { name: 'Reorder step 1' }).focus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Expand step 1' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Collapse step 1' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByDisplayValue('Log in')).toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Expand step 1' })).toHaveFocus()
    expect(screen.queryByDisplayValue('Log in')).not.toBeInTheDocument()
  })

  it('keeps a closed step\'s edits: reopening it shows what was typed, and Save still sends it', async () => {
    let putBody: Record<string, unknown> | null = null
    server.use(
      http.put(`${API}/scenario-suites/:id`, async ({ request }) => {
        putBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: twoStepSuite() })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={twoStepSuite()} onSaved={vi.fn()} />)
    openStep(1)
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Sign in' } })
    fireEvent.click(screen.getByRole('button', { name: 'Collapse step 1' }))
    expect(screen.getByText('Sign in')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(putBody).not.toBeNull())
    expect((putBody!.steps as Array<Record<string, unknown>>).map((step) => step.label)).toEqual(['Sign in', 'Charge the cart'])
  })

  it('opens a step added with Add step, beside the closed ones', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={twoStepSuite()} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    expect(screen.getByRole('button', { name: 'Collapse step 3' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Expand step 1' })).toBeInTheDocument()
    expect(screen.getAllByPlaceholderText('Label')).toHaveLength(1)
  })

  it('opens the step an endpoint\'s Add to Workflow created, with nothing else in the way', async () => {
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [mockEndpoints[0]] })
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    expect(await screen.findByRole('button', { name: 'Collapse step 1' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('a step with a problem shows it on its closed row, and a refused Save opens that step', async () => {
    const onSaved = vi.fn()
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={onSaved} />)
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Broken' } })
    addCustomStep('Search', 'https://api.example.com/search')
    useUIStore.getState().updateScenarioDraft(TAB_ID, (d) => ({
      ...d,
      form: { ...d.form, steps: d.form.steps.map((step) => ({ ...step, bodyMode: 'raw' as const, bodyText: '{ half typed' })) },
    }))
    fireEvent.click(await screen.findByRole('button', { name: 'Collapse step 1' }))

    // Closed, the row still says it.
    expect(screen.getByRole('button', { name: 'Expand step 1' })).toBeInTheDocument()
    expect(screen.getByText('Needs attention: body is not valid JSON')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^create$/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/step 1 \("search"\): body must be valid json/i))
    expect(onSaved).not.toHaveBeenCalled()
    // The step it names is open now, and its tab carries the warning.
    expect(screen.getByRole('button', { name: 'Collapse step 1' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('tab', { name: 'Request (body is not valid JSON)' })).toBeInTheDocument()
  })
})

describe('ScenarioSuiteEditView — edit mode', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    // useUIStore is module-scoped — reset per test so one test's state doesn't leak into the next.
    resetUIStore()
  })

  it('an untouched saved workflow is not unsaved, an edited one is, and editing it back is not', async () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={mockScenarioSuites[0]} onSaved={vi.fn()} />,
    )
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('saved'))

    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Renamed' } })
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('unsaved'))

    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: mockScenarioSuites[0].name } })
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('saved'))
  })

  it('saves a Run as login that was deleted since the draft loaded as no login, and keeps a live one (ADR 039 §7)', async () => {
    server.use(authAreasHandler(projectId, [makeAuthArea(projectId, {
      logins: [
        makeAuthLogin(projectId, { id: 'login-seller', name: 'Seller' }),
        makeAuthLogin(projectId, { id: 'login-buyer', name: 'Buyer', position: 1 }),
      ],
    })]))
    const base = mockScenarioSuites[0].steps[0]
    const suite: ScenarioSuite = {
      ...mockScenarioSuites[0],
      steps: [
        { ...base, id: 'step-live', label: 'Live', auth_type: 'inherit', auth_config: null, auth_login_id: 'login-buyer' },
        { ...base, id: 'step-stale', label: 'Stale', auth_type: 'inherit', auth_config: null, auth_login_id: 'login-deleted' },
      ],
    }
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.put(`${API}/scenario-suites/:suiteId`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: suite })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={suite} onSaved={vi.fn()} />)
    openStep(1)
    openStep(2)
    await waitFor(() => expect(screen.getAllByRole('combobox', { name: 'Run as' })).toHaveLength(2))

    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Renamed' } })
    fireEvent.click(screen.getByRole('button', { name: /^save/i }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    const steps = capturedBody!.steps as Array<Record<string, unknown>>
    expect(steps.map((step) => step.auth_login_id)).toEqual(['login-buyer', null])
  })

  it('dismisses a detached step\'s note right away, keeping a marker and leaving the draft saved (ADR 037 §6.4)', async () => {
    const step = { ...mockScenarioSuites[0].steps[0], endpoint_id: null, detached_from: 'POST /coupons/redeem' }
    const suite: ScenarioSuite = { ...mockScenarioSuites[0], steps: [step] }
    let dismissed = ''
    server.use(
      http.post(`${API}/scenario-suites/:suiteId/steps/:stepId/dismiss-detached`, ({ params }) => {
        dismissed = `${params.suiteId as string}/${params.stepId as string}`
        return HttpResponse.json({
          data: { ...suite, steps: [{ ...step, detached_dismissed_by_name: 'Olivia', detached_dismissed_at: '2026-10-18T10:00:00.000000Z' }] },
        })
      }),
    )
    const user = userEvent.setup()
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={suite} onSaved={vi.fn()} />)

    expect(screen.getByText(/was deleted by sync\. This step now sends its own request\./)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dismiss the note on step 1' }))

    await waitFor(() => expect(dismissed).toBe(`${suite.id}/${step.id}`))
    expect(await screen.findByText(/note dismissed by Olivia/)).toBeInTheDocument()
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('saved'))
  })

  it('renders "Edit Workflow" heading and pre-fills form, including existing steps', () => {
    renderWithProviders(
      <ScenarioSuiteEditView
        tabId={TAB_ID}
        projectId={projectId}
        suite={mockScenarioSuites[0]}
        onSaved={vi.fn()}
      />,
    )
    expect(screen.getByText('Edit Workflow')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Coupon Race')).toBeInTheDocument()
    // A saved step opens closed: its summary row names it, its fields are one click away.
    expect(screen.getByText('Redeem Coupon')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Redeem Coupon')).not.toBeInTheDocument()
    openStep()
    expect(screen.getByDisplayValue('Redeem Coupon')).toBeInTheDocument()
  })

  it('edit mode: submitting PUT calls onSaved', async () => {
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView
        tabId={TAB_ID}
        projectId={projectId}
        suite={mockScenarioSuites[0]}
        onSaved={onSaved}
      />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Renamed Suite' } })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })
})

describe('ScenarioSuiteEditView — step inputs reach the request (WF-01)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it("seeds a GET endpoint's own query params as Query Params rows, and Send puts them in the URL", async () => {
    let requestedUrl = ''
    server.use(
      http.get(/https:\/\/api\.example\.com\/items\/search/, ({ request }) => {
        requestedUrl = request.url
        return HttpResponse.json({ data: [] }, { status: 200 })
      }),
    )
    const endpoint = {
      ...mockEndpoints[0],
      path: 'https://api.example.com/items/search',
      query_params: [
        { key: 'keyword', value: '', enabled: true },
        { key: 'prefix_search', value: '1', enabled: false },
      ],
    }
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [endpoint] })
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)

    const names = await screen.findAllByLabelText(/^Step \d+ query param name$/i)
    expect(names.map((input) => (input as HTMLInputElement).value)).toEqual(['keyword'])
    fireEvent.change(screen.getByLabelText(/^Step \d+ query param value$/i), { target: { value: 'aspirin' } })
    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))

    await waitFor(() => expect(screen.getByText('200')).toBeInTheDocument())
    expect(new URL(requestedUrl).search).toBe('?keyword=aspirin')
  })

  it("prefills the body from the endpoint's own saved request when it has no Example, ahead of its DTO", async () => {
    const endpoint = { ...mockEndpoints[1], body: '{"email": "ann@example.com", "name": "Ann"}', body_mode: 'raw' as const }
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [endpoint] })
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)

    await waitFor(() => {
      const keys = screen.getAllByLabelText(/^Step \d+ body row key$/i) as HTMLInputElement[]
      const values = screen.getAllByLabelText(/^Step \d+ body row value$/i) as HTMLInputElement[]
      expect(Object.fromEntries(keys.map((k, i) => [k.value, values[i].value]))).toEqual({
        email: 'ann@example.com',
        name: 'Ann',
      })
    })
    expect(screen.queryByText('No saved example to prefill from.')).not.toBeInTheDocument()
  })

  it("takes a credential the Example stored masked back from the endpoint's saved body (HIST-MASK-REQ)", async () => {
    const endpoint = { ...mockEndpoints[1], body: '{"email": "{{email}}", "password": "{{password}}"}', body_mode: 'raw' as const }
    server.use(
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({
        data: [{
          id: 'ex-1', endpoint_id: endpoint.id, name: 'Login', request_method: null, request_url: null,
          request_headers: null, request_query_params: null,
          request_body: { email: 'ada@example.com', password: '[redacted]' },
          response_status_code: 200, response_body: null, order: 0,
          created_at: '2026-01-01T00:00:00.000000Z', updated_at: '2026-01-01T00:00:00.000000Z',
        }],
      })),
    )
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [endpoint] })
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)

    await waitFor(() => {
      const keys = screen.getAllByLabelText(/^Step \d+ body row key$/i) as HTMLInputElement[]
      const values = screen.getAllByLabelText(/^Step \d+ body row value$/i) as HTMLInputElement[]
      expect(Object.fromEntries(keys.map((k, i) => [k.value, values[i].value]))).toEqual({
        email: 'ada@example.com',
        password: '{{password}}',
      })
    })
  })

  it("falls back to the endpoint's saved body when its Example was saved without a request body", async () => {
    const endpoint = { ...mockEndpoints[0], method: 'POST' as const, body: '{"keyword": "aspirin"}', body_mode: 'raw' as const }
    const example = mockExamples.find((e) => e.endpoint_id === endpoint.id && e.order === 0)!
    expect(example.request_body).toBeNull()
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [endpoint] })
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)

    await waitFor(() => expect(screen.getByLabelText(/^Step \d+ body row key$/i)).toHaveValue('keyword'))
    expect(screen.getByLabelText(/^Step \d+ body row value$/i)).toHaveValue('aspirin')
    // The Example's own headers still win over the endpoint's saved ones.
    await waitFor(() => expect(screen.getByLabelText(/^Step \d+ header name$/i)).toHaveValue('Authorization'))
  })

  it('warns about an empty required DTO body field, names it and still lets Send go through', async () => {
    let posted: unknown = null
    server.use(
      http.post(/\/users$/, async ({ request }) => {
        posted = await request.json()
        return HttpResponse.json({ id: 'u1' }, { status: 201 })
      }),
    )
    const endpoint = { ...mockEndpoints[1], path: 'https://api.example.com/users' }
    useUIStore.getState().setPendingScenarioSeed(TAB_ID, { initialEndpoints: [endpoint] })
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [mockEndpoints[0], endpoint] })),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)

    expect(await screen.findByText(/Required body field is empty/)).toHaveTextContent('email')
    const send = screen.getByRole('button', { name: /send step 1/i })
    // The warning never blocks: a synced contract can be stale, so Send stays clickable.
    expect(send).toBeEnabled()
    expect(send).toHaveAttribute('title', 'Send anyway')

    fireEvent.click(send)
    await waitFor(() => expect(posted).not.toBeNull())

    const keys = screen.getAllByLabelText(/^Step \d+ body row key$/i) as HTMLInputElement[]
    const emailIndex = keys.findIndex((k) => k.value === 'email')
    fireEvent.change(screen.getAllByLabelText(/^Step \d+ body row value$/i)[emailIndex], { target: { value: 'ann@example.com' } })
    expect(screen.queryByText(/Required body field is empty/)).not.toBeInTheDocument()
    expect(send).not.toHaveAttribute('title')

    posted = null
    fireEvent.click(send)
    await waitFor(() => expect(posted).toEqual({ email: 'ann@example.com', role: 'user' }))
  })

  it('sends the Form rows on Send even when the Raw text was left invalid', async () => {
    let posted: unknown = null
    server.use(
      http.post('https://api.example.com/search', async ({ request }) => {
        posted = await request.json()
        return HttpResponse.json({}, { status: 200 })
      }),
    )
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Search', 'https://api.example.com/search')
    useUIStore.getState().updateScenarioDraft(TAB_ID, (d) => ({
      ...d,
      form: {
        ...d.form,
        steps: d.form.steps.map((step) => ({
          ...step,
          method: 'POST' as const,
          bodyMode: 'form' as const,
          bodyRows: [{ id: 'r1', key: 'keyword', value: 'aspirin', enabled: true }],
          bodyText: '{ half typed',
        })),
      },
    }))
    fireEvent.click(await screen.findByRole('button', { name: /send step 1/i }))
    await waitFor(() => expect(posted).toEqual({ keyword: 'aspirin' }))
  })

  it('keeps a list body in Raw: Form is refused and says why', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Bulk', 'https://api.example.com/bulk')
    clickBodyRawTab()
    fireEvent.change(screen.getByPlaceholderText('{ "code": "SAVE10" }'), { target: { value: '[{"id": 1}]' } })
    const tablist = screen.getByRole('tablist', { name: 'Body input mode' })
    const formTab = within(tablist).getByRole('tab', { name: 'Fields' })
    expect(formTab).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(formTab)
    expect(within(tablist).getByRole('tab', { name: 'Raw' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/Rows can't hold this body/)).toBeInTheDocument()
  })

  it('lets a GET step carry body rows and shows the ignored-body hint icon once a row has a key', () => {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    addCustomStep('Search', 'https://api.example.com/search')
    expect(screen.queryByLabelText('Some servers ignore a GET body')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add Row' }))
    fireEvent.change(screen.getByLabelText(/^Step \d+ body row key$/i), { target: { value: 'keyword' } })
    expect(screen.getByLabelText('Some servers ignore a GET body')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Step \d+ body row key$/i)).toHaveValue('keyword')
  })
})

// UX-env-prod-send-unguarded — a step's Send is a real request, so a write step at a
// production-like environment asks first, like the endpoint Send.
describe('ScenarioSuiteEditView — step Send on a production-like environment', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('asks before sending a POST step, sends nothing on Cancel, and sends once confirmed', async () => {
    const suite = mockScenarioSuites[0] // one POST step to https://api.example.com/coupons/redeem
    let dispatched = 0
    server.use(
      http.get(`${API}/projects/${suite.project_id}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-prod', project_id: suite.project_id, name: 'Production', is_active: true, created_at: '', updated_at: '' }] }),
      ),
      http.post('https://api.example.com/coupons/redeem', () => { dispatched += 1; return HttpResponse.json({ ok: true }, { status: 201 }) }),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-prod' })
    const { queryClient } = renderWithProviders(
      <ScenarioSuiteEditView tabId={suite.id} projectId={suite.project_id} suite={suite} onSaved={vi.fn()} />,
    )
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(suite.project_id))).toBeDefined())

    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))
    const dialog = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
    expect(dialog).toHaveTextContent('This POST request can change real data there.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(dispatched).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: /send step 1/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Send to production' }))
    await waitFor(() => expect(dispatched).toBe(1))
    await waitFor(() => expect(screen.getByText('201')).toBeInTheDocument())
  })
})

// UX-workflow-step-host-frozen — a step saved before endpoint steps stored their path.
describe('ScenarioSuiteEditView — a step with a baked-in host', () => {
  const endpoint = mockEndpoints[0] // GET /users
  const frozenSuite: ScenarioSuite = {
    ...mockScenarioSuites[0],
    steps: [
      {
        ...mockScenarioSuites[0].steps[0],
        endpoint_id: endpoint.id,
        method: endpoint.method,
        url: `https://dev.example.com${endpoint.path}`,
        body: null,
        auth_type: endpoint.auth_type,
      },
    ],
  }
  const convertButton = { name: "Use the environment's Base URL" }

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], base_url: 'https://{{env}}.example.com' }] }),
      ),
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpoint] })),
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-dev', project_id: projectId, name: 'dev', is_active: false, created_at: '', updated_at: '' }] }),
      ),
    )
  })

  function renderFrozen() {
    const rendered = renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={frozenSuite} onSaved={vi.fn()} />,
    )
    openStep() // a saved step opens closed
    return rendered
  }

  it('shows the note, and Save after the click sends the endpoint path', async () => {
    let putBody: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/environments/env-dev/variables`, () =>
        HttpResponse.json({ data: [{ id: 'v1', environment_id: 'env-dev', key: 'env', value: 'dev', created_at: '', updated_at: '' }] }),
      ),
      http.put(`${API}/scenario-suites/:id`, async ({ request }) => {
        putBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: frozenSuite })
      }),
    )
    renderFrozen()
    expect(await screen.findByText('https://dev.example.com')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', convertButton))
    await waitFor(() => expect(screen.queryByRole('button', convertButton)).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(putBody).not.toBeNull())
    const steps = putBody!.steps as Array<Record<string, unknown>>
    expect(steps[0].url).toBe(endpoint.path)
    expect(steps[0].endpoint_id).toBe(endpoint.id)
  })

  it('offers no conversion while the environment variables are still loading', async () => {
    server.use(http.get(`${API}/environments/env-dev/variables`, () => new Promise<never>(() => {})))
    renderFrozen()
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.queryByRole('button', convertButton)).not.toBeInTheDocument()
  })

  it('offers no conversion, and keeps working, when the environment variables fail to load', async () => {
    server.use(http.get(`${API}/environments/env-dev/variables`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })))
    renderFrozen()
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.queryByRole('button', convertButton)).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('Coupon Race')).toBeInTheDocument()
  })
})

// UX-workflow-reorder-keyboard — steps reorder from the keyboard, with step-named announcements.
describe('ScenarioSuiteEditView — keyboard reorder of steps', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    // jsdom lays nothing out, so stack the step cards for dnd-kit's keyboard coordinates: an
    // expanded card is 400px tall, a collapsed one 40px, 8px apart; everything else is empty.
    const cards = () =>
      Array.from(document.querySelectorAll('button[aria-label^="Reorder step"]')).map((h) => h.parentElement!.parentElement!)
    const cardHeight = (card: Element) => (card.querySelector('button[aria-label^="Expand step"]') ? 40 : 400)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const all = cards()
      const index = all.indexOf(this)
      if (index === -1) return { x: 0, y: 0, top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0, toJSON: () => ({}) } as DOMRect
      const top = all.slice(0, index).reduce((sum, card) => sum + cardHeight(card) + 8, 0)
      const height = cardHeight(this)
      return { x: 0, y: top, top, left: 0, width: 500, height, bottom: top + height, right: 500, toJSON: () => ({}) } as DOMRect
    })
    return () => vi.restoreAllMocks()
  })

  function renderWithTwoSteps() {
    renderWithProviders(<ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    fireEvent.click(screen.getByRole('button', { name: /add step/i }))
    const [first, second] = screen.getAllByPlaceholderText('Label')
    fireEvent.change(first, { target: { value: 'Log in' } })
    fireEvent.change(second, { target: { value: 'Race' } })
  }

  const announcement = () => screen.getAllByRole('status').find((el) => el.textContent)?.textContent

  it('offers the built-in dynamic variables in a step field\'s {{ popup', async () => {
    const user = userEvent.setup()
    renderWithTwoSteps()
    fireEvent.click(screen.getAllByRole('button', { name: 'Use custom URL instead' })[0])
    await user.type(screen.getByRole('combobox', { name: 'Step 1 URL' }), '{{{{$g') // userEvent escaping: {{{{ → {{
    expect(await screen.findByRole('option', { name: /\$guid\s*random UUID/ })).toBeInTheDocument()
  })

  it('moves a step down with Space, ArrowDown, Space and announces each move by step name', async () => {
    renderWithTwoSteps()
    const handle = screen.getByRole('button', { name: 'Reorder step 1' })
    handle.focus()

    fireEvent.keyDown(handle, { code: 'Space', key: ' ' })
    await waitFor(() => expect(announcement()).toBe('Picked up Step 1, Log in.'))

    fireEvent.keyDown(document, { code: 'ArrowDown', key: 'ArrowDown' })
    await waitFor(() => expect(announcement()).toBe('Step 1, Log in is over position 2.'))

    fireEvent.keyDown(document, { code: 'Space', key: ' ' })
    await waitFor(() => expect(announcement()).toBe('Step 1, Log in moved to position 2.'))
    expect(screen.getAllByPlaceholderText('Label').map((input) => (input as HTMLInputElement).value)).toEqual(['Race', 'Log in'])
  })

  // Moving down, dnd-kit lines the card's bottom edge up with the next step's; a tall card passing a
  // collapsed one still overlaps its own slot most, so plain rect intersection never let it move.
  it('moves an expanded step past a collapsed one by keyboard', async () => {
    renderWithTwoSteps()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse step 2' }))
    const handle = screen.getByRole('button', { name: 'Reorder step 1' })
    handle.focus()

    fireEvent.keyDown(handle, { code: 'Space', key: ' ' })
    await waitFor(() => expect(announcement()).toBe('Picked up Step 1, Log in.'))
    fireEvent.keyDown(document, { code: 'ArrowDown', key: 'ArrowDown' })
    await waitFor(() => expect(announcement()).toBe('Step 1, Log in is over position 2.'))
    fireEvent.keyDown(document, { code: 'Space', key: ' ' })

    await waitFor(() => expect(announcement()).toBe('Step 1, Log in moved to position 2.'))
    expect(screen.getByRole('button', { name: 'Expand step 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Collapse step 2' })).toBeInTheDocument()
  })

  it('moves a step back up into its own place by keyboard', async () => {
    renderWithTwoSteps()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse step 2' }))
    const handle = screen.getByRole('button', { name: 'Reorder step 1' })
    handle.focus()

    fireEvent.keyDown(handle, { code: 'Space', key: ' ' })
    await waitFor(() => expect(announcement()).toBe('Picked up Step 1, Log in.'))
    fireEvent.keyDown(document, { code: 'ArrowDown', key: 'ArrowDown' })
    await waitFor(() => expect(announcement()).toBe('Step 1, Log in is over position 2.'))
    fireEvent.keyDown(document, { code: 'ArrowUp', key: 'ArrowUp' })
    await waitFor(() => expect(announcement()).toBe('Step 1, Log in is over position 1.'))
    fireEvent.keyDown(document, { code: 'Space', key: ' ' })

    await waitFor(() => expect(announcement()).toBe('Step 1, Log in was dropped in its place.'))
    expect(screen.getAllByPlaceholderText('Label').map((input) => (input as HTMLInputElement).value)[0]).toBe('Log in')
  })

  it('Escape cancels a keyboard move and keeps the order', async () => {
    renderWithTwoSteps()
    const handle = screen.getByRole('button', { name: 'Reorder step 1' })
    handle.focus()

    fireEvent.keyDown(handle, { code: 'Space', key: ' ' })
    await waitFor(() => expect(announcement()).toBe('Picked up Step 1, Log in.'))
    fireEvent.keyDown(document, { code: 'Escape', key: 'Escape' })

    await waitFor(() => expect(announcement()).toBe('Moving Step 1, Log in was cancelled.'))
    expect(screen.getAllByPlaceholderText('Label').map((input) => (input as HTMLInputElement).value)).toEqual(['Log in', 'Race'])
  })
})

describe('ScenarioSuiteEditView — header Save and Ctrl+S', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  function captureSaves() {
    const saves: Array<Record<string, unknown>> = []
    server.use(
      http.put(`${API}/scenario-suites/:suiteId`, async ({ request }) => {
        saves.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ data: mockScenarioSuites[0] })
      }),
    )
    return saves
  }

  function pressSave(init: KeyboardEventInit = { ctrlKey: true }) {
    const event = new KeyboardEvent('keydown', { key: 's', bubbles: true, cancelable: true, ...init })
    document.dispatchEvent(event)
    return event
  }

  it('pins the Save button in a header row next to the title, not in a footer', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={mockScenarioSuites[0]} onSaved={vi.fn()} />,
    )
    const header = screen.getByText('Edit Workflow').parentElement!
    expect(header).toHaveClass('sticky')
    expect(within(header).getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'submit')
  })

  it('Ctrl+S saves the workflow once it has changed', async () => {
    const saves = captureSaves()
    const onSaved = vi.fn()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={mockScenarioSuites[0]} onSaved={onSaved} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Saved with a key' } })
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('unsaved'))

    expect(pressSave().defaultPrevented).toBe(true)

    await waitFor(() => expect(saves).toHaveLength(1))
    expect(saves[0].name).toBe('Saved with a key')
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('Cmd+S saves too', async () => {
    const saves = captureSaves()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={mockScenarioSuites[0]} onSaved={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: 'Renamed' } })
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('unsaved'))
    pressSave({ metaKey: true })
    await waitFor(() => expect(saves).toHaveLength(1))
  })

  it('Ctrl+S on an untouched workflow, or with an empty name, saves nothing but still blocks the browser dialog', async () => {
    const saves = captureSaves()
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={mockScenarioSuites[0]} onSaved={vi.fn()} />,
    )
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('saved'))
    expect(pressSave().defaultPrevented).toBe(true)

    fireEvent.change(screen.getByLabelText('Workflow name'), { target: { value: '   ' } })
    await waitFor(() => expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('unsaved'))
    expect(pressSave().defaultPrevented).toBe(true)

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(saves).toHaveLength(0)
  })

  it('stops listening once the edit view is gone', () => {
    const { unmount } = renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={mockScenarioSuites[0]} onSaved={vi.fn()} />,
    )
    unmount()
    expect(pressSave().defaultPrevented).toBe(false)
  })

  it('names the pause between steps, and drops the "(optional)" tag and the wrong helper sentences', () => {
    renderWithProviders(
      <ScenarioSuiteEditView tabId={TAB_ID} projectId={projectId} suite={mockScenarioSuites[0]} onSaved={vi.fn()} />,
    )
    expect(screen.getByLabelText('Pause between steps (ms)')).toBeInTheDocument()
    expect(screen.getByLabelText('Threads')).toBeInTheDocument()
    expect(screen.getByLabelText('Description')).toBeInTheDocument()
    expect(screen.queryByText(/Delay \(ms\)/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Thread count/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Wait before each thread starts/)).not.toBeInTheDocument()
    // The explanation is no visible sentence: only screen readers get it, as the field's description.
    expect(screen.getByLabelText('Threads')).toHaveAccessibleDescription(/How many requests fire at once/)
    expect(screen.getByText(/How many requests fire at once/)).toHaveClass('sr-only')
    expect(screen.queryByText(/\(optional\)/)).not.toBeInTheDocument()
  })
})

