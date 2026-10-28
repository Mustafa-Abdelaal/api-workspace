import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects, mockEndpoints, mockResources, authAreasHandler, makeAuthArea, makeAuthLogin } from '@/test/handlers'
import { ScenarioStepCard } from './ScenarioStepCard'
import { newStepDraft, type DryRunResult, type StepDraft, type StepFieldTouched, type StepUrlContext } from '@/lib/stepDraft'
import type { ProjectDefaultHeader } from '@/types/project'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

// Body and Assertions each have their own Form/Raw toggle strip — scope by
// tablist name to avoid ambiguous-match errors ("Form"/"Raw" exist twice).
function bodyModeTab(name: 'Form' | 'Raw') {
  return within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name })
}

function assertionsModeTab(name: 'Form' | 'Raw') {
  return within(screen.getByRole('tablist', { name: 'Assertions input mode' })).getByRole('tab', { name })
}

function baseStep(overrides: Partial<StepDraft> = {}): StepDraft {
  return {
    ...newStepDraft(),
    key: 'step-1',
    mode: 'custom',
    label: 'Register',
    method: 'POST',
    url: 'https://api.example.com/register',
    ...overrides,
  }
}

function renderCard(overrides: {
  step?: Partial<StepDraft>
  index?: number
  isPending?: boolean
  isCollapsed?: boolean
  dryRun?: DryRunResult
  touched?: StepFieldTouched
  noExampleHint?: boolean
  projectDefaultHeaders?: ProjectDefaultHeader[]
  urlContext?: StepUrlContext
  environmentBases?: string[]
  onToggleCollapse?: () => void
  onRemove?: () => void
  onUpdate?: (patch: Partial<StepDraft>) => void
  onTouchField?: (field: keyof StepFieldTouched) => void
  onDismissDetached?: () => void
  isDismissingDetached?: boolean
} = {}) {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  return renderWithProviders(
    <ScenarioStepCard
      step={baseStep(overrides.step)}
      index={overrides.index ?? 0}
      projectId={projectId}
      isPending={overrides.isPending ?? false}
      isCollapsed={overrides.isCollapsed ?? false}
      dryRun={overrides.dryRun}
      touched={overrides.touched}
      noExampleHint={overrides.noExampleHint ?? false}
      headerSuggestions={[]}
      extractTargets={[]}
      projectDefaultHeaders={overrides.projectDefaultHeaders ?? []}
      suiteThreadCount="1"
      suiteDelayMs="0"
      urlContext={overrides.urlContext ?? { projectBaseUrl: '', scopes: [] }}
      environmentBases={overrides.environmentBases ?? []}
      onToggleCollapse={overrides.onToggleCollapse ?? vi.fn()}
      onUpdate={overrides.onUpdate ?? vi.fn()}
      onRemove={overrides.onRemove ?? vi.fn()}
      onToggleMode={vi.fn()}
      onEndpointSelect={vi.fn()}
      onDryRun={vi.fn()}
      onTouchField={overrides.onTouchField ?? vi.fn()}
      onDismissDetached={overrides.onDismissDetached}
      isDismissingDetached={overrides.isDismissingDetached}
    />,
  )
}

describe('ScenarioStepCard — a step bound to a local-only endpoint (ADR 037 §6.3)', () => {
  it('labels the step and the picker for a member who can\'t open the endpoint', async () => {
    renderCard({ step: { mode: 'endpoint', endpointId: 'ep-someone-elses', endpointPrivateTo: 'Alice', url: '/v1/branches' } })
    expect(screen.getByText('Private to Alice, removed when their local environment expires.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Search endpoints' })).toHaveValue('Private to Alice'))
  })

  it('labels a local-only endpoint as private in the picker\'s options', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-mine', path: '/v1/branches', is_local: true }] }),
      ),
    )
    renderCard({ step: { mode: 'endpoint', endpointId: null } })
    const input = screen.getByRole('combobox', { name: 'Search endpoints' })
    await waitFor(() => expect(input).not.toBeDisabled())
    fireEvent.focus(input)
    expect(await screen.findByText('Private to you, removed when your local environment expires')).toBeInTheDocument()
  })

  it('shows no label for a step bound to a shared endpoint', () => {
    renderCard({ step: { mode: 'endpoint', endpointId: 'ep-1', endpointPrivateTo: null } })
    expect(screen.queryByText(/removed when their local environment expires/)).not.toBeInTheDocument()
  })
})

describe('ScenarioStepCard — a step sync detached from its deleted endpoint (ADR 037 §6.4)', () => {
  it('says the endpoint was deleted and dismisses the note', async () => {
    const onDismissDetached = vi.fn()
    const user = userEvent.setup()
    renderCard({ index: 1, step: { detachedFrom: 'DELETE /v1/reasons/:id' }, onDismissDetached })

    expect(screen.getByText(/was deleted by sync\. This step now sends its own request\./)).toBeInTheDocument()
    expect(screen.getByText('DELETE /v1/reasons/:id')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Dismiss the note on step 2' }))
    expect(onDismissDetached).toHaveBeenCalledOnce()
  })

  it('disables Dismiss while the dismissal is saving, and offers none on an unsaved step', () => {
    const { unmount } = renderCard({ step: { detachedFrom: 'DELETE /v1/reasons/:id' }, onDismissDetached: vi.fn(), isDismissingDetached: true })
    expect(screen.getByRole('button', { name: 'Dismiss the note on step 1' })).toBeDisabled()
    unmount()

    renderCard({ step: { detachedFrom: 'DELETE /v1/reasons/:id' } })
    expect(screen.getByText(/was deleted by sync/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Dismiss the note/ })).not.toBeInTheDocument()
  })

  it('keeps a one-line marker naming who dismissed the note', () => {
    renderCard({ step: { detachedFrom: 'DELETE /v1/reasons/:id', detachedDismissedBy: 'Olivia', detachedDismissedAt: '2026-10-18T10:00:00.000000Z' } })

    expect(screen.getByText(/Detached from/)).toHaveTextContent('Detached from DELETE /v1/reasons/:id, deleted by sync · note dismissed by Olivia')
    expect(screen.queryByText(/This step now sends its own request/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Dismiss the note/ })).not.toBeInTheDocument()
  })

  it('shows nothing for a step that was never detached', () => {
    renderCard()
    expect(screen.queryByText(/deleted by sync/)).not.toBeInTheDocument()
  })
})

