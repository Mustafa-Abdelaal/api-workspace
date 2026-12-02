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

// Body (Fields/Raw) and Assertions (Form/Raw) each have their own toggle strip — scope by
// tablist name to avoid ambiguous-match errors ("Raw" exists twice).
function bodyModeTab(name: 'Fields' | 'Raw') {
  return within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name })
}

function assertionsModeTab(name: 'Form' | 'Raw') {
  return within(screen.getByRole('tablist', { name: 'Assertions input mode' })).getByRole('tab', { name })
}

// An open step shows one section at a time (Request is the one it opens on).
async function openSection(name: 'Request' | 'Checks' | 'Extract' | 'Options') {
  await userEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }))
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
      // The card hands its step's key (or the step) to the keyed handlers; the tests' spies take
      // what each action carries.
      onToggleCollapse={() => overrides.onToggleCollapse?.()}
      onUpdate={(_key, patch) => overrides.onUpdate?.(patch)}
      onRemove={() => overrides.onRemove?.()}
      onDuplicate={vi.fn()}
      onToggleMode={vi.fn()}
      onEndpointSelect={vi.fn()}
      onDryRun={vi.fn()}
      onTouchField={(_key, field) => overrides.onTouchField?.(field)}
      onDismissDetached={overrides.onDismissDetached ? () => overrides.onDismissDetached?.() : undefined}
      isDismissingDetached={overrides.isDismissingDetached}
    />,
  )
}

describe('ScenarioStepCard — a step bound to a local-only endpoint (ADR 037 §6.3)', () => {
  it('labels the step and the picker for a member who can\'t open the endpoint', async () => {
    renderCard({ step: { mode: 'endpoint', endpointId: 'ep-someone-elses', endpointPrivateTo: 'Alice', url: '/v1/branches' } })
    expect(screen.getByText('Private to Alice, removed when their local environment expires.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('combobox', { name: /^Step \d+ search endpoints$/i })).toHaveValue('Private to Alice'))
  })

  it('labels a local-only endpoint as private in the picker\'s options', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...mockEndpoints[0], id: 'ep-mine', path: '/v1/branches', is_local: true }] }),
      ),
    )
    renderCard({ step: { mode: 'endpoint', endpointId: null } })
    const input = screen.getByRole('combobox', { name: /^Step \d+ search endpoints$/i })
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
  it('renders the full editable field set, one section at a time behind small tabs', async () => {
    renderCard()
    expect(screen.getByPlaceholderText('Label')).toBeInTheDocument()
    const tabs = within(screen.getByRole('tablist', { name: 'Step 1 sections' })).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Request', 'Checks', 'Extract', 'Options'])
    // Request is open: its fields show, the other sections' do not.
    expect(screen.getByRole('tab', { name: 'Request' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Auth')).toBeInTheDocument()
    expect(screen.getByText('Headers')).toBeInTheDocument()
    expect(screen.getByText('Body')).toBeInTheDocument()
    expect(screen.queryByText('Assertions')).not.toBeInTheDocument()
    expect(screen.queryByText('Extract Variables')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /continue on failure/i })).not.toBeInTheDocument()

    await openSection('Checks')
    expect(screen.getByText('Assertions')).toBeInTheDocument()
    expect(screen.queryByText('Headers')).not.toBeInTheDocument()
    await openSection('Extract')
    expect(screen.getByText('Extract Variables')).toBeInTheDocument()
    await openSection('Options')
    expect(screen.getByRole('checkbox', { name: /continue on failure/i })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /^skip$/i })).toBeInTheDocument()
    expect(screen.getByLabelText('Step threads')).toBeInTheDocument()
  })

  it('moves between the section tabs with the arrow keys and opens one with Enter', async () => {
    const user = userEvent.setup()
    renderCard()
    screen.getByRole('tab', { name: 'Request' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: /^Checks/ })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('tab', { name: /^Checks/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', screen.getByRole('tab', { name: /^Checks/ }).id)
    expect(screen.getByText('Assertions')).toBeInTheDocument()
  })

  it('shows a count on the Checks and Extract tabs, a dot on Options for a non-default setting, a warning for a problem', () => {
    renderCard({
      step: {
        perThreadRows: [{ id: 'r1', type: 'status', operator: 'eq', path: '', expected: '201', resourceId: '' }],
        assertionsText: JSON.stringify({ perThread: [{ type: 'status', operator: 'eq', expected: 201 }] }),
        extract: [{ id: 'e1', jsonPath: 'data.token', variableKey: 'token', scope: 'workflow' }],
        blocking: false,
        bodyMode: 'raw',
        bodyText: '{invalid json',
      },
    })
    expect(screen.getByRole('tab', { name: 'Checks 1' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Extract 1' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Options (non-default)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Request (body is not valid JSON)' })).toBeInTheDocument()
  })

  it('shows no marker on tabs of a plain step', () => {
    renderCard()
    expect(screen.getByRole('tab', { name: 'Request' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Checks' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Extract' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Options' })).toBeInTheDocument()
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
    const headersColumn = screen.getByText('Headers').parentElement!
    const bodyColumn = screen.getByText('Body').closest('div.flex-col')!
    expect(headersColumn.parentElement).toBe(bodyColumn.parentElement)
    expect(headersColumn.parentElement).toHaveClass('flex-col', '@2xl:flex-row')
    expect(headersColumn).toHaveClass('min-w-0')
    expect(bodyColumn).toHaveClass('min-w-0')
  })

  it('is memoized, so a step list re-render skips a card whose props are unchanged', () => {
    expect((ScenarioStepCard as unknown as { $$typeof: symbol }).$$typeof).toBe(Symbol.for('react.memo'))
  })

  it('hands its own step key to the keyed handlers', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    const onUpdate = vi.fn()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    renderWithProviders(
      <ScenarioStepCard
        step={baseStep({ key: 'step-key-7' })}
        index={0}
        projectId={projectId}
        isPending={false}
        isCollapsed={false}
        dryRun={undefined}
        touched={undefined}
        noExampleHint={false}
        headerSuggestions={[]}
        extractTargets={[]}
        projectDefaultHeaders={[]}
        suiteThreadCount="1"
        suiteDelayMs="0"
        urlContext={{ projectBaseUrl: '', scopes: [] }}
        environmentBases={[]}
        onToggleCollapse={vi.fn()}
        onUpdate={onUpdate}
        onRemove={onRemove}
        onDuplicate={vi.fn()}
        onToggleMode={vi.fn()}
        onEndpointSelect={vi.fn()}
        onDryRun={vi.fn()}
        onTouchField={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /remove step 1/i }))
    expect(onRemove).toHaveBeenCalledWith('step-key-7')
    fireEvent.change(screen.getByPlaceholderText('Label'), { target: { value: 'Renamed' } })
    expect(onUpdate).toHaveBeenCalledWith('step-key-7', { label: 'Renamed' })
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
  it('renders a read-only "project" row for a project default header not overridden by the step', () => {
    renderCard({ projectDefaultHeaders: [mockProjectDefaultHeader()] })
    expect(screen.getByTitle('Content-Type')).toBeInTheDocument()
    expect(screen.getByTitle('application/json')).toBeInTheDocument()
    expect(screen.getByTitle('Inherited from project').textContent).toBe('project')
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
    expect(bodyModeTab('Fields')).toHaveAttribute('aria-selected', 'true')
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
    await user.click(bodyModeTab('Fields'))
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
    await user.click(bodyModeTab('Fields'))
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
    await openSection('Checks')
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
    await openSection('Checks')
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
    await openSection('Checks')
    await user.click(assertionsModeTab('Form'))
    expect(onUpdate).toHaveBeenCalledWith({ assertionsMode: 'form' })
  })

  it('Raw mode reads the JSON back as Each thread / Whole batch rules, so the batch half is never hidden (WF-05)', async () => {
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
    await openSection('Checks')
    expect(screen.getByText('Each thread must:').parentElement).toHaveTextContent(
      'Each thread must: status is 200 · Whole batch must: exactly 1 response with status 200',
    )
    expect(screen.queryByText(/nothing checks how many/i)).not.toBeInTheDocument()
  })

  it('warns in Raw mode when a multi-thread step has no Whole batch rule', async () => {
    renderCard({
      step: {
        assertionsMode: 'raw',
        threadCountOverride: '5',
        assertionsText: JSON.stringify({ perThread: [{ type: 'status', operator: 'eq', expected: 200 }] }),
      },
    })
    await openSection('Checks')
    expect(screen.getByText(/nothing checks how many of the 5 threads may succeed/i)).toBeInTheDocument()
  })

  it('shows no rule summary while the Raw JSON is invalid', async () => {
    renderCard({ step: { assertionsMode: 'raw', assertionsText: '{ not json' } })
    await openSection('Checks')
    expect(screen.getByLabelText('Step 1 assertions (JSON)')).toBeInTheDocument()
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
  it('renders no suggestion chips when no dry run has happened yet', async () => {
    renderCard()
    await openSection('Extract')
    expect(screen.getByText('Extract Variables')).toBeInTheDocument()
    expect(screen.queryByText('Insert from last run:')).not.toBeInTheDocument()
  })

  it('renders no suggestion chips when the dry run errored', async () => {
    renderCard({ dryRun: { status: 'error', error: 'Network Error' } })
    await openSection('Extract')
    expect(screen.getByText('Extract Variables')).toBeInTheDocument()
    expect(screen.queryByText('Insert from last run:')).not.toBeInTheDocument()
  })

  it('renders no suggestion chips when the response body is not valid JSON', async () => {
    renderCard({
      dryRun: { status: 'done', responseStatus: 200, durationMs: 5, bodyPreview: 'ok', responseBody: 'ok' },
    })
    await openSection('Extract')
    expect(screen.getByText('Extract Variables')).toBeInTheDocument()
    expect(screen.queryByText('Insert from last run:')).not.toBeInTheDocument()
  })

  it('renders a suggestion chip per flattened jsonPath in a successful JSON dry run', async () => {
    renderCard({
      dryRun: {
        status: 'done',
        responseStatus: 200,
        durationMs: 5,
        bodyPreview: '{"data":{"token":"abc"}}',
        responseBody: '{"data":{"token":"abc"}}',
      },
    })
    await openSection('Extract')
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
    await openSection('Extract')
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

describe('ScenarioStepCard — own thread count and delay (Options tab)', () => {
  it('keeps the Threads/Delay ms inputs in the Options tab, empty for a plain step', async () => {
    renderCard()
    expect(screen.queryByLabelText('Step threads')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Step pause before (ms)')).not.toBeInTheDocument()
    await openSection('Options')
    expect(screen.getByLabelText('Step threads')).toHaveValue(null)
    expect(screen.getByLabelText('Step pause before (ms)')).toHaveValue(null)
  })

  it('shows how many threads an open step fires in its header, on every tab', async () => {
    renderCard({ step: { threadCountOverride: '50' } })
    expect(screen.getByText('50 threads (own)')).toHaveClass('font-semibold')
    await openSection('Checks')
    expect(screen.getByText('50 threads (own)')).toBeInTheDocument()
  })

  it('shows an existing thread count override in the Options tab, and marks the tab', async () => {
    renderCard({ step: { threadCountOverride: '50' } })
    expect(screen.getByRole('tab', { name: 'Options (non-default)' })).toBeInTheDocument()
    await openSection('Options')
    expect(screen.getByLabelText('Step threads')).toHaveValue(50)
  })

  it('shows an existing delay override in the Options tab', async () => {
    renderCard({ step: { delayMsOverride: '250' } })
    await openSection('Options')
    expect(screen.getByLabelText('Step pause before (ms)')).toHaveValue(250)
  })

  it('shows how many threads the step fires in its collapsed header, marking an override', () => {
    const { unmount } = renderCard({ isCollapsed: true })
    expect(screen.getByTitle('Uses the workflow-wide thread count')).toHaveTextContent(/^\d+ threads?$/)
    unmount()

    renderCard({ isCollapsed: true, step: { threadCountOverride: '50' } })
    // The override reads in words, not only weight or a hover title (A11Y-07).
    expect(screen.getByText('50 threads (own)')).toHaveClass('font-semibold')
  })

  it('saves a typed thread count through onUpdate', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({ onUpdate })
    await openSection('Options')
    await user.type(screen.getByLabelText('Step threads'), '5')
    expect(onUpdate).toHaveBeenCalledWith({ threadCountOverride: '5' })
  })
})

describe('ScenarioStepCard — non-blocking step flag (Phase 6.2 P1-11)', () => {
  it('defaults to an unchecked "Continue on failure" checkbox (step blocks by default)', async () => {
    renderCard()
    await openSection('Options')
    expect(screen.getByRole('checkbox', { name: /continue on failure/i })).not.toBeChecked()
  })

  it('renders checked when the step is already non-blocking', async () => {
    renderCard({ step: { blocking: false } })
    await openSection('Options')
    expect(screen.getByRole('checkbox', { name: /continue on failure/i })).toBeChecked()
  })

  it('calls onUpdate with blocking: false when unchecked', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({ onUpdate })
    await openSection('Options')
    await user.click(screen.getByRole('checkbox', { name: /continue on failure/i }))
    expect(onUpdate).toHaveBeenCalledWith({ blocking: false })
  })

  it('clicking the label toggles the same as clicking the checkbox', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({ onUpdate })
    await openSection('Options')
    await user.click(screen.getByText(/continue on failure/i))
    expect(onUpdate).toHaveBeenCalledWith({ blocking: false })
  })
})

describe('ScenarioStepCard — Skip (UX-workflow-postman-runner-parity)', () => {
  it('is off for a step that runs, and turning it on skips the step', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    renderCard({ onUpdate })
    await openSection('Options')
    const checkbox = screen.getByRole('checkbox', { name: /^skip$/i })
    expect(checkbox).not.toBeChecked()
    await user.click(checkbox)
    expect(onUpdate).toHaveBeenCalledWith({ enabled: false })
  })

  it('shows a skipped step as checked, and as skipped in its collapsed header', async () => {
    const { unmount } = renderCard({ step: { enabled: false } })
    await openSection('Options')
    expect(screen.getByRole('checkbox', { name: /^skip$/i })).toBeChecked()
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
    await openSection('Checks')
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
    await openSection('Checks')

    expect(await screen.findByText(/it checks the response as the endpoint returns it/)).toBeInTheDocument()
  })

  it('shows no nudge when the bound endpoint has no linked Resource', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [mockEndpoints[0]] })),
    )
    renderCard({ step: { mode: 'endpoint', endpointId: mockEndpoints[0].id } })
    await openSection('Checks')
    await screen.findByText('Assertions')
    expect(screen.queryByText(/This endpoint has a linked/)).not.toBeInTheDocument()
  })

  it('shows no nudge for a custom (non-endpoint-bound) step', async () => {
    renderCard({ step: { mode: 'custom', endpointId: null } })
    await openSection('Checks')
    expect(screen.getByText('Assertions')).toBeInTheDocument()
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
    await screen.findByRole('tablist', { name: 'Step 1 sections' })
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
    expect(screen.getByTitle(/Step differs from current endpoint config: method/)).toBeInTheDocument()
  })

  it('shows an indicator when the bound endpoint\'s path has since changed', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...boundEndpoint, path: '/accounts' }] }),
      ),
    )
    renderCard({ step: stepMatchingEndpoint() })
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.getByTitle(/Step differs from current endpoint config: URL/)).toBeInTheDocument()
  })

  it('applies the endpoint\'s method when Update from endpoint is clicked', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [{ ...boundEndpoint, method: 'POST' }] })))
    renderCard({ step: stepMatchingEndpoint(), onUpdate })
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.getByText('method')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Update from endpoint' }))
    expect(onUpdate).toHaveBeenCalledWith({ method: 'POST' })
  })

  it('shows an indicator when the bound endpoint\'s auth type has since changed', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({ data: [{ ...boundEndpoint, auth_type: 'none' }] }),
      ),
    )
    renderCard({ step: stepMatchingEndpoint() })
    expect(await screen.findByText('Step differs from current endpoint config')).toBeInTheDocument()
    expect(screen.getByTitle(/Step differs from current endpoint config: auth/)).toBeInTheDocument()
  })

  it('shows no indicator for a custom (non-endpoint-bound) step', () => {
    renderCard({ step: { mode: 'custom', endpointId: null } })
    expect(screen.queryByText('Step differs from current endpoint config')).not.toBeInTheDocument()
  })

  it('shows no indicator when the bound endpoint no longer exists', async () => {
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [] })))
    renderCard({ step: stepMatchingEndpoint({ endpointId: 'deleted-endpoint' }) })
    await screen.findByRole('tablist', { name: 'Step 1 sections' })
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
    expect(screen.queryByText('Headers')).not.toBeInTheDocument()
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

  it('opens the step from a click on the summary row, and the chevron says whether it is open', async () => {
    const user = userEvent.setup()
    const onToggleCollapse = vi.fn()
    const { unmount } = renderCard({ isCollapsed: true, onToggleCollapse })
    expect(screen.getByRole('button', { name: 'Expand step 1' })).toHaveAttribute('aria-expanded', 'false')
    await user.click(screen.getByText('Register'))
    expect(onToggleCollapse).toHaveBeenCalledTimes(1)
    unmount()

    renderCard()
    expect(screen.getByRole('button', { name: 'Collapse step 1' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens from the keyboard: the chevron button is reachable and Enter activates it', async () => {
    const user = userEvent.setup()
    const onToggleCollapse = vi.fn()
    renderCard({ isCollapsed: true, onToggleCollapse })
    const chevron = screen.getByRole('button', { name: 'Expand step 1' })
    chevron.focus()
    await user.keyboard('{Enter}')
    expect(onToggleCollapse).toHaveBeenCalledTimes(1)
  })

  it('summarises what the step holds on its closed row: checks, extracts, continue on failure', () => {
    renderCard({
      isCollapsed: true,
      step: {
        assertionsText: JSON.stringify({
          perThread: [{ type: 'status', operator: 'eq', expected: 201 }],
          batch: [{ type: 'statusDistribution', rules: [{ status: 201, count: { operator: 'eq', expected: 1 } }] }],
        }),
        extract: [{ id: 'e1', jsonPath: 'data.token', variableKey: 'token', scope: 'workflow' }],
        blocking: false,
      },
    })
    expect(screen.getByText('2 checks')).toBeInTheDocument()
    expect(screen.getByText('1 extract')).toBeInTheDocument()
    expect(screen.getByText('continues')).toHaveAttribute('title', expect.stringMatching(/continue on failure/i))
  })

  it('shows no check, extract or continue markers on a plain closed step', () => {
    renderCard({ isCollapsed: true })
    expect(screen.queryByText(/checks?$/)).not.toBeInTheDocument()
    expect(screen.queryByText(/extracts?$/)).not.toBeInTheDocument()
    expect(screen.queryByText('continues')).not.toBeInTheDocument()
    expect(screen.queryByText(/needs attention/i)).not.toBeInTheDocument()
  })

  it('keeps a problem visible on the closed row: a body that is not valid JSON', () => {
    renderCard({ isCollapsed: true, step: { bodyMode: 'raw', bodyText: '{invalid json' } })
    expect(screen.getByText('Needs attention: body is not valid JSON')).toBeInTheDocument()
  })

  it('keeps a problem visible on the closed row: checks that are not valid JSON', () => {
    renderCard({ isCollapsed: true, step: { assertionsMode: 'raw', assertionsText: '{ not json' } })
    expect(screen.getByText('Needs attention: checks are not valid JSON')).toBeInTheDocument()
  })

  it('keeps a problem visible on the closed row: a required body field left empty', async () => {
    const endpoint = mockEndpoints[1]
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpoint] })))
    renderCard({ isCollapsed: true, step: { mode: 'endpoint', endpointId: endpoint.id, method: endpoint.method, url: endpoint.path } })
    expect(await screen.findByText(/Required body field is empty/)).toBeInTheDocument()
    expect(screen.getByText('Needs attention: required body field empty')).toBeInTheDocument()
    // Amber warning, not a gate: Send stays clickable and says so in its tooltip.
    const send = screen.getByRole('button', { name: 'Send step 1' })
    expect(send).toBeEnabled()
    expect(send).toHaveAttribute('title', 'Send anyway')
    expect(send).toHaveClass('text-amber-700')
  })

  it('previews the step\'s checks against the last Send, beside the Send button', () => {
    const assertions = JSON.stringify({
      perThread: [
        { type: 'status', operator: 'eq', expected: 201 },
        { type: 'field', path: 'data.id', operator: 'exists' },
      ],
    })
    const { unmount } = renderCard({
      step: { assertionsText: assertions },
      dryRun: { status: 'done', responseStatus: 201, durationMs: 5, bodyPreview: '', responseBody: '{"data":{"id":"x"}}' },
    })
    expect(screen.getByText('2/2 pass')).toHaveClass('text-green-700')
    unmount()

    renderCard({
      step: { assertionsText: assertions },
      dryRun: { status: 'done', responseStatus: 422, durationMs: 5, bodyPreview: '', responseBody: '{}' },
    })
    const failed = screen.getByText('0/2 pass')
    expect(failed).toHaveClass('text-red-700')
    expect(failed).toHaveAttribute('title', expect.stringContaining('Expected status to be 201 — got 422'))
    // Every check line is text in the Send result, reachable without a hover.
    const checkList = screen.getByRole('list', { name: 'Checks' })
    expect(within(checkList).getByText(/Expected status to be 201 — got 422/)).toBeInTheDocument()
  })

  it('leaves batch checks to a run and shows no preview before a Send', () => {
    const batchOnly = JSON.stringify({
      batch: [{ type: 'statusDistribution', rules: [{ status: 201, count: { operator: 'eq', expected: 1 } }] }],
    })
    const { unmount } = renderCard({
      step: { assertionsText: batchOnly },
      dryRun: { status: 'done', responseStatus: 201, durationMs: 5, bodyPreview: '', responseBody: '{}' },
    })
    expect(screen.queryByText(/pass$/)).not.toBeInTheDocument()
    unmount()
    const mixed = renderCard({
      step: {
        assertionsText: JSON.stringify({
          perThread: [{ type: 'status', operator: 'eq', expected: 201 }],
          batch: [{ type: 'statusDistribution', rules: [{ status: 201, count: { operator: 'eq', expected: 1 } }] }],
        }),
      },
      dryRun: { status: 'done', responseStatus: 201, durationMs: 5, bodyPreview: '', responseBody: '{}' },
    })
    expect(screen.getByText('1/1 pass')).toHaveAttribute('title', expect.stringContaining('Batch and schema checks need a run'))
    mixed.unmount()
    renderCard({ step: { assertionsText: JSON.stringify({ perThread: [{ type: 'status', operator: 'eq', expected: 200 }] }) } })
    expect(screen.queryByText(/pass$/)).not.toBeInTheDocument()
  })

  it('shows the required tag on a bound endpoint required body field row', async () => {
    const endpoint = mockEndpoints[1]
    server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [endpoint] })))
    renderCard({ isCollapsed: false, step: { mode: 'endpoint', endpointId: endpoint.id, method: endpoint.method, url: endpoint.path, bodyMode: 'form', bodyRows: [{ id: 'r1', key: 'email', value: '', enabled: true }] } })
    await screen.findByText('required')
  })

  it('omits the URL from the summary line when the step has no URL', () => {
    renderCard({ isCollapsed: true, step: { url: '' } })
    expect(screen.queryByText('https://api.example.com/register')).not.toBeInTheDocument()
  })

  it('shows a Send outcome as a status chip on the closed row, without the full result', () => {
    const { unmount } = renderCard({
      isCollapsed: true,
      dryRun: { status: 'done', responseStatus: 201, durationMs: 12, bodyPreview: '{}' },
    })
    // The only live region on the closed row is the one-line summary; the response body stays out.
    expect(screen.getByRole('status')).toHaveTextContent(/^Step 1 send finished: status 201 in 12ms$/)
    expect(screen.queryByText('{}')).not.toBeInTheDocument()
    expect(screen.getByText('201')).toHaveAttribute('title', 'Last Send: 201 in 12ms')
    unmount()

    renderCard({ isCollapsed: true, dryRun: { status: 'error', error: 'Network Error' } })
    expect(screen.getByText('failed')).toHaveAttribute('title', 'Network Error')
  })

  it('announces a Send from the closed row: a status region that is there before the result and carries it', () => {
    const first = renderCard({ isCollapsed: true })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    first.unmount()

    renderCard({ isCollapsed: true, dryRun: { status: 'error', error: 'Network Error' } })
    expect(screen.getByRole('status')).toHaveTextContent('Step 1 send failed: Network Error')
  })

  it('names its sections and controls for its own step, so two cards never share a name', () => {
    const row = [{ id: 'h1', key: 'X-A', value: '1' }]
    renderCard({ index: 0, step: { key: 'a', headers: row } })
    renderCard({ index: 1, step: { key: 'b', headers: row } })
    for (const section of ['Headers', 'Query Params', 'Auth', 'Body']) {
      expect(screen.getByRole('group', { name: `Step 2 ${section}` })).toBeInTheDocument()
    }
    expect(screen.getAllByLabelText(/header name/i).map((el) => el.getAttribute('aria-label'))).toEqual([
      'Step 1 header name',
      'Step 2 header name',
    ])
    expect(screen.getByLabelText('Step 2 header value')).toBeInTheDocument()
    expect(screen.getByLabelText('Step 2 remove header')).toBeInTheDocument()
  })

  it('names the Checks and Extract sections for their step', async () => {
    renderCard({ index: 1 })
    await openSection('Checks')
    expect(screen.getByRole('group', { name: 'Step 2 Assertions' })).toBeInTheDocument()
    await openSection('Extract')
    expect(screen.getByRole('group', { name: 'Step 2 Extract Variables' })).toBeInTheDocument()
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

    expect(await screen.findByText(/Runs as/)).toHaveTextContent('Runs as All endpoints · Buyer')
  })

  it('has no picker on a step with its own auth, only a hint, and nothing with a single login', async () => {
    server.use(authAreasHandler(projectId, sellerAndBuyer()))
    const own = renderCard({ step: { authType: 'bearer', authConfig: { type: 'bearer' } } })
    const disabledRunAs = await screen.findByRole('button', { name: 'Run as' })
    expect(disabledRunAs).toHaveAttribute('aria-disabled', 'true')
    // The reason is a tooltip, not a sentence in the step.
    expect(screen.queryByText('Set Auth to Inherit from Project to pick which login this step runs as.')).not.toBeInTheDocument()
    await userEvent.setup().hover(disabledRunAs)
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

describe('ScenarioStepCard — a 422 from the step Send marks its Fields rows', () => {
  function bodyRow(key: string, value: string) {
    return { id: `row-${key}`, key, value, enabled: true }
  }

  function valueInputOf(key: string): HTMLElement {
    const keyInput = screen.getByDisplayValue(key)
    const row = keyInput.closest('div.flex.items-center.gap-1')?.parentElement
    return within(row as HTMLElement).getByLabelText(/^Step \d+ body row value$/i)
  }

  it('marks the row a 422 dry run names, and leaves the other unmarked', () => {
    renderCard({
      step: { bodyMode: 'form', bodyRows: [bodyRow('email', ''), bodyRow('name', 'Alice')] },
      dryRun: { status: 'done', responseStatus: 422, durationMs: 8, responseBody: JSON.stringify({ errors: { email: ['Taken.'] } }) },
    })
    expect(valueInputOf('email')).toHaveAccessibleDescription('Taken.')
    expect(valueInputOf('name')).not.toHaveAccessibleDescription()
  })

  it('marks nothing for a 200 or an errored Send', () => {
    const ok = renderCard({
      step: { bodyMode: 'form', bodyRows: [bodyRow('email', '')] },
      dryRun: { status: 'done', responseStatus: 200, durationMs: 8, responseBody: JSON.stringify({ errors: { email: ['Taken.'] } }) },
    })
    expect(valueInputOf('email')).not.toHaveAccessibleDescription()
    ok.unmount()

    renderCard({
      step: { bodyMode: 'form', bodyRows: [bodyRow('email', '')] },
      dryRun: { status: 'error', error: 'Network Error' },
    })
    expect(valueInputOf('email')).not.toHaveAccessibleDescription()
  })
})
