import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects } from '@/test/handlers'
import { ScenarioStepCard } from './ScenarioStepCard'
import { newStepDraft, type DryRunResult, type StepDraft, type StepFieldTouched, type StepUrlContext } from '@/lib/stepDraft'
import type { ProjectDefaultHeader } from '@/types/project'

const projectId = mockProjects[0].id

// Two per-thread rules: a status check and a field-exists check, in the order they are written.
const twoRules = JSON.stringify({
  perThread: [
    { type: 'status', operator: 'eq', expected: 201 },
    { type: 'field', path: 'data.id', operator: 'exists' },
  ],
})

function baseStep(overrides: Partial<StepDraft> = {}): StepDraft {
  return {
    ...newStepDraft(),
    key: 'step-1',
    mode: 'custom',
    label: 'Register',
    method: 'POST',
    url: 'https://api.example.com/register',
    assertionsText: twoRules,
    ...overrides,
  }
}

function renderCard(overrides: {
  step?: Partial<StepDraft>
  isCollapsed?: boolean
  dryRun?: DryRunResult
  touched?: StepFieldTouched
  projectDefaultHeaders?: ProjectDefaultHeader[]
  urlContext?: StepUrlContext
  environmentBases?: string[]
} = {}) {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  return renderWithProviders(
    <ScenarioStepCard
      step={baseStep(overrides.step)}
      index={0}
      projectId={projectId}
      isPending={false}
      isCollapsed={overrides.isCollapsed ?? false}
      dryRun={overrides.dryRun}
      touched={overrides.touched}
      noExampleHint={false}
      headerSuggestions={[]}
      extractTargets={[]}
      projectDefaultHeaders={overrides.projectDefaultHeaders ?? []}
      suiteThreadCount="1"
      suiteDelayMs="0"
      urlContext={overrides.urlContext ?? { projectBaseUrl: '', scopes: [] }}
      environmentBases={overrides.environmentBases ?? []}
      onToggleCollapse={vi.fn()}
      onUpdate={vi.fn()}
      onRemove={vi.fn()}
      onDuplicate={vi.fn()}
      onToggleMode={vi.fn()}
      onEndpointSelect={vi.fn()}
      onDryRun={vi.fn()}
      onTouchField={vi.fn()}
    />,
  )
}

describe('ScenarioStepCard — Send result check lines (UX-workflow-step-send-check-lines)', () => {
  it('lists every check as a pass or fail line in the Send result', () => {
    renderCard({
      dryRun: {
        status: 'done',
        responseStatus: 201,
        durationMs: 5,
        bodyPreview: '',
        responseBody: '{"data":{}}',
      },
    })

    const checkList = screen.getByRole('list', { name: 'Checks' })
    const items = within(checkList).getAllByRole('listitem')
    expect(items).toHaveLength(2)

    // Rule order: the status rule, then the field rule.
    expect(items[0]).toHaveTextContent('Expected status to be 201 — got 201')
    expect(items[0]).toHaveTextContent('passed:')
    expect(items[0]).toHaveClass('text-green-700')

    expect(items[1]).toHaveTextContent('Expected data.id to exist — but it was missing')
    expect(items[1]).toHaveTextContent('failed:')
    expect(items[1]).toHaveClass('text-red-700')
  })

  it('lists passed checks when every check passes', () => {
    renderCard({
      dryRun: {
        status: 'done',
        responseStatus: 201,
        durationMs: 5,
        bodyPreview: '',
        responseBody: '{"data":{"id":"x"}}',
      },
    })

    const checkList = screen.getByRole('list', { name: 'Checks' })
    const items = within(checkList).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveClass('text-green-700')
    expect(items[1]).toHaveClass('text-green-700')
    expect(screen.queryByRole('list', { name: 'Failed checks' })).toBeNull()
  })

})