import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ScenarioStepRunView } from './ScenarioStepRunView'
import type { ScenarioStepRun } from '@/types/scenario'

function makeStep(overrides: Partial<ScenarioStepRun> = {}): ScenarioStepRun {
  return {
    stepId: 'step-1',
    label: 'Redeem Coupon',
    blocking: true,
    threads: [
      { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 },
      { threadIndex: 1, status: 'error', responseStatus: 422, durationMs: 38, responseBody: null, firedAtMs: 100.2 },
    ],
    ...overrides,
  }
}

describe('ScenarioStepRunView', () => {
  it('renders the step label and index prefix', () => {
    render(<ScenarioStepRunView step={makeStep()} index={2} />)
    expect(screen.getByText(/3\. Redeem Coupon/)).toBeInTheDocument()
  })

  it('renders a thread chip per thread with status and timing', () => {
    render(<ScenarioStepRunView step={makeStep()} index={0} />)
    expect(screen.getByText(/^201 ·/)).toBeInTheDocument()
    expect(screen.getByText(/^422 ·/)).toBeInTheDocument()
  })

  // Phase 6.2 impeccable critique: a dispatch-level failure (dispatch()'s status:0
  // sentinel, CLAUDE.md §9) used to render as a bare, unexplained "0" — indistinguishable
  // from a real HTTP status at a glance.
  it('labels a status:0 (dispatch failure) thread as a network/dispatch error, not a bare 0', () => {
    const step = makeStep({
      threads: [{ threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 12, responseBody: null, firedAtMs: 100 }],
    })
    render(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.getByText(/^network\/dispatch error ·/)).toBeInTheDocument()
    expect(screen.queryByText(/^0 ·/)).not.toBeInTheDocument()
  })

  it('shows a fire-spread badge for a multi-thread step where every thread fired', () => {
    render(<ScenarioStepRunView step={makeStep()} index={0} />)
    expect(screen.getByText(/ms spread/)).toBeInTheDocument()
  })

  it('does not show a fire-spread badge for a single-thread step', () => {
    const singleThreadStep = makeStep({
      threads: [{ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
    })
    render(<ScenarioStepRunView step={singleThreadStep} index={0} />)
    expect(screen.queryByText(/ms spread/)).not.toBeInTheDocument()
  })

  it('does not show a fire-spread badge when a thread has not fired yet', () => {
    const partiallyFiredStep = makeStep({
      threads: [
        { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 },
        { threadIndex: 1, status: 'pending', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: null },
      ],
    })
    render(<ScenarioStepRunView step={partiallyFiredStep} index={0} />)
    expect(screen.queryByText(/ms spread/)).not.toBeInTheDocument()
  })

  it('renders a concurrency timeline bar per fired thread', () => {
    render(<ScenarioStepRunView step={makeStep()} index={0} />)
    expect(document.body.querySelectorAll('[data-testid^="concurrency-bar-"]')).toHaveLength(2)
  })

  it('renders per-thread assertion pass/fail badges when assertionResults are present', () => {
    const stepWithAssertions = makeStep({
      assertionResults: {
        perThread: [
          [{ pass: true, label: 'status eq 201' }],
          [{ pass: false, label: 'status eq 201' }],
        ],
        batch: [],
      },
    })
    render(<ScenarioStepRunView step={stepWithAssertions} index={0} />)
    expect(screen.getByLabelText('assertions passed')).toBeInTheDocument()
    expect(screen.getByLabelText('assertions failed')).toBeInTheDocument()
  })

  it('renders a batch assertion summary line when batch results are present', () => {
    const stepWithBatch = makeStep({
      assertionResults: {
        perThread: [[], []],
        batch: [{ pass: true, label: '1×201, 1×422' }],
      },
    })
    render(<ScenarioStepRunView step={stepWithBatch} index={0} />)
    expect(screen.getByText('1×201, 1×422')).toBeInTheDocument()
  })

  it('renders no batch summary section when assertionResults is absent', () => {
    render(<ScenarioStepRunView step={makeStep()} index={0} />)
    expect(screen.queryByText(/×/)).not.toBeInTheDocument()
  })

  it('shows a serialization-likely disclosure when durations increase near-linearly across enough threads', () => {
    const durations = [434, 621, 803, 990, 1180, 1362, 1540, 1671]
    const serializedStep = makeStep({
      threads: durations.map((durationMs, threadIndex) => ({
        threadIndex,
        status: 'success',
        responseStatus: 200,
        durationMs,
        responseBody: null,
        firedAtMs: 100 + threadIndex * 0.1,
      })),
    })
    render(<ScenarioStepRunView step={serializedStep} index={0} />)
    expect(screen.getByText(/Responses may be serialized/)).toBeInTheDocument()
  })

  it('exposes the serialization disclosure to assistive tech via role="status"', () => {
    const durations = [434, 621, 803, 990, 1180, 1362, 1540, 1671]
    const serializedStep = makeStep({
      threads: durations.map((durationMs, threadIndex) => ({
        threadIndex,
        status: 'success',
        responseStatus: 200,
        durationMs,
        responseBody: null,
        firedAtMs: 100 + threadIndex * 0.1,
      })),
    })
    render(<ScenarioStepRunView step={serializedStep} index={0} />)
    expect(screen.getByRole('status')).toHaveTextContent(/Responses may be serialized/)
  })

  it('does not show the serialization disclosure below the minimum thread sample size', () => {
    render(<ScenarioStepRunView step={makeStep()} index={0} />)
    expect(screen.queryByText(/Responses may be serialized/)).not.toBeInTheDocument()
  })
})