describe('ScenarioStepCard — expanded (default)', () => {
  it('renders the full editable field set', () => {
    renderCard()
    expect(screen.getByPlaceholderText('Label')).toBeInTheDocument()
    expect(screen.getByText('Auth')).toBeInTheDocument()
    expect(screen.getByText('Headers (optional)')).toBeInTheDocument()
    expect(screen.getByText('Body (optional)')).toBeInTheDocument()
    expect(screen.getByText('Assertions (optional)')).toBeInTheDocument()
    expect(screen.getByText('Extract Variables (optional)')).toBeInTheDocument()
  })

  it('renders the drag handle as a focusable button with an accessible label (UX-workflow-reorder-keyboard)', () => {
    renderCard()
    const handle = screen.getByRole('button', { name: 'Reorder step 1' })
    expect(handle.tagName).toBe('BUTTON')
    expect(handle).toHaveAttribute('type', 'button')
  })

  // jsdom has no layout, so this pins the classes that do it: Headers and Body stack unless the
  // card's own width reaches the @2xl container size (UX-workflow-editor-narrow-collapse).
  it('stacks Headers above Body unless the card is wide, without letting either column overflow', () => {
    const { container } = renderCard()
    expect(container.firstElementChild).toHaveClass('@container')
    const headersColumn = screen.getByText('Headers (optional)').parentElement!
    const bodyColumn = screen.getByText('Body (optional)').closest('div.flex-col')!
    expect(headersColumn.parentElement).toBe(bodyColumn.parentElement)
    expect(headersColumn.parentElement).toHaveClass('flex-col', '@2xl:flex-row')
    expect(headersColumn).toHaveClass('min-w-0')
    expect(bodyColumn).toHaveClass('min-w-0')
  })

  it('renders a collapse toggle that calls onToggleCollapse', async () => {
    const user = userEvent.setup()
    const onToggleCollapse = vi.fn()
    renderCard({ onToggleCollapse })
    await user.click(screen.getByRole('button', { name: 'Collapse step 1' }))
    expect(onToggleCollapse).toHaveBeenCalledTimes(1)
  })

  it('disables the Send button when the step URL is blank', () => {
    renderCard({ step: { url: '' } })
    expect(screen.getByRole('button', { name: /send step 1/i })).toBeDisabled()
  })

  it('calls onRemove when the Remove button is clicked', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    renderCard({ onRemove })
    await user.click(screen.getByRole('button', { name: /remove step 1/i }))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('shows the dry run result inline when one exists', () => {
    renderCard({ dryRun: { status: 'done', responseStatus: 200, durationMs: 12, bodyPreview: '{}' } })
    expect(screen.getByRole('status')).toHaveTextContent('200')
  })
})

function mockProjectDefaultHeader(overrides: Partial<ProjectDefaultHeader> = {}): ProjectDefaultHeader {
  return {
    id: 'pdh-1',
    project_id: projectId,
    key: 'Content-Type',
    value: 'application/json',
    order: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

describe('ScenarioStepCard — project default headers visibility (Finding F-02)', () => {
  it('renders a read-only "proj" row for a project default header not overridden by the step', () => {
    renderCard({ projectDefaultHeaders: [mockProjectDefaultHeader()] })
    expect(screen.getByTitle('Content-Type')).toBeInTheDocument()
    expect(screen.getByTitle('application/json')).toBeInTheDocument()
    expect(screen.getByTitle('Inherited from project')).toHaveTextContent('proj')
  })

  it('hides a project default header whose key the step already overrides', () => {
    renderCard({
      projectDefaultHeaders: [mockProjectDefaultHeader()],
      step: { headers: [{ id: 'h-1', key: 'Content-Type', value: 'text/plain' }] },
    })
    expect(screen.queryByTitle('Inherited from project')).not.toBeInTheDocument()
  })

  it('renders no project-default rows when none are configured', () => {
    renderCard()
    expect(screen.queryByTitle('Inherited from project')).not.toBeInTheDocument()
  })

  // Phase 6.2 P0-2/P1-3: shares `getVisibleProjectDefaultHeaders` with `HeadersEditor.tsx`.
  it('renders a project default header only once when the project has two rows differing only by key case', () => {
    renderCard({
      projectDefaultHeaders: [
        mockProjectDefaultHeader({ id: 'pdh-1', key: 'Content-Type' }),
        mockProjectDefaultHeader({ id: 'pdh-2', key: 'content-type' }),
      ],
    })
    expect(screen.getAllByTitle('Content-Type')).toHaveLength(1)
  })
})

describe('ScenarioStepCard — Body Form/Raw toggle (Form-First Input Principle)', () => {
  it('defaults to Form mode with no JSON textarea visible', () => {
    renderCard()
    expect(bodyModeTab('Form')).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByLabelText('Request body')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Row' })).toBeInTheDocument()
  })

  it('switching to Raw mode reveals the JSON textarea seeded from the form rows', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({
      onUpdate,
      step: { bodyRows: [{ id: 'r1', key: 'code', value: 'SAVE10', enabled: true }] },
    })
    await user.click(bodyModeTab('Raw'))
    expect(onUpdate).toHaveBeenCalledWith({ bodyMode: 'raw', bodyText: JSON.stringify({ code: 'SAVE10' }, null, 2) })
  })

  it('switching back to Form mode preserves existing rows instead of re-parsing bodyText', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({
      onUpdate,
      step: {
        bodyMode: 'raw',
        bodyRows: [{ id: 'r1', key: 'code', value: 'SAVE10', enabled: true }],
        bodyText: JSON.stringify({ code: 'SAVE10' }, null, 2),
      },
    })
    await user.click(bodyModeTab('Form'))
    expect(onUpdate).toHaveBeenCalledWith({
      bodyMode: 'form',
      bodyRows: [{ id: 'r1', key: 'code', value: 'SAVE10', enabled: true }],
    })
  })

  it('switching back to Form re-reads text that was edited in Raw (UX-step-rawform-reread)', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({
      onUpdate,
      step: {
        bodyMode: 'raw',
        bodyRows: [{ id: 'r1', key: 'code', value: 'SAVE10', enabled: true }],
        bodyText: '{"code":"SAVE20","qty":3}',
      },
    })
    await user.click(bodyModeTab('Form'))
    const patch = onUpdate.mock.calls[0][0]
    expect(patch.bodyMode).toBe('form')
    expect(patch.bodyRows).toMatchObject([
      { key: 'code', value: 'SAVE20' },
      { key: 'qty', value: '3', literal: true },
    ])
  })
})

describe('ScenarioStepCard — Assertions Form/Raw toggle (Form-First Input Principle)', () => {
  it('defaults to Form mode with no JSON textarea visible, and a status rule row can be added', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({ onUpdate })
    expect(assertionsModeTab('Form')).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByPlaceholderText(/perThread/)).not.toBeInTheDocument()

    await user.click(screen.getAllByRole('button', { name: 'Add rule' })[0])
    expect(onUpdate).toHaveBeenCalledWith({
      perThreadRows: [expect.objectContaining({ type: 'status', operator: 'eq' })],
      // A freshly-added rule has no "expected" value yet, so it doesn't serialize to a rule.
      assertionsText: '',
    })
  })

  it('switching to Raw mode reveals the JSON textarea seeded from the form rows', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({
      onUpdate,
      step: {
        perThreadRows: [{ id: 'r1', type: 'status', operator: 'eq', path: '', expected: '201', resourceId: '' }],
      },
    })
    await user.click(assertionsModeTab('Raw'))
    expect(onUpdate).toHaveBeenCalledWith({
      assertionsMode: 'raw',
      assertionsText: JSON.stringify({ perThread: [{ type: 'status', operator: 'eq', expected: 201 }] }, null, 2),
    })
  })

  it('switching back to Form mode preserves existing rows instead of re-parsing assertionsText', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({
      onUpdate,
      step: {
        assertionsMode: 'raw',
        perThreadRows: [{ id: 'r1', type: 'status', operator: 'eq', path: '', expected: '201', resourceId: '' }],
        assertionsText: '{"perThread":[{"type":"status","operator":"eq","expected":201}]}',
      },
    })
    await user.click(assertionsModeTab('Form'))
    expect(onUpdate).toHaveBeenCalledWith({ assertionsMode: 'form' })
  })

  it('Raw mode reads the JSON back as Each thread / Whole batch rules, so the batch half is never hidden (WF-05)', () => {
    renderCard({
      step: {
        assertionsMode: 'raw',
        threadCountOverride: '5',
        assertionsText: JSON.stringify({
          perThread: [{ type: 'status', operator: 'eq', expected: 200 }],
          batch: [{ type: 'statusDistribution', rules: [{ status: 200, count: { operator: 'eq', expected: 1 } }] }],
        }),
      },
    })
    expect(screen.getByText('Each thread must:').parentElement).toHaveTextContent(
      'Each thread must: status is 200 · Whole batch must: exactly 1 response with status 200',
    )
    expect(screen.queryByText(/nothing checks how many/i)).not.toBeInTheDocument()
  })

  it('warns in Raw mode when a multi-thread step has no Whole batch rule', () => {
    renderCard({
      step: {
        assertionsMode: 'raw',
        threadCountOverride: '5',
        assertionsText: JSON.stringify({ perThread: [{ type: 'status', operator: 'eq', expected: 200 }] }),
      },
    })
    expect(screen.getByText(/nothing checks how many of the 5 threads may succeed/i)).toBeInTheDocument()
  })

  it('shows no rule summary while the Raw JSON is invalid', () => {
    renderCard({ step: { assertionsMode: 'raw', assertionsText: '{ not json' } })
    expect(screen.queryByText('Each thread must:')).not.toBeInTheDocument()
  })
})

describe('ScenarioStepCard — Body live validation (Finding 12, Raw mode)', () => {
  it('shows no inline body error before the field has been blurred', () => {
    renderCard({ step: { bodyMode: 'raw', bodyText: '{invalid json' } })
    expect(screen.queryByText('Invalid JSON — body must be a JSON object.')).not.toBeInTheDocument()
  })

  it('shows an inline body error once touched with invalid JSON', () => {
    renderCard({ step: { bodyMode: 'raw', bodyText: '{invalid json' }, touched: { assertions: false, body: true } })
    expect(screen.getByText('Invalid JSON — body must be a JSON object.')).toBeInTheDocument()
  })

  it('clears the inline body error once the JSON is corrected after touch', () => {
    renderCard({ step: { bodyMode: 'raw', bodyText: '{"ok": true}' }, touched: { assertions: false, body: true } })
    expect(screen.queryByText('Invalid JSON — body must be a JSON object.')).not.toBeInTheDocument()
  })

  it('calls onTouchField("body") when the Body field is blurred', async () => {
    const user = userEvent.setup()
    const onTouchField = vi.fn()
    renderCard({ onTouchField, step: { bodyMode: 'raw' } })
    await user.click(screen.getByLabelText('Request body'))
    await user.tab()
    expect(onTouchField).toHaveBeenCalledWith('body')
  })
})

describe('ScenarioStepCard — no-example hint (Finding 15)', () => {
  it('renders no hint by default', () => {
    renderCard()
    expect(screen.queryByText('No saved example to prefill from.')).not.toBeInTheDocument()
  })

  it('renders a hint when the selected endpoint has no saved example', () => {
    renderCard({ noExampleHint: true })
    expect(screen.getByText('No saved example to prefill from.')).toBeInTheDocument()
  })
})

describe('ScenarioStepCard — extract suggestion chips (Finding 6)', () => {
  it('renders no suggestion chips when no dry run has happened yet', () => {
    renderCard()
    expect(screen.queryByText('Insert from last run:')).not.toBeInTheDocument()
  })

  it('renders no suggestion chips when the dry run errored', () => {
    renderCard({ dryRun: { status: 'error', error: 'Network Error' } })
    expect(screen.queryByText('Insert from last run:')).not.toBeInTheDocument()
  })

  it('renders no suggestion chips when the response body is not valid JSON', () => {
    renderCard({
      dryRun: { status: 'done', responseStatus: 200, durationMs: 5, bodyPreview: 'ok', responseBody: 'ok' },
    })
    expect(screen.queryByText('Insert from last run:')).not.toBeInTheDocument()
  })

  it('renders a suggestion chip per flattened jsonPath in a successful JSON dry run', () => {
    renderCard({
      dryRun: {
        status: 'done',
        responseStatus: 200,
        durationMs: 5,
        bodyPreview: '{"data":{"token":"abc"}}',
        responseBody: '{"data":{"token":"abc"}}',
      },
    })
    expect(screen.getByText('Insert from last run:')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'data.token' })).toBeInTheDocument()
  })

  it('appends a workflow-local extract rule to onUpdate when a suggestion chip is clicked', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({
      onUpdate,
      dryRun: {
        status: 'done',
        responseStatus: 200,
        durationMs: 5,
        bodyPreview: '{"data":{"token":"abc"}}',
        responseBody: '{"data":{"token":"abc"}}',
      },
    })
    await user.click(screen.getByRole('button', { name: 'data.token' }))
    expect(onUpdate).toHaveBeenCalledWith({
      extract: [expect.objectContaining({ jsonPath: 'data.token', variableKey: 'token', scope: 'workflow' })],
    })
  })
})

describe('ScenarioStepCard — step auth (Finding 11)', () => {
  it('defaults to No Auth active when the step has no auth configured', () => {
    renderCard()
    expect(screen.getByRole('button', { name: 'No Auth' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Bearer token')).not.toBeInTheDocument()
  })

  it('shows the bearer token field when the step has a bearer auth snapshot', () => {
    renderCard({ step: { authType: 'bearer', authConfig: { type: 'bearer', token: '{{authToken}}' } } })
    expect(screen.getByLabelText('Bearer token')).toHaveValue('{{authToken}}')
  })

  it('calls onUpdate with authType/authConfig when switching auth type', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({ onUpdate })
    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))
    expect(onUpdate).toHaveBeenCalledWith({ authType: 'bearer', authConfig: { type: 'bearer' } })
  })
})

describe('ScenarioStepCard — concurrency override disclosure (Finding F-03)', () => {
  it('starts collapsed and hides the Threads/Delay ms inputs for a plain step', () => {
    renderCard()
    expect(screen.getByRole('button', { name: 'Concurrency override (opt.)' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Threads (opt.)')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Delay ms (opt.)')).not.toBeInTheDocument()
  })

  it('starts expanded when the step already has a thread count override', () => {
    renderCard({ step: { threadCountOverride: '50' } })
    expect(screen.getByLabelText('Threads (opt.)')).toHaveValue(50)
  })

  it('starts expanded when the step already has a delay override', () => {
    renderCard({ step: { delayMsOverride: '250' } })
    expect(screen.getByLabelText('Delay ms (opt.)')).toHaveValue(250)
  })

  it('shows how many threads the step fires in its collapsed header, marking an override', () => {
    const { unmount } = renderCard({ isCollapsed: true })
    expect(screen.getByTitle('Uses the workflow-wide thread count')).toHaveTextContent(/^\d+ threads?$/)
    unmount()

    renderCard({ isCollapsed: true, step: { threadCountOverride: '50' } })
    // The override reads in words, not only weight or a hover title (A11Y-07).
    expect(screen.getByText('50 threads (own)')).toHaveClass('font-semibold')
  })

  it('reveals the inputs on click', async () => {
    const user = userEvent.setup()
    renderCard()
    await user.click(screen.getByRole('button', { name: 'Concurrency override (opt.)' }))
    expect(screen.getByLabelText('Threads (opt.)')).toBeInTheDocument()
    expect(screen.getByLabelText('Delay ms (opt.)')).toBeInTheDocument()
  })
})

describe('ScenarioStepCard — non-blocking step flag (Phase 6.2 P1-11)', () => {
  it('defaults to an unchecked "Continue on failure" checkbox (step blocks by default)', () => {
    renderCard()
    expect(screen.getByRole('checkbox', { name: /continue on failure/i })).not.toBeChecked()
  })

  it('renders checked when the step is already non-blocking', () => {
    renderCard({ step: { blocking: false } })
    expect(screen.getByRole('checkbox', { name: /continue on failure/i })).toBeChecked()
  })

  it('calls onUpdate with blocking: false when unchecked', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({ onUpdate })
    await user.click(screen.getByRole('checkbox', { name: /continue on failure/i }))
    expect(onUpdate).toHaveBeenCalledWith({ blocking: false })
  })

  it('clicking the label toggles the same as clicking the checkbox', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({ onUpdate })
    await user.click(screen.getByText(/continue on failure/i))
    expect(onUpdate).toHaveBeenCalledWith({ blocking: false })
  })
})

describe('ScenarioStepCard — Skip in runs (UX-workflow-postman-runner-parity)', () => {
  it('is off for a step that runs, and turning it on skips the step', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({ onUpdate })
    const checkbox = screen.getByRole('checkbox', { name: /skip in runs/i })
    expect(checkbox).not.toBeChecked()
    await user.click(checkbox)
    expect(onUpdate).toHaveBeenCalledWith({ enabled: false })
  })

  it('shows a skipped step as checked, and as skipped in its collapsed header', () => {
    const { unmount } = renderCard({ step: { enabled: false } })
    expect(screen.getByRole('checkbox', { name: /skip in runs/i })).toBeChecked()
    unmount()

    renderCard({ isCollapsed: true, step: { enabled: false } })
    expect(screen.getByText('skipped')).toBeInTheDocument()
  })
})

describe('ScenarioStepCard — Matches-schema assertion nudge (Phase 6.2 P2-9)', () => {
  // A bare Resource at the response root.
  const resourceLinkedEndpoint = { ...mockEndpoints[0], resource_id: mockResources[0].id, response_wrapped: false }

  it('shows a nudge naming the linked Resource when the bound endpoint has one', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [resourceLinkedEndpoint] })),
    )
    renderCard({ step: { mode: 'endpoint', endpointId: resourceLinkedEndpoint.id } })
    expect(
      await screen.findByText(/This endpoint has a linked/),
    ).toBeInTheDocument()
    expect(screen.getByText(mockResources[0].name)).toBeInTheDocument()
  })

  it('says Matches-schema follows the response shape when the Resource is returned under data', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [{ ...resourceLinkedEndpoint, response_wrapped: true }] })),
    )
    renderCard({ step: { mode: 'endpoint', endpointId: resourceLinkedEndpoint.id } })

    expect(await screen.findByText(/it checks the response as the endpoint returns it/)).toBeInTheDocument()
  })

  it('shows no nudge when the bound endpoint has no linked Resource', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [mockEndpoints[0]] })),
    )
    renderCard({ step: { mode: 'endpoint', endpointId: mockEndpoints[0].id } })
    await screen.findByText('Assertions (optional)')
    expect(screen.queryByText(/This endpoint has a linked/)).not.toBeInTheDocument()
  })

  it('shows no nudge for a custom (non-endpoint-bound) step', () => {
    renderCard({ step: { mode: 'custom', endpointId: null } })
    expect(screen.queryByText(/This endpoint has a linked/)).not.toBeInTheDocument()
  })
})

