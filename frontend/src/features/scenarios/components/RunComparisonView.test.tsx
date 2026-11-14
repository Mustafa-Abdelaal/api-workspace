import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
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

function makeMultiStep(passCount: number, total: number, failingLabel: string): ScenarioStepRun {
  const threads = Array.from({ length: total }, (_, i) => ({
    threadIndex: i,
    status: 'success' as const,
    responseStatus: 201,
    durationMs: 40,
    responseBody: null,
    firedAtMs: 100,
  }))
  const perThread = Array.from({ length: total }, (_, i) => [
    { pass: i < passCount, label: i < passCount ? 'status eq 201' : failingLabel },
  ])
  return makeStep({ threads, assertionResults: { perThread, batch: [] } })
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
    expect(screen.getAllByText('passed').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('assertions failed')).toBeInTheDocument()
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

  it('orders columns Earlier then Later whatever the click order', () => {
    const older = makeRun({ id: 'run-old', created_at: '2026-08-04T10:00:01.000000Z' })
    const newer = makeRun({ id: 'run-new', created_at: '2026-08-05T11:00:01.000000Z' })
    render(<RunComparisonView runA={newer} runB={older} />)
    const earlierLabel = screen.getByText('Earlier')
    const olderTs = screen.getByText(new Date(older.created_at).toLocaleString())
    const newerTs = screen.getByText(new Date(newer.created_at).toLocaleString())
    expect(earlierLabel.compareDocumentPosition(olderTs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(olderTs.compareDocumentPosition(newerTs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('names the failing rule and its thread counts on each side', () => {
    const failingLabel = 'Expected status to be 201 — got 5'
    const earlier = makeRun({ id: 'run-e', steps: [makeMultiStep(5, 5, failingLabel)] })
    const later = makeRun({ id: 'run-l', steps: [makeMultiStep(2, 5, failingLabel)] })
    render(<RunComparisonView runA={earlier} runB={later} />)
    expect(screen.getByText('5/5')).toBeInTheDocument()
    expect(screen.getByText('2/5')).toBeInTheDocument()
    expect(screen.getByText(failingLabel)).toBeInTheDocument()
  })

  it('a rule failing in thread 2 only still shows up', () => {
    const failingLabel = 'Expected status to be 201 — got 409'
    const threads = Array.from({ length: 3 }, (_, i) => ({
      threadIndex: i,
      status: 'success' as const,
      responseStatus: 201,
      durationMs: 40,
      responseBody: null,
      firedAtMs: 100,
    }))
    const perThread = threads.map((_, i) => [
      { pass: i !== 2, label: i !== 2 ? 'status eq 201' : failingLabel },
    ])
    const earlier = makeRun({ id: 'run-e', steps: [makeStep({ threads, assertionResults: { perThread: threads.map(() => [{ pass: true, label: 'status eq 201' }]), batch: [] } })] })
    const later = makeRun({ id: 'run-l', steps: [makeStep({ threads, assertionResults: { perThread, batch: [] } })] })
    render(<RunComparisonView runA={earlier} runB={later} />)
    expect(screen.getByText(failingLabel)).toBeInTheDocument()
  })

  it('shows each side\'s status distribution for a multi-thread step', () => {
    const threads = [
      { threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 40, responseBody: null, firedAtMs: 100 },
      { threadIndex: 1, status: 'error' as const, responseStatus: 422, durationMs: 40, responseBody: null, firedAtMs: 100 },
      { threadIndex: 2, status: 'error' as const, responseStatus: 422, durationMs: 40, responseBody: null, firedAtMs: 100 },
      { threadIndex: 3, status: 'error' as const, responseStatus: 422, durationMs: 40, responseBody: null, firedAtMs: 100 },
      { threadIndex: 4, status: 'error' as const, responseStatus: 422, durationMs: 40, responseBody: null, firedAtMs: 100 },
    ]
    const step = makeStep({ threads, assertionResults: { perThread: threads.map(() => [{ pass: true, label: 'status eq 201' }]), batch: [] } })
    const runA = makeRun({ id: 'run-e', steps: [step] })
    const runB = makeRun({ id: 'run-l', steps: [step] })
    render(<RunComparisonView runA={runA} runB={runB} />)
    expect(screen.getAllByText(/201×1 · 422×4/).length).toBeGreaterThan(0)
  })

  it('shows no status distribution for a single-thread step', () => {
    const multiThreads = [
      { threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 40, responseBody: null, firedAtMs: 100 },
      { threadIndex: 1, status: 'error' as const, responseStatus: 422, durationMs: 40, responseBody: null, firedAtMs: 100 },
      { threadIndex: 2, status: 'error' as const, responseStatus: 422, durationMs: 40, responseBody: null, firedAtMs: 100 },
    ]
    const multiStep = makeStep({ stepId: 'step-1', label: 'Multi', threads: multiThreads, assertionResults: { perThread: multiThreads.map(() => [{ pass: true, label: 'status eq 201' }]), batch: [] } })
    const singleStep = makeStep({ stepId: 'step-2', label: 'Single' })
    const runA = makeRun({ steps: [multiStep, singleStep] })
    const runB = makeRun({ id: 'run-2', steps: [multiStep, singleStep] })
    render(<RunComparisonView runA={runA} runB={runB} />)
    expect(screen.getAllByText(/×/).length).toBeGreaterThan(0)
    const singleContainer = screen.getByText('Single').closest('.rounded-sm') as HTMLElement
    expect(within(singleContainer).queryByText(/×/)).not.toBeInTheDocument()
  })

  it('a non-blocking step shows its real outcome and "allowed to fail"', () => {
    const step = makeStep({ blocking: false, assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] } })
    const runA = makeRun({ steps: [step] })
    const runB = makeRun({ id: 'run-2', steps: [step] })
    render(<RunComparisonView runA={runA} runB={runB} />)
    expect(screen.getAllByText('passed').length).toBe(2)
    expect(screen.getAllByText('allowed to fail').length).toBe(2)
  })

  it('hides rules that pass on both sides', () => {
    const threads = [
      { threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 40, responseBody: null, firedAtMs: 100 },
      { threadIndex: 1, status: 'success' as const, responseStatus: 201, durationMs: 40, responseBody: null, firedAtMs: 100 },
      { threadIndex: 2, status: 'success' as const, responseStatus: 201, durationMs: 40, responseBody: null, firedAtMs: 100 },
    ]
    const earlier = makeRun({
      id: 'run-e',
      steps: [makeStep({
        threads,
        assertionResults: {
          perThread: threads.map(() => [
            { pass: true, label: 'rule passes both' },
            { pass: true, label: 'rule B' },
          ]),
          batch: [],
        },
      })],
    })
    const later = makeRun({
      id: 'run-l',
      steps: [makeStep({
        threads,
        assertionResults: {
          perThread: [
            [{ pass: true, label: 'rule passes both' }, { pass: true, label: 'rule B' }],
            [{ pass: true, label: 'rule passes both' }, { pass: true, label: 'rule B' }],
            [{ pass: true, label: 'rule passes both' }, { pass: false, label: 'rule B failed' }],
          ],
          batch: [],
        },
      })],
    })
    render(<RunComparisonView runA={earlier} runB={later} />)
    expect(screen.getByText('rule B failed')).toBeInTheDocument()
    expect(screen.getByText('3/3')).toBeInTheDocument()
    expect(screen.getByText('2/3')).toBeInTheDocument()
    expect(screen.queryByText('passed → failed')).not.toBeInTheDocument()
  })
})