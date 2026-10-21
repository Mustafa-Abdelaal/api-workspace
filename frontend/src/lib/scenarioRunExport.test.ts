import { describe, expect, it } from 'vitest'
import { scenarioRunExportJson, scenarioRunFileName, scenarioRunJUnitXml } from '@/lib/scenarioRunExport'
import type { ScenarioRun, ScenarioStepRun } from '@/types/scenario'

const TOKEN = 'pms_live_7f3a9c2e41b8d6'

function step(overrides: Partial<ScenarioStepRun> = {}): ScenarioStepRun {
  return {
    stepId: 'step-1',
    label: 'Log in',
    blocking: true,
    request: { method: 'POST', url: 'https://api.example.com/login' },
    threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 120, responseBody: '{"ok":true}', firedAtMs: 1 }],
    assertionResults: { perThread: [[{ pass: true, label: 'status eq 200' }]], batch: [] },
    ...overrides,
  }
}

function run(steps: ScenarioStepRun[], overrides: Partial<ScenarioRun> = {}): ScenarioRun {
  return {
    id: 'run-1',
    scenario_suite_id: 'suite-1',
    created_by: 'user-1',
    created_by_name: 'Alice',
    environment_name: 'Staging',
    passed: true,
    started_at: '2026-10-21T09:30:00.000000Z',
    finished_at: '2026-10-21T09:30:01.500000Z',
    steps,
    thread_variables: {},
    created_at: '2026-10-21T09:30:02.000000Z',
    ...overrides,
  }
}

describe('scenarioRunFileName', () => {
  it('names the file after the workflow and when the run started', () => {
    expect(scenarioRunFileName('Checkout / Race!', run([]), 'json')).toBe('checkout-race-run-2026-10-21T09-30-00.json')
    expect(scenarioRunFileName('***', run([]), 'xml')).toBe('workflow-run-2026-10-21T09-30-00.xml')
  })
})

describe('scenarioRunExportJson', () => {
  it('exports the run with its outcome, and masks credentials a run saved before masking still holds', () => {
    const exported = scenarioRunExportJson(
      run([step({ threads: [{ threadIndex: 0, status: 'success', responseStatus: 200, durationMs: 5, responseBody: `{"access_token":"${TOKEN}"}`, firedAtMs: 1 }] })], {
        thread_variables: { authToken: TOKEN, cartId: 'cart-42' },
      }),
      'Checkout',
    )

    expect(exported).not.toContain(TOKEN)
    const parsed = JSON.parse(exported)
    expect(parsed).toMatchObject({
      format: 'postboy-workflow-run',
      workflow: 'Checkout',
      environment: 'Staging',
      run_by: 'Alice',
      outcome: 'passed',
      thread_variables: { authToken: '[redacted]', cartId: 'cart-42' },
    })
    expect(parsed.steps[0].threads[0].responseBody).toBe('{"access_token":"[redacted]"}')
  })
})

describe('scenarioRunJUnitXml', () => {
  it('writes one test case per step, with a failure for a failed rule and an error for no response', () => {
    const xml = scenarioRunJUnitXml(
      run([
        step(),
        step({
          stepId: 'step-2',
          label: 'Redeem <coupon> & pay',
          threads: [
            { threadIndex: 0, status: 'success', responseStatus: 201, durationMs: 40, responseBody: null, firedAtMs: 1 },
            { threadIndex: 1, status: 'error', responseStatus: 201, durationMs: 55, responseBody: null, firedAtMs: 1 },
          ],
          assertionResults: { perThread: [[], []], batch: [{ pass: false, label: 'exactly 1 responses with status 201 — got 2' }] },
        }),
        step({
          stepId: 'step-3',
          label: 'Report',
          threads: [{ threadIndex: 0, status: 'error', responseStatus: 0, durationMs: 3, responseBody: null, firedAtMs: 1 }],
          assertionResults: undefined,
        }),
      ]),
      'Checkout',
    )

    expect(xml).toContain('<testsuites name="Checkout" tests="3" failures="1" errors="1" skipped="0" time="1.500">')
    expect(xml).toContain('<testsuite name="Checkout (Staging)"')
    expect(xml).toContain('<testcase name="1. Log in" classname="Checkout" time="0.120">')
    expect(xml).toContain('<testcase name="2. Redeem &lt;coupon&gt; &amp; pay" classname="Checkout" time="0.055">')
    expect(xml).toContain('<failure message="exactly 1 responses with status 201 — got 2">')
    expect(xml).toContain('<error message="1 of 1 threads got no response.">')
    expect(xml).toContain('POST https://api.example.com/login')
    expect(xml).toContain('Responses: 2 × 201')
  })

  it("doesn't fail the report for a Continue on failure step, and masks what it reports", () => {
    const xml = scenarioRunJUnitXml(
      run([
        step({
          blocking: false,
          request: { method: 'GET', url: `https://api.example.com/me?api_key=${TOKEN}` },
          threads: [{ threadIndex: 0, status: 'error', responseStatus: 401, durationMs: 9, responseBody: null, firedAtMs: 1 }],
          assertionResults: { perThread: [[{ pass: false, label: 'Expected status to be 200 — got 401' }]], batch: [] },
        }),
      ], { thread_variables: { api_key: TOKEN } }),
      'Checkout',
    )

    expect(xml).toContain('failures="0" errors="0"')
    expect(xml).not.toContain('<failure')
    expect(xml).toContain('Expected status to be 200 — got 401 (1 of 1 threads)')
    expect(xml).toContain("Continue on failure is on: this step&apos;s failures don&apos;t fail the run.")
    expect(xml).not.toContain(TOKEN)
  })

  it('times a run the server kept to the second by its steps', () => {
    const xml = scenarioRunJUnitXml(run([step(), step({ stepId: 'step-2' })], { finished_at: '2026-10-21T09:30:00.000000Z' }), 'Checkout')
    expect(xml).toContain('tests="2" failures="0" errors="0" skipped="0" time="0.240"')
  })

  it('writes well-formed XML whatever the labels hold', () => {
    const nasty = `a&b<c>d"e'f\u0001g]]>h\uD800i￾j😀`
    const xml = scenarioRunJUnitXml(
      run([step({ label: nasty, assertionResults: { perThread: [[{ pass: false, label: nasty }]], batch: [] } })]),
      nasty,
    )
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0)
    const testcase = doc.getElementsByTagName('testcase')[0]
    expect(testcase.getAttribute('name')).toBe(`1. a&b<c>d"e'fg]]>hij😀`)
    expect(doc.getElementsByTagName('failure')[0].getAttribute('message')).toBe(`a&b<c>d"e'fg]]>hij😀 (1 of 1 threads)`)
  })

  it('marks a step the run stopped before as skipped', () => {
    const xml = scenarioRunJUnitXml(
      run([step({ threads: [{ threadIndex: 0, status: 'pending', responseStatus: null, durationMs: null, responseBody: null, firedAtMs: null }], assertionResults: undefined })]),
      'Checkout',
    )
    expect(xml).toContain('skipped="1"')
    expect(xml).toContain('<skipped message="The run stopped before this step finished."/>')
  })
})