describe('ScenarioStepCard — step differs from current endpoint config (Phase 6.2 P2-11)', () => {
  const boundEndpoint = mockEndpoints[0] // method: 'GET', path: '/users', auth_type: 'bearer'

  function stepMatchingEndpoint(overrides: Partial<StepDraft> = {}): Partial<StepDraft> {
    return {
      mode: 'endpoint',
      endpointId: boundEndpoint.id,
      method: boundEndpoint.method,
      url: boundEndpoint.path,
      authType: boundEndpoint.auth_type,
      ...overrides,
    }
  }

  it('shows no indicator when the step matches the bound endpoint\'s current config', async () => {
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [boundEndpoint] })))
    renderCard({ step: stepMatchingEndpoint() })
    await screen.findByText('Assertions (optional)')
    expect(screen.queryByText('Step differs from current endpoint config')).not.toBeInTheDocument()
  })

  it('shows an indicator when the bound endpoint\'s method has since changed', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...boundEndpoint, method: 'POST' }] }),
      ),
    )
    renderCard({ step: stepMatchingEndpoint() })
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.getByTitle(/method/)).toBeInTheDocument()
  })

  it('shows an indicator when the bound endpoint\'s path has since changed', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...boundEndpoint, path: '/accounts' }] }),
      ),
    )
    renderCard({ step: stepMatchingEndpoint() })
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.getByTitle(/URL/)).toBeInTheDocument()
  })

  it('shows an indicator when the bound endpoint\'s auth type has since changed', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...boundEndpoint, auth_type: 'none' }] }),
      ),
    )
    renderCard({ step: stepMatchingEndpoint() })
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.getByTitle(/auth/)).toBeInTheDocument()
  })

  it('shows no indicator for a custom (non-endpoint-bound) step', () => {
    renderCard({ step: { mode: 'custom', endpointId: null } })
    expect(screen.queryByText('Step differs from current endpoint config')).not.toBeInTheDocument()
  })

  it('shows no indicator when the bound endpoint no longer exists', async () => {
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [] })))
    renderCard({ step: stepMatchingEndpoint({ endpointId: 'deleted-endpoint' }) })
    await screen.findByText('Assertions (optional)')
    expect(screen.queryByText('Step differs from current endpoint config')).not.toBeInTheDocument()
  })

  // UX-workflow-step-host-frozen — a step picked before endpoint steps stored their path.
  it('offers to drop a host baked into the step and stores the endpoint path instead', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [boundEndpoint] })))
    renderCard({
      step: stepMatchingEndpoint({ url: `https://dev.example.com${boundEndpoint.path}` }),
      environmentBases: ['https://dev.example.com', 'https://staging.example.com'],
      onUpdate,
    })
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.getByText('https://dev.example.com')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: "Use the environment's Base URL" }))
    expect(onUpdate).toHaveBeenCalledWith({ url: boundEndpoint.path })
    expect(screen.getByRole('button', { name: /use custom url instead/i })).toHaveFocus()
  })

  it('offers no conversion when the host is not any environment\'s Base URL', async () => {
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [boundEndpoint] })))
    renderCard({
      step: stepMatchingEndpoint({ url: `https://elsewhere.example.com${boundEndpoint.path}` }),
      environmentBases: ['https://dev.example.com'],
    })
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: "Use the environment's Base URL" })).not.toBeInTheDocument()
  })

  it('shows a path-only step resolved against the viewer\'s environment Base URL', async () => {
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [boundEndpoint] })))
    renderCard({ step: stepMatchingEndpoint(), urlContext: { projectBaseUrl: 'https://staging.example.com', scopes: [] } })
    expect(await screen.findByText(`GET https://staging.example.com${boundEndpoint.path}`)).toBeInTheDocument()
    expect(screen.queryByText('Step differs from current endpoint config')).not.toBeInTheDocument()
  })

  it('shows the collapsed-summary indicator when a divergence exists', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...boundEndpoint, method: 'POST' }] }),
      ),
    )
    renderCard({ isCollapsed: true, step: stepMatchingEndpoint() })
    expect(await screen.findByTitle(/Step differs from current endpoint config/)).toBeInTheDocument()
  })
})

