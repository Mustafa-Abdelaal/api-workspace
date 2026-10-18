import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RunComparisonView } from './RunComparisonView'
import type { ScenarioRun, ScenarioStepRun } from '@/types/scenario'

function makeStep(overrides: Partial<ScenarioStepRun> = {}): ScenarioStepRun {
  return {
    stepId: 'step-1',
    label: 'Redeem Coupon',
    blocking: true,
    threads: [
      { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 40, responseBody: null, firedAtMs: 100 },
    ],
    assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
    ...overrides,
  }
}

function makeRun(overrides: Partial<ScenarioRun> = {}): ScenarioRun {
  return {
    id: 'run-1',
    scenario_suite_id: 'suite-1',
    created_by: 'user-1',
    created_by_name: null,
    environment_name: null,
    passed: true,
    started_at: '2026-08-04T10:00:00.000000Z',
    finished_at: '2026-08-04T10:00:01.000000Z',
    steps: [makeStep()],
    thread_variables: {},
    created_at: '2026-08-04T10:00:01.000000Z',
    ...overrides,
  }
}

describe('RunComparisonView', () => {
  it('renders both runs\' timestamps as column headers', () => {
    const runA = makeRun({ created_at: '2026-08-04T10:00:01.000000Z' })
    const runB = makeRun({ id: 'run-2', created_at: '2026-08-05T11:00:01.000000Z' })
    render(<RunComparisonView runA={runA} runB={runB} />)
    expect(screen.getByText(new Date(runA.created_at).toLocaleString())).toBeInTheDocument()
    expect(screen.getByText(new Date(runB.created_at).toLocaleString())).toBeInTheDocument()
  })

  it('shows no "outcome differs" marker for two identical runs', () => {
    const runA = makeRun()
    const runB = makeRun({ id: 'run-2' })
    render(<RunComparisonView runA={runA} runB={runB} />)
    expect(screen.getAllByText('passed')).toHaveLength(2)
    expect(screen.queryByText('outcome differs')).not.toBeInTheDocument()
  })

  it('flags a step whose outcome differs between the two runs', () => {
    const runA = makeRun({
      steps: [makeStep({ assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] } })],
    })
    const runB = makeRun({
      id: 'run-2',
      steps: [
        makeStep({
          threads: [{ threadIndex: 0, status: 'error', responseStatus: 409, durationMs: 30, responseBody: null, firedAtMs: 100 }],
          assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
        }),
      ],
    })
    render(<RunComparisonView runA={runA} runB={runB} />)
    expect(screen.getByText('outcome differs')).toBeInTheDocument()
    expect(screen.getByText('passed')).toBeInTheDocument()
    expect(screen.getByText('assertions failed')).toBeInTheDocument()
  })

  it('lists an assertion whose pass state flipped between the two runs', () => {
    const runA = makeRun({
      steps: [makeStep({ assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] } })],
    })
    const runB = makeRun({
      id: 'run-2',
      steps: [makeStep({ assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] } })],
    })
    render(<RunComparisonView runA={runA} runB={runB} />)
    expect(screen.getByText('status eq 201: passed → failed')).toBeInTheDocument()
  })

  it('renders "step not present in this run" instead of crashing when the two runs have different step counts', () => {
    const runA = makeRun({
      steps: [makeStep({ stepId: 'step-1' }), makeStep({ stepId: 'step-2', label: 'Create Fixture' })],
    })
    const runB = makeRun({ id: 'run-2', steps: [makeStep({ stepId: 'step-1' })] })
    render(<RunComparisonView runA={runA} runB={runB} />)
    expect(screen.getByText('Create Fixture')).toBeInTheDocument()
    expect(screen.getByText('step not present in this run')).toBeInTheDocument()
  })

  it('labels each run with its environment and runner, and notes when they differ (ADR 037 §6.2)', () => {
    const runA = makeRun({ environment_name: 'staging', created_by_name: 'Alice' })
    const runB = makeRun({ id: 'run-2', environment_name: 'local', created_by_name: 'Bob' })
    render(<RunComparisonView runA={runA} runB={runB} />)
    expect(screen.getByText('staging')).toBeInTheDocument()
    expect(screen.getByText('local')).toBeInTheDocument()
    expect(screen.getByText(/· Alice/)).toBeInTheDocument()
    expect(screen.getByText(/used different environments/i)).toBeInTheDocument()
  })

  it('does not note a difference for two runs in the same environment', () => {
    render(<RunComparisonView runA={makeRun({ environment_name: 'staging' })} runB={makeRun({ id: 'run-2', environment_name: 'staging' })} />)
    expect(screen.getAllByText('staging')).toHaveLength(2)
    expect(screen.queryByText(/used different environments/i)).not.toBeInTheDocument()
  })
})
