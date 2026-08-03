import { beforeEach, describe, it, expect } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { resetScenarioRunStore } from '@/stores/scenarioRunStore'
import type { ScenarioSuite } from '@/types/scenario'
import { useRunScenarioSuite } from './useRunScenarioSuite'

const STEP_ONE_URL = 'https://api.example.com/step-one'
const STEP_TWO_URL = 'https://api.example.com/step-two'

const suite: ScenarioSuite = {
  id: 'suite-1',
  project_id: 'proj-1',
  created_by: 'user-1',
  name: 'Two Step',
  description: null,
  thread_count: 2,
  delay_ms: 0,
  steps: [
    {
      id: 'step-1',
      scenario_suite_id: 'suite-1',
      sort_order: 0,
      label: 'Step One',
      method: 'GET',
      url: STEP_ONE_URL,
      headers: null,
      body: null,
      assertions: null,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'step-2',
      scenario_suite_id: 'suite-1',
      sort_order: 1,
      label: 'Step Two',
      method: 'GET',
      url: STEP_TWO_URL,
      headers: null,
      body: null,
      assertions: null,
      created_at: '',
      updated_at: '',
    },
  ],
  created_at: '',
  updated_at: '',
}

describe('useRunScenarioSuite', () => {
  beforeEach(() => {
    resetScenarioRunStore()
  })

  it('starts with isRunning = false and no run', () => {
    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    expect(result.current.isRunning).toBe(false)
    expect(result.current.run).toBeUndefined()
  })

  it('fires thread_count requests per step and records success results', async () => {
    let stepOneCalls = 0
    let stepTwoCalls = 0
    server.use(
      http.get(STEP_ONE_URL, () => {
        stepOneCalls++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => {
        stepTwoCalls++
        return HttpResponse.json({ ok: true }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.execute()
    })

    expect(stepOneCalls).toBe(2)
    expect(stepTwoCalls).toBe(2)
    expect(result.current.run?.status).toBe('done')
    expect(result.current.run?.steps[0].threads.every((t) => t.status === 'success' && t.responseStatus === 200)).toBe(true)
    expect(result.current.run?.steps[1].threads.every((t) => t.status === 'success' && t.responseStatus === 201)).toBe(true)
  })

  it('does not fire step two until step one has fully resolved', async () => {
    const resolveStepOneCalls: Array<() => void> = []
    let stepTwoCalls = 0
    server.use(
      http.get(STEP_ONE_URL, () =>
        new Promise<Response>((res) => {
          resolveStepOneCalls.push(() => res(HttpResponse.json({ ok: true }, { status: 200 }) as unknown as Response))
        }),
      ),
      http.get(STEP_TWO_URL, () => {
        stepTwoCalls++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    act(() => {
      void result.current.execute()
    })

    await waitFor(() => expect(resolveStepOneCalls).toHaveLength(2))
    expect(stepTwoCalls).toBe(0)

    resolveStepOneCalls.forEach((resolve) => resolve())

    await waitFor(() => expect(stepTwoCalls).toBe(2))
    await waitFor(() => expect(result.current.run?.status).toBe('done'))
  })

  it('records error status for non-2xx responses', async () => {
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ message: 'Conflict' }, { status: 409 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.execute()
    })

    expect(result.current.run?.steps[0].threads.every((t) => t.status === 'error' && t.responseStatus === 409)).toBe(true)
  })

  it('re-entrant guard: calling execute while already running does not double-fire', async () => {
    let stepOneCalls = 0
    const resolveStepOneCalls: Array<() => void> = []
    server.use(
      http.get(STEP_ONE_URL, () => {
        stepOneCalls++
        return new Promise<Response>((res) => {
          resolveStepOneCalls.push(() => res(HttpResponse.json({ ok: true }, { status: 200 }) as unknown as Response))
        })
      }),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    act(() => {
      void result.current.execute()
    })
    await waitFor(() => expect(result.current.isRunning).toBe(true))

    act(() => {
      void result.current.execute()
    })

    expect(stepOneCalls).toBe(2) // still just the first call's thread_count, not doubled

    resolveStepOneCalls.forEach((resolve) => resolve())
    await waitFor(() => expect(result.current.run?.status).toBe('done'))
  })

  it('reset clears the run back to undefined', async () => {
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.execute()
    })
    expect(result.current.run).toBeDefined()

    act(() => result.current.reset())
    expect(result.current.run).toBeUndefined()
  })
})