describe('ScenarioStepCard — collapsed', () => {
  it('hides the editable field set and shows a one-line summary', () => {
    renderCard({ isCollapsed: true })
    expect(screen.queryByPlaceholderText('Label')).not.toBeInTheDocument()
    expect(screen.queryByText('Auth')).not.toBeInTheDocument()
    expect(screen.queryByText('Headers (optional)')).not.toBeInTheDocument()
    expect(screen.queryByText('Assertions (JSON, optional)')).not.toBeInTheDocument()
    expect(screen.getByText('POST')).toBeInTheDocument()
    expect(screen.getByText('Register')).toBeInTheDocument()
    expect(screen.getByText('https://api.example.com/register')).toBeInTheDocument()
  })

  it('falls back to a placeholder label when the step has none', () => {
    renderCard({ isCollapsed: true, step: { label: '' } })
    expect(screen.getByText('(untitled step)')).toBeInTheDocument()
  })

  it('still renders the Send and Remove buttons', () => {
    renderCard({ isCollapsed: true })
    expect(screen.getByRole('button', { name: /send step 1/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /remove step 1/i })).toBeInTheDocument()
  })

  it('renders an expand toggle that calls onToggleCollapse', async () => {
    const user = userEvent.setup()
    const onToggleCollapse = vi.fn()
    renderCard({ isCollapsed: true, onToggleCollapse })
    await user.click(screen.getByRole('button', { name: 'Expand step 1' }))
    expect(onToggleCollapse).toHaveBeenCalledTimes(1)
  })

  it('omits the URL from the summary line when the step has no URL', () => {
    renderCard({ isCollapsed: true, step: { url: '' } })
    expect(screen.queryByText('https://api.example.com/register')).not.toBeInTheDocument()
  })

  it('hides the dry run result even when one exists', () => {
    renderCard({
      isCollapsed: true,
      dryRun: { status: 'done', responseStatus: 200, durationMs: 12, bodyPreview: '{}' },
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('ScenarioStepCard — Run as (ADR 039 §7)', () => {
  const sellerAndBuyer = () => [
    makeAuthArea(projectId, {
      logins: [
        makeAuthLogin(projectId, { id: 'login-seller', name: 'Seller' }),
        makeAuthLogin(projectId, { id: 'login-buyer', name: 'Buyer', position: 1 }),
      ],
    }),
  ]

  it('offers the picker on an Inherit step once the project has several logins, and saves the pick on the step', async () => {
    server.use(authAreasHandler(projectId, sellerAndBuyer()))
    const onUpdate = vi.fn()
    const user = userEvent.setup()
    renderCard({ step: { authType: 'inherit' }, onUpdate })

    await user.click(await screen.findByRole('combobox', { name: 'Run as' }))
    await user.click(await screen.findByRole('option', { name: 'Buyer' }))
    expect(onUpdate).toHaveBeenCalledWith({ authLoginId: 'login-buyer' })
  })

  it('says the step runs as the picked login', async () => {
    server.use(authAreasHandler(projectId, sellerAndBuyer()))
    renderCard({ step: { authType: 'inherit', authLoginId: 'login-buyer' } })

    expect(await screen.findByText(/Runs as/)).toHaveTextContent('Runs as Everything else · Buyer')
  })

  it('has no picker on a step with its own auth, only a hint, and nothing with a single login', async () => {
    server.use(authAreasHandler(projectId, sellerAndBuyer()))
    const own = renderCard({ step: { authType: 'bearer', authConfig: { type: 'bearer' } } })
    expect(await screen.findByText('Set Auth to Inherit from Project to pick which login this step runs as.')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Run as' })).not.toBeInTheDocument()
    own.unmount()

    server.use(authAreasHandler(projectId, [makeAuthArea(projectId)]))
    renderCard({ step: { authType: 'inherit' } })
    await screen.findByText(/Uses the project's default auth configuration/)
    expect(screen.queryByRole('combobox', { name: 'Run as' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Set Auth to Inherit from Project to pick/)).not.toBeInTheDocument()
  })

  it('tags a collapsed step with the login it runs as', async () => {
    server.use(authAreasHandler(projectId, sellerAndBuyer()))
    renderCard({ isCollapsed: true, step: { authType: 'inherit', authLoginId: 'login-buyer' } })
    expect(await screen.findByText('as Buyer')).toBeInTheDocument()
  })

  it('tags a collapsed step with no pick, or whose login is gone, with nothing', async () => {
    server.use(authAreasHandler(projectId, sellerAndBuyer()))
    const none = renderCard({ isCollapsed: true, step: { authType: 'inherit', authLoginId: null } })
    await screen.findByText('(untitled step)').catch(() => undefined)
    expect(screen.queryByText(/^as /)).not.toBeInTheDocument()
    none.unmount()
    renderCard({ isCollapsed: true, step: { authType: 'inherit', authLoginId: 'login-deleted' } })
    await screen.findByText('Register')
    expect(screen.queryByText(/^as /)).not.toBeInTheDocument()
  })
})
