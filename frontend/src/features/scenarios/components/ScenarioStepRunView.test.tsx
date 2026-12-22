import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

  it('marks a step that ran detached from its deleted endpoint, in History too (ADR 037 §6.4)', () => {
    const { unmount } = render(<ScenarioStepRunView step={makeStep({ detachedFrom: 'DELETE /v1/reasons/:id' })} index={0} />)
    expect(screen.getByText('detached')).toHaveAttribute('title', 'Its endpoint DELETE /v1/reasons/:id was deleted by sync; the step sent its own request.')
    unmount()

    render(<ScenarioStepRunView step={makeStep()} index={0} />)
    expect(screen.queryByText('detached')).not.toBeInTheDocument()
  })

  it('names the login a step sent, as it was named when it ran (ADR 039 §7)', () => {
    const { unmount } = render(<ScenarioStepRunView step={makeStep({ loginName: 'Buyer' })} index={0} />)
    expect(screen.getByText('as Buyer')).toHaveAttribute('title', 'This step sent the login Buyer.')
    unmount()

    render(<ScenarioStepRunView step={makeStep()} index={0} />)
    expect(screen.queryByText(/^as /)).not.toBeInTheDocument()
  })

  describe('collapsing passed steps once the run has finished (UX-workflow-run-collapse-passed)', () => {
    const passing = makeStep({
      threads: [{ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
      assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
    })
    const failing = makeStep({
      threads: [{ threadIndex: 0, status: 'error', responseStatus: 409, durationMs: 42, responseBody: null, firedAtMs: 100 }],
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 201 — got 409' }]], batch: [] },
    })

    it('shows only the heading of a passed step, and opens it on request', () => {
      render(<ScenarioStepRunView step={passing} index={0} collapsible />)
      expect(screen.getByText(/1\. Redeem Coupon/)).toBeInTheDocument()
      expect(screen.queryByText(/^201 ·/)).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Expand step 1' }))
      expect(screen.getByText(/^201 ·/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Collapse step 1' })).toHaveAttribute('aria-expanded', 'true')
    })

    it('guards existing behaviour: a failed step stays open, and every step stays open while the run is still going', () => {
      const { unmount } = render(<ScenarioStepRunView step={failing} index={0} collapsible />)
      expect(screen.getByText(/^409 ·/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /step 1$/ })).not.toBeInTheDocument()
      unmount()

      render(<ScenarioStepRunView step={passing} index={0} />)
      expect(screen.getByText(/^201 ·/)).toBeInTheDocument()
    })
  })

  it('draws a step without rules the same colour on its dots and bars: a 4xx is red on both, never amber', () => {
    const { container } = render(<ScenarioStepRunView step={makeStep()} index={0} />)
    const dots = [...container.querySelectorAll('button span.rounded-full')].map((dot) => dot.className)
    const bars = [...container.querySelectorAll('[data-testid^="concurrency-bar-"]')].map((bar) => bar.className)
    expect(dots[0]).toContain('bg-green-500')
    expect(bars[0]).toContain('bg-green-500')
    expect(dots[1]).toContain('bg-red-500')
    expect(bars[1]).toContain('bg-red-500')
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

  it('says a stopped or timed-out thread was stopped or timed out, not a network error', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 12, responseBody: null, firedAtMs: 100, statusText: 'Request cancelled' },
        { threadIndex: 1, status: 'error', responseStatus: 0, durationMs: 9, responseBody: null, firedAtMs: 100, statusText: 'Timed out after 120s — the server did not answer' },
        { threadIndex: 2, status: 'error', responseStatus: 0, durationMs: 9, responseBody: null, firedAtMs: 100, statusText: 'Could not connect — CORS' },
      ],
    })
    render(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.getByText(/^Request cancelled ·/)).toBeInTheDocument()
    expect(screen.getByText(/^Timed out after 120s — the server did not answer ·/)).toBeInTheDocument()
    expect(screen.getByText(/^network\/dispatch error ·/)).toBeInTheDocument()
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

  it('lists each failed per-thread rule once, with how many threads failed it', () => {
    const step = makeStep({
      assertionResults: {
        perThread: [
          [{ pass: false, label: 'Expected status to be 201 — got 200' }],
          [{ pass: false, label: 'Expected status to be 201 — got 200' }],
        ],
        batch: [],
      },
    })
    render(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.getAllByText(/^Expected status to be 201 — got 200/, { selector: 'span.break-words' })).toHaveLength(1)
    expect(screen.getByText(/2 of 2 threads/)).toBeInTheDocument()
  })

  it('caps the failed-rule list when every thread fails with its own message', () => {
    const threads = Array.from({ length: 8 }, (_, threadIndex) => ({
      threadIndex,
      status: 'success' as const,
      responseStatus: 200,
      durationMs: 10,
      responseBody: null,
      firedAtMs: 100 + threadIndex,
    }))
    const step = makeStep({
      threads,
      assertionResults: {
        perThread: threads.map((t) => [{ pass: false, label: `Expected id to be 1 — got "id-${t.threadIndex}"` }]),
        batch: [],
      },
    })
    render(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.getAllByText(/1 of 8 threads/)).toHaveLength(5)
    expect(screen.getByText(/\+3 more distinct failures/)).toBeInTheDocument()
  })

  it('lists no failed-rule lines when every per-thread rule passed', () => {
    const step = makeStep({
      assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }], []], batch: [] },
    })
    render(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.queryByText(/of 2 threads/)).not.toBeInTheDocument()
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

  // ── Thread detail (UX-workflow-failed-step-no-response) ────────────────────

  it("opens a thread's request line, failed rules and response body from its chip", () => {
    const step = makeStep({
      request: { method: 'POST', url: 'https://api.test/cart/01HCART/invoice' },
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 401, durationMs: 15, responseBody: '{"message":"Unauthenticated."}', firedAtMs: 100 },
      ],
      assertionResults: { perThread: [[{ pass: false, label: 'Expected status to be 200 — got 401' }]], batch: [] },
    })
    render(<ScenarioStepRunView step={step} index={0} />)

    const chip = screen.getByRole('button', { name: /Thread 1: 401 · 15ms/ })
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('https://api.test/cart/01HCART/invoice')).not.toBeInTheDocument()

    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-expanded', 'true')
    const detail = document.getElementById(chip.getAttribute('aria-controls') ?? '') as HTMLElement
    expect(within(detail).getByText('POST')).toBeInTheDocument()
    expect(within(detail).getByText('https://api.test/cart/01HCART/invoice')).toBeInTheDocument()
    expect(within(detail).getByRole('list', { name: 'Thread 1 failed rules' })).toHaveTextContent('Expected status to be 200 — got 401')
    // Readable first (Rule 13), the exact JSON one click away.
    expect(within(detail).getByRole('tab', { name: 'Readable', selected: true })).toBeInTheDocument()
    expect(within(detail).getByText(/Unauthenticated\./)).toBeInTheDocument()

    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('https://api.test/cart/01HCART/invoice')).not.toBeInTheDocument()
  })

  it('groups threads that got the identical response', () => {
    const conflict = '{"message":"This cart has already been invoiced"}'
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 20, responseBody: '{"id":"inv-1"}', firedAtMs: 100 },
        ...[1, 2, 3, 4].map((threadIndex) => ({
          threadIndex,
          status: 'error' as const,
          responseStatus: 409,
          durationMs: 18,
          responseBody: conflict,
          firedAtMs: 100,
        })),
      ],
    })
    render(<ScenarioStepRunView step={step} index={0} />)

    fireEvent.click(screen.getByRole('button', { name: /Thread 3: 409/ }))
    expect(screen.getByText(/4 × this response \(threads 2, 3, 4, 5\)/)).toBeInTheDocument()
  })

  it('says when a thread got no response or an empty body, and keeps pending threads closed', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 3, responseBody: '', firedAtMs: 100 },
        { threadIndex: 1, status: 'success', responseStatus: 204, durationMs: 3, responseBody: '', firedAtMs: 100 },
        { threadIndex: 2, status: 'pending', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: null },
      ],
    })
    render(<ScenarioStepRunView step={step} index={0} />)

    fireEvent.click(screen.getByRole('button', { name: /Thread 1: network\/dispatch error/ }))
    expect(screen.getByText('No response came back, so there is no body to show.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Thread 2: 204/ }))
    expect(screen.getByText('The response had no body.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Thread 3: pending/ })).toBeDisabled()
  })

  it('shows the masked copy of a thread first, and its credentials only on Show credentials', () => {
    const raw = makeStep({
      threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 9, responseBody: '{"token":"live-token-123"}', firedAtMs: 100 }],
    })
    const masked = makeStep({
      threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 9, responseBody: '{"token":"[redacted]"}', firedAtMs: 100 }],
    })
    render(<ScenarioStepRunView step={raw} maskedStep={masked} index={0} />)

    fireEvent.click(screen.getByRole('button', { name: /Thread 1: 200/ }))
    expect(screen.getByText('[redacted]')).toBeInTheDocument()
    expect(screen.queryByText('live-token-123')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show credentials' }))
    expect(screen.getByText('live-token-123')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hide credentials' }))
    expect(screen.queryByText('live-token-123')).not.toBeInTheDocument()
  })

  it('offers no Show credentials when the masked copy hides nothing', () => {
    const step = makeStep({
      threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 9, responseBody: '{"ok":true}', firedAtMs: 100 }],
    })
    render(<ScenarioStepRunView step={step} maskedStep={{ ...step, threads: [...step.threads] }} index={0} />)
    fireEvent.click(screen.getByRole('button', { name: /Thread 1: 200/ }))
    expect(screen.queryByRole('button', { name: 'Show credentials' })).not.toBeInTheDocument()
  })

  // ── Copy bug report (UX-workflow-step-bug-report) ─────────────────────────

  it('copies the masked report, also after Show credentials', async () => {
    const user = userEvent.setup()
    const thread = { threadIndex: 0, status: 'success' as const, responseStatus: 200, durationMs: 9, firedAtMs: 100 }
    const raw = makeStep({ threads: [{ ...thread, responseBody: '{"note":"live-token-123"}' }] })
    const masked = makeStep({ threads: [{ ...thread, responseBody: '{"note":"[redacted]"}' }] })
    render(<ScenarioStepRunView step={raw} maskedStep={masked} index={0} workflowName="Checkout" environmentName="Staging" />)

    await user.click(screen.getByRole('button', { name: /Thread 1: 200/ }))
    await user.click(screen.getByRole('button', { name: 'Show credentials' }))
    await user.click(screen.getByRole('button', { name: 'Copy bug report' }))

    expect(screen.getByText('Bug report copied')).toHaveAttribute('role', 'status')
    const report = await navigator.clipboard.readText()
    expect(report).toContain('**Workflow:** Checkout')
    expect(report).toContain('**Environment:** Staging')
    expect(report).toContain('[redacted]')
    expect(report).not.toContain('live-token-123')
  })

  it('copies an already-redacted History step as stored', async () => {
    const user = userEvent.setup()
    const step = makeStep({
      request: { method: 'POST', url: 'https://api.test/redeem?token=[redacted]' },
      threads: [{ threadIndex: 0, status: 'error', responseStatus: 409, durationMs: 9, responseBody: '{"token":"[redacted]"}', firedAtMs: 100 }],
    })
    render(<ScenarioStepRunView step={step} maskedStep={step} index={0} workflowName="Checkout" />)

    await user.click(screen.getByRole('button', { name: /Thread 1: 409/ }))
    await user.click(screen.getByRole('button', { name: 'Copy bug report' }))

    const report = await navigator.clipboard.readText()
    expect(report).toContain('https://api.test/redeem?token=[redacted]')
    expect(report).toContain('"token": "[redacted]"')
    expect(report).toContain('**Environment:** not recorded')
  })

  // ── No login marker (UX-workflow-shared-literal-token) ────────────────────

  it('shows No login marker when noLogin is true and all threads are 401', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 401, durationMs: 15, responseBody: '{"message":"Unauthenticated."}', firedAtMs: 100 },
        { threadIndex: 1, status: 'error', responseStatus: 401, durationMs: 12, responseBody: '{"message":"Unauthenticated."}', firedAtMs: 100.2 },
      ],
    })
    render(<ScenarioStepRunView step={step} index={0} noLogin />)
    const marker = screen.getByRole('button', { name: 'No login: Set Auth to Inherit and pick a login, or use {{token}}.' })
    expect(marker).toHaveTextContent('No login')
    expect(marker).toHaveClass('text-amber-700')
  })

  it('shows no No login marker when noLogin is true but one thread is not 401', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 401, durationMs: 15, responseBody: '{"message":"Unauthenticated."}', firedAtMs: 100 },
        { threadIndex: 1, status: 'success', responseStatus: 201, durationMs: 12, responseBody: '{"id":"1"}', firedAtMs: 100.2 },
      ],
    })
    render(<ScenarioStepRunView step={step} index={0} noLogin />)
    expect(screen.queryByText('No login')).not.toBeInTheDocument()
  })

  it('shows no No login marker when all threads are 401 but noLogin is false', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 401, durationMs: 15, responseBody: '{"message":"Unauthenticated."}', firedAtMs: 100 },
        { threadIndex: 1, status: 'error', responseStatus: 401, durationMs: 12, responseBody: '{"message":"Unauthenticated."}', firedAtMs: 100.2 },
      ],
    })
    render(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.queryByText('No login')).not.toBeInTheDocument()
  })

  it('shows no No login marker when threads are still pending', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 401, durationMs: 15, responseBody: '{"message":"Unauthenticated."}', firedAtMs: 100 },
        { threadIndex: 1, status: 'pending', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: null },
      ],
    })
    render(<ScenarioStepRunView step={step} index={0} noLogin />)
    expect(screen.queryByText('No login')).not.toBeInTheDocument()
  })

  it('shows no No login marker when threads are still running', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 401, durationMs: 15, responseBody: '{"message":"Unauthenticated."}', firedAtMs: 100 },
        { threadIndex: 1, status: 'running', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: 100.2 },
      ],
    })
    render(<ScenarioStepRunView step={step} index={0} noLogin />)
    expect(screen.queryByText('No login')).not.toBeInTheDocument()
  })

  it('shows no No login marker when a thread has status 0 (network error)', () => {
    const step = makeStep({
      threads: [
        { threadIndex: 0, status: 'error', responseStatus: 401, durationMs: 15, responseBody: '{"message":"Unauthenticated."}', firedAtMs: 100 },
        { threadIndex: 1, status: 'error', responseStatus: 0, durationMs: 12, responseBody: null, firedAtMs: 100.2 },
      ],
    })
    render(<ScenarioStepRunView step={step} index={0} noLogin />)
    expect(screen.queryByText('No login')).not.toBeInTheDocument()
  })

  // ── Thread colours follow the rules (UX-workflow-expected-status-red) ───────

  it('colours every dot green for a passing expected-409 race', () => {
    const threads = [
      { threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 20, responseBody: null, firedAtMs: 100 },
      ...[1, 2, 3, 4].map((i) => ({ threadIndex: i, status: 'error' as const, responseStatus: 409, durationMs: 18, responseBody: null, firedAtMs: 100 })),
    ]
    const step = makeStep({
      threads,
      assertionResults: { perThread: threads.map(() => []), batch: [{ pass: true, label: 'exactly 4 responses with status 409' }] },
    })
    const { container } = render(<ScenarioStepRunView step={step} index={0} />)
    const chips = Array.from(container.querySelectorAll('button')).filter((b) => /Thread \d/.test(b.getAttribute('aria-label') ?? ''))
    expect(chips).toHaveLength(5)
    for (const chip of chips) {
      const dot = chip.querySelector('span.rounded-full')!
      expect(dot.className).toContain('bg-green-500')
      expect(dot.className).not.toContain('bg-red-500')
    }
  })

  it('colours every dot amber for a failed batch rule and shows the verdict above the chips', () => {
    const threads = [
      { threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 20, responseBody: null, firedAtMs: 100 },
      ...[1, 2, 3, 4].map((i) => ({ threadIndex: i, status: 'error' as const, responseStatus: 409, durationMs: 18, responseBody: null, firedAtMs: 100 })),
    ]
    const step = makeStep({
      threads,
      assertionResults: { perThread: threads.map(() => []), batch: [{ pass: false, label: 'exactly 4 responses with status 409' }] },
    })
    const { container } = render(<ScenarioStepRunView step={step} index={0} />)
    const chips = Array.from(container.querySelectorAll('button')).filter((b) => /Thread \d/.test(b.getAttribute('aria-label') ?? ''))
    expect(chips).toHaveLength(5)
    for (const chip of chips) {
      const dot = chip.querySelector('span.rounded-full')!
      expect(dot.className).toContain('bg-orange-500')
    }
    const verdict = screen.getByText('exactly 4 responses with status 409')
    expect(verdict.compareDocumentPosition(chips[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const bar = container.querySelector('[data-testid="concurrency-bar-1"]')
    expect(bar?.className).toContain('bg-orange-500')
  })

  it('keeps a red dot for a 422 thread when there are no rules', () => {
    const step = makeStep({
      threads: [{ threadIndex: 0, status: 'error', responseStatus: 422, durationMs: 38, responseBody: null, firedAtMs: 100 }],
    })
    const { container } = render(<ScenarioStepRunView step={step} index={0} />)
    const chips = Array.from(container.querySelectorAll('button')).filter((b) => /Thread \d/.test(b.getAttribute('aria-label') ?? ''))
    const dot = chips[0].querySelector('span.rounded-full')!
    expect(dot.className).toContain('bg-red-500')
  })

  it('colours a dot red when a per-thread rule fails', () => {
    const threads = [
      { threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 20, responseBody: null, firedAtMs: 100 },
      { threadIndex: 1, status: 'success' as const, responseStatus: 409, durationMs: 18, responseBody: null, firedAtMs: 100 },
    ]
    const step = makeStep({
      threads,
      assertionResults: {
        perThread: [[{ pass: true, label: 'status eq 201' }], [{ pass: false, label: 'status eq 201' }]],
        batch: [{ pass: true, label: 'exactly 1 responses with status 201' }],
      },
    })
    const { container } = render(<ScenarioStepRunView step={step} index={0} />)
    const chips = Array.from(container.querySelectorAll('button')).filter((b) => /Thread \d/.test(b.getAttribute('aria-label') ?? ''))
    const dot1 = chips[1].querySelector('span.rounded-full')!
    expect(dot1.className).toContain('bg-red-500')
  })

  it('keeps settled threads neutral while rules are pending, then green once judged', () => {
    const threads = [
      { threadIndex: 0, status: 'success' as const, responseStatus: 201, durationMs: 20, responseBody: null, firedAtMs: 100 },
      { threadIndex: 1, status: 'error' as const, responseStatus: 409, durationMs: 18, responseBody: null, firedAtMs: 100 },
    ]
    const pendingStep = makeStep({ threads })
    const { container, rerender } = render(<ScenarioStepRunView step={pendingStep} index={0} rulesPending />)
    const chips = Array.from(container.querySelectorAll('button')).filter((b) => /Thread \d/.test(b.getAttribute('aria-label') ?? ''))
    for (const chip of chips) {
      const dot = chip.querySelector('span.rounded-full')!
      expect(dot.className).toContain('bg-muted-foreground')
    }
    const bar = container.querySelector('[data-testid="concurrency-bar-0"]')
    expect(bar?.className).toContain('bg-muted-foreground')

    const judgedStep = makeStep({
      threads,
      assertionResults: {
        perThread: [[], []],
        batch: [{ pass: true, label: 'exactly 1 responses with status 201' }],
      },
    })
    rerender(<ScenarioStepRunView step={judgedStep} index={0} />)
    const chips2 = Array.from(container.querySelectorAll('button')).filter((b) => /Thread \d/.test(b.getAttribute('aria-label') ?? ''))
    for (const chip of chips2) {
      const dot = chip.querySelector('span.rounded-full')!
      expect(dot.className).toContain('bg-green-500')
    }
  })

  it('does not stay grey for a finished run even when rules exist now (rulesPending false)', () => {
    const threads = [
      { threadIndex: 0, status: 'error' as const, responseStatus: 409, durationMs: 18, responseBody: null, firedAtMs: 100 },
    ]
    const step = makeStep({ threads })
    const { container } = render(<ScenarioStepRunView step={step} index={0} rulesPending={false} />)
    const chips = Array.from(container.querySelectorAll('button')).filter((b) => /Thread \d/.test(b.getAttribute('aria-label') ?? ''))
    const dot = chips[0].querySelector('span.rounded-full')!
    expect(dot.className).not.toContain('bg-muted-foreground')
    expect(dot.className).toContain('bg-red-500')
  })

  // ── Run verdict marks (UX-workflow-run-view-scan) ─────────────────────────────

  it('shows Step failed and data-run-failure on a failed step', () => {
    const step = makeStep({
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
    })
    const { container } = render(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.getByLabelText('Step failed')).toBeInTheDocument()
    expect(container.firstChild).toHaveAttribute('data-run-failure', 'true')
  })

  it('shows Step passed and no data-run-failure on a passing step', () => {
    const step = makeStep({
      assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
    })
    const { container } = render(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.getByLabelText('Step passed')).toBeInTheDocument()
    expect(container.firstChild).not.toHaveAttribute('data-run-failure')
  })

  it('shows Step error on a status-0 step', () => {
    const step = makeStep({
      threads: [{ threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 12, responseBody: null, firedAtMs: 100 }],
    })
    render(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.getByLabelText('Step error')).toBeInTheDocument()
  })

  it('shows no mark on a step without rules, but does show one once rules exist', () => {
    const ruled = makeStep({
      assertionResults: { perThread: [[{ pass: true, label: 'status eq 201' }]], batch: [] },
    })
    const { unmount } = render(<ScenarioStepRunView step={ruled} index={0} />)
    expect(screen.getByLabelText('Step passed')).toBeInTheDocument()
    unmount()

    const ruleless = makeStep()
    render(<ScenarioStepRunView step={ruleless} index={0} />)
    expect(screen.queryByLabelText('Step passed')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Step failed')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Step error')).not.toBeInTheDocument()
  })

  it('shows no mark while rulesPending, but shows it once judged', () => {
    const step = makeStep({
      assertionResults: { perThread: [[{ pass: false, label: 'status eq 201' }]], batch: [] },
    })
    const { rerender } = render(<ScenarioStepRunView step={step} index={0} rulesPending />)
    expect(screen.queryByLabelText('Step failed')).not.toBeInTheDocument()

    rerender(<ScenarioStepRunView step={step} index={0} />)
    expect(screen.getByLabelText('Step failed')).toBeInTheDocument()
  })

  it('renders no concurrency-bar for a 1-thread step but still for a 2-thread step', () => {
    const single = makeStep({
      threads: [{ threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 42, responseBody: null, firedAtMs: 100 }],
    })
    const { unmount } = render(<ScenarioStepRunView step={single} index={0} />)
    expect(document.body.querySelectorAll('[data-testid^="concurrency-bar-"]')).toHaveLength(0)
    unmount()

    render(<ScenarioStepRunView step={makeStep()} index={0} />)
    expect(document.body.querySelectorAll('[data-testid^="concurrency-bar-"]')).toHaveLength(2)
  })
})
