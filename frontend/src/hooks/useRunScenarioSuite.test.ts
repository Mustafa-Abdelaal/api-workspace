import { beforeEach, describe, it, expect, vi } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, clearSessionOnLogout } from '@/lib/store'
import { resetScenarioRunStore, useScenarioRunStore } from '@/stores/scenarioRunStore'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import { mockUser, mockProjects, mockEndpoints, mockGlobalVariables, setMockGlobalVariables, mockVariableOverrides, setMockVariableOverrides, authAreasHandler, makeAuthArea, makeAuthLogin } from '@/test/handlers'
import { authAreasQueryKey } from '@/features/projects/queries/useAuthAreas'
import { globalVariableQueryKey, variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { projectVariableQueryKey } from '@/features/variables/queries/useProjectVariables'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import type { ScenarioSuite } from '@/types/scenario'
import { computeRunOutcome } from '@/lib/scenarioRunOutcome'
import { countGreenStreak } from '@/lib/scenarioFinishEffect'
import { useRunScenarioSuite } from './useRunScenarioSuite'

const API = 'http://localhost:8000/api'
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
      path_params: null,
      endpoint_id: null,
      sort_order: 0,
      label: 'Step One',
      method: 'GET',
      url: STEP_ONE_URL,
      headers: null,
      body: null,
      assertions: null,
      extract: null,
      thread_count: null,
      delay_ms: null,
      auth_type: null,
      auth_config: null,
      blocking: true,
      enabled: true,
      auth_login_id: null,
      endpoint_private_to: null,
      detached_from: null,
      detached_dismissed_by_name: null,
      detached_dismissed_at: null,
      created_at: '',
      updated_at: '',
    },
    {
      id: 'step-2',
      scenario_suite_id: 'suite-1',
      path_params: null,
      endpoint_id: null,
      sort_order: 1,
      label: 'Step Two',
      method: 'GET',
      url: STEP_TWO_URL,
      headers: null,
      body: null,
      assertions: null,
      extract: null,
      thread_count: null,
      delay_ms: null,
      auth_type: null,
      auth_config: null,
      blocking: true,
      enabled: true,
      auth_login_id: null,
      endpoint_private_to: null,
      detached_from: null,
      detached_dismissed_by_name: null,
      detached_dismissed_at: null,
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
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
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

  it('gives each thread its own built-in values, and records every one it sent as a credential', async () => {
    const urls: string[] = []
    const tokens: string[] = []
    server.use(
      http.get(STEP_ONE_URL, ({ request }) => {
        urls.push(request.url)
        tokens.push((request.headers.get('Authorization') ?? '').replace('Bearer ', ''))
        return HttpResponse.json({ ok: true })
      }),
    )
    const dynamicSuite: ScenarioSuite = {
      ...suite,
      steps: [{
        ...suite.steps[0],
        url: `${STEP_ONE_URL}?id={{$guid}}`,
        auth_type: 'bearer',
        auth_config: { type: 'bearer', token: '{{$guid}}' },
      }],
    }

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(dynamicSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(urls).toHaveLength(2)
    expect(urls[0]).not.toBe(urls[1])
    expect(tokens[0]).not.toBe(tokens[1])
    expect(result.current.run?.sentCredentials).toEqual(expect.arrayContaining(tokens))
  })

  // P0 regression — a custom-mode step's scheme-less url (e.g. typed as a bare path,
  // or a host with no protocol) must be combined with the project's base URL the same
  // way the single-request builder (useExecuteRequest.ts) does, instead of reaching
  // dispatch() unresolved and silently getting resolved against the app's own origin
  // by fetch() (found live: a step url of `rx-stg.isupply.tech/api/v1/pos/cart` fired
  // against `http://localhost:5173/rx-stg.isupply.tech/api/v1/pos/cart` instead).
  it("combines a step's scheme-less url with the project's base URL before dispatching", async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], id: 'proj-1', base_url: 'https://api.example.com/v1' }] }),
      ),
    )
    let called = false
    server.use(
      http.get('https://api.example.com/v1/pos/cart', () => {
        called = true
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )
    const bareUrlSuite: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [{ ...suite.steps[0], url: '/pos/cart' }],
    }

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(bareUrlSuite))
    await waitFor(() => expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined())
    await act(async () => {
      await result.current.execute()
    })

    expect(called).toBe(true)
    expect(result.current.run?.steps[0].threads[0].status).toBe('success')
  })

  it("tells the proxy which header a step's API key goes in", async () => {
    // Tests default `window.electronAPI` to a stub, which sends direct; `test/setup.ts` puts it back.
    delete (window as { electronAPI?: unknown }).electronAPI
    const sent: unknown[] = []
    server.use(
      http.post(`${API}/proxy/dispatch`, async ({ request }) => {
        sent.push(((await request.json()) as { credential_headers?: string[] }).credential_headers)
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 1 })
      }),
    )
    const keySuite: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [{ ...suite.steps[0], auth_type: 'api_key', auth_config: { type: 'api_key', keyHeader: 'X-Access-Code' } }],
    }

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(keySuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(sent).toEqual([['X-Access-Code']])
  })

  it("tells the proxy to wait as long as the step's endpoint says, and a custom step keeps the default", async () => {
    delete (window as { electronAPI?: unknown }).electronAPI
    const waits: Record<string, unknown> = {}
    server.use(
      http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [{ ...mockEndpoints[0], wait_seconds: 90 }] })),
      http.post(`${API}/proxy/dispatch`, async ({ request }) => {
        const body = (await request.json()) as { url: string; timeout_seconds?: number }
        waits[body.url] = body.timeout_seconds
        return HttpResponse.json({ status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 1 })
      }),
    )
    const waitSuite: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [{ ...suite.steps[0], endpoint_id: mockEndpoints[0].id }, suite.steps[1]],
    }

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(waitSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(waits).toEqual({ [STEP_ONE_URL]: 90, [STEP_TWO_URL]: undefined })
  })

  it("fails a path-only step with the missing-host message, and sends nothing, when the project has no base URL", async () => {
    let proxyCalled = false
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], id: 'proj-1', base_url: '' }] }),
      ),
      http.post(`${API}/proxy/dispatch`, () => {
        proxyCalled = true
        return HttpResponse.json({ status: 0, statusText: 'Could not resolve host: health', headers: {}, body: '', durationMs: 1 })
      }),
    )
    const pathOnlySuite: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [{ ...suite.steps[0], url: '/health' }],
    }

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(pathOnlySuite))
    await waitFor(() => expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined())
    await act(async () => {
      await result.current.execute()
    })

    const thread = result.current.run?.steps[0].threads[0]
    expect(thread?.status).toBe('error')
    expect(thread?.statusText).toContain('only a path (/health)')
    expect(proxyCalled).toBe(false)
  })

  it("merges the project's default headers into every step's request, without overriding an explicit step header of the same key", async () => {
    let stepOneHeaders: Headers | null = null
    let stepTwoHeaders: Headers | null = null
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: 'proj-1', key: 'Accept', value: 'application/json', order: 0 },
        ] }),
      ),
      http.get(STEP_ONE_URL, ({ request }) => {
        stepOneHeaders = request.headers
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, ({ request }) => {
        stepTwoHeaders = request.headers
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )
    const suiteWithExplicitAccept: ScenarioSuite = {
      ...suite,
      steps: [suite.steps[0], { ...suite.steps[1], headers: { Accept: 'text/plain' } }],
    }

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(suiteWithExplicitAccept))
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )
    await act(async () => {
      await result.current.execute()
    })

    expect(stepOneHeaders!.get('accept')).toBe('application/json')
    expect(stepTwoHeaders!.get('accept')).toBe('text/plain')
  })

  // Phase 6.2 P0-2: a duplicate project-default row (same key, different case) must
  // not put the same header on the wire twice.
  it('merges a project default header only once when the project has two rows differing only by key case', async () => {
    let stepOneHeaders: Headers | null = null
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: 'proj-1', key: 'Content-Type', value: 'application/json', order: 0 },
          { id: 'dh2', project_id: 'proj-1', key: 'content-type', value: 'application/json', order: 1 },
        ] }),
      ),
      http.get(STEP_ONE_URL, ({ request }) => {
        stepOneHeaders = request.headers
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )
    await act(async () => {
      await result.current.execute()
    })

    expect(stepOneHeaders!.get('content-type')).toBe('application/json')
  })

  // Audit F-H1/F-H2: a differently-cased header key must override an earlier write, not
  // survive as a second key that the Fetch `Headers` constructor then merges into one
  // comma-joined wire value — and the auto-set Content-Type must be one of the writes
  // this applies to, not exempt from it.

  it("overrides the auto-set Content-Type with the step's own lowercase content-type header, instead of merging both onto the wire", async () => {
    let stepOneHeaders: Headers | null = null
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
      http.post(STEP_ONE_URL, ({ request }) => {
        stepOneHeaders = request.headers
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )
    const suiteWithBody: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [{
        ...suite.steps[0],
        method: 'POST',
        headers: { 'content-type': 'application/xml' },
        body: { a: 1 },
      }],
    }

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(suiteWithBody))
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )
    await act(async () => {
      await result.current.execute()
    })

    expect(stepOneHeaders!.get('content-type')).toBe('application/xml')
  })

  it("overrides a project default header with the step's own header when they differ only by case", async () => {
    let stepOneHeaders: Headers | null = null
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: 'proj-1', key: 'ACCEPT', value: 'application/json', order: 0 },
        ] }),
      ),
      http.get(STEP_ONE_URL, ({ request }) => {
        stepOneHeaders = request.headers
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )
    const suiteWithLowercaseAccept: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [{ ...suite.steps[0], headers: { accept: 'text/plain' } }],
    }

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(suiteWithLowercaseAccept))
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )
    await act(async () => {
      await result.current.execute()
    })

    expect(stepOneHeaders!.get('accept')).toBe('text/plain')
  })

  it('stamps every thread with a firedAtMs timestamp captured before dispatch resolves', async () => {
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.execute()
    })

    const stepOneThreads = result.current.run?.steps[0].threads ?? []
    const stepTwoThreads = result.current.run?.steps[1].threads ?? []
    expect(stepOneThreads.every((t) => typeof t.firedAtMs === 'number')).toBe(true)
    expect(stepTwoThreads.every((t) => typeof t.firedAtMs === 'number')).toBe(true)

    // All threads within a step are captured synchronously in the same JS tick
    // (before any `await dispatch()` yields) — the spread should be a fraction of a ms,
    // well under this generous CI-safe bound.
    const stepOneSpread =
      Math.max(...stepOneThreads.map((t) => t.firedAtMs as number)) -
      Math.min(...stepOneThreads.map((t) => t.firedAtMs as number))
    expect(stepOneSpread).toBeLessThan(50)
  })

  it('anchors firedAtEpochMs to the run\'s own started_at, not to performance.timeOrigin at read time', async () => {
    // Phase 6.2 P2-12 follow-up: the concurrency timeline used to compute a thread's wall-clock
    // fire time as `performance.timeOrigin + firedAtMs` at RENDER time — since `timeOrigin` resets
    // every page load, reopening a run in a later session silently produced a plausible but wrong
    // time. `firedAtEpochMs` must be computed once, here, from the anchor pair (`startedAt` wall
    // clock + `performance.now()` captured in the same tick) — so it stays correct regardless of
    // what `performance.timeOrigin` happens to read later.
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const beforeEpochMs = Date.now()
    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.execute()
    })
    const afterEpochMs = Date.now()

    const allThreads = [...(result.current.run?.steps[0].threads ?? []), ...(result.current.run?.steps[1].threads ?? [])]
    expect(allThreads.length).toBeGreaterThan(0)
    for (const thread of allThreads) {
      expect(typeof thread.firedAtEpochMs).toBe('number')
      // A real wall-clock epoch, bounded by the test's own wall-clock window — not derived from
      // whatever `performance.timeOrigin` this test process happens to have.
      expect(thread.firedAtEpochMs as number).toBeGreaterThanOrEqual(beforeEpochMs - 1)
      expect(thread.firedAtEpochMs as number).toBeLessThanOrEqual(afterEpochMs + 1)
    }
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

  it('stops the run: step one\'s threads come back cancelled and step two never fires', async () => {
    let stepOneStarted = 0
    let stepTwoCalls = 0
    server.use(
      http.get(STEP_ONE_URL, async () => {
        stepOneStarted++
        await new Promise((resolve) => setTimeout(resolve, 5_000))
        return HttpResponse.json({ ok: true })
      }),
      http.get(STEP_TWO_URL, () => {
        stepTwoCalls++
        return HttpResponse.json({ ok: true })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    act(() => {
      void result.current.execute()
    })
    await waitFor(() => expect(stepOneStarted).toBe(2))

    act(() => result.current.cancel())

    await waitFor(() => expect(result.current.run?.status).toBe('done'))
    expect(stepTwoCalls).toBe(0)
    const stepOneThreads = result.current.run?.steps[0].threads ?? []
    expect(stepOneThreads.map((t) => t.responseStatus)).toEqual([0, 0])
    expect(result.current.run?.steps[1].threads.every((t) => t.status === 'pending')).toBe(true)
    expect(result.current.isRunning).toBe(false)
  })

  it('Stop still reaches the run after the Run view remounts, and the stopped run counts as a run error', async () => {
    let stepOneStarted = 0
    server.use(
      http.get(STEP_ONE_URL, async () => {
        stepOneStarted++
        await new Promise((resolve) => setTimeout(resolve, 5_000))
        return HttpResponse.json({ ok: true })
      }),
    )

    const first = renderHookWithProviders(() => useRunScenarioSuite(suite))
    act(() => {
      void first.result.current.execute()
    })
    await waitFor(() => expect(stepOneStarted).toBe(2))
    first.unmount()

    const second = renderHookWithProviders(() => useRunScenarioSuite(suite))
    expect(second.result.current.isRunning).toBe(true)
    act(() => second.result.current.cancel())

    await waitFor(() => expect(second.result.current.run?.status).toBe('done'))
    expect(computeRunOutcome(second.result.current.run?.steps ?? [], false)).toBe('run_error')
    expect(second.result.current.run?.steps[0].threads[0].statusText).toBe('Request cancelled')
  })

  // The Green streak is counted by the run hook when a run finishes, with no Run view mounted at all.
  describe('Green streak (counted with no Run view open)', () => {
    const streak = () => useUIStore.getState().greenStreaks[suite.id]

    async function runOnce(stepOneStatus: number) {
      server.use(
        http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: stepOneStatus })),
        http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      )
      const { result, unmount } = renderHookWithProviders(() => useRunScenarioSuite(suite))
      await act(async () => {
        await result.current.execute()
      })
      unmount()
    }

    it('grows with each passing run and resets to 0 on a failing one', async () => {
      await runOnce(200)
      expect(streak()).toBe(1)
      await runOnce(200)
      expect(streak()).toBe(2)
      await runOnce(500)
      expect(streak()).toBe(0)
    })

    it('a stopped run leaves the streak as it was', async () => {
      useUIStore.getState().setGreenStreak(suite.id, 2)
      server.use(
        http.get(STEP_ONE_URL, async () => {
          await new Promise((resolve) => setTimeout(resolve, 5_000))
          return HttpResponse.json({ ok: true })
        }),
      )
      const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
      act(() => {
        void result.current.execute()
      })
      await waitFor(() => expect(result.current.isRunning).toBe(true))
      act(() => result.current.cancel())
      await waitFor(() => expect(result.current.run?.status).toBe('done'))

      expect(streak()).toBe(2)
    })

    it('countGreenStreak changes nothing for a missing or still running run', () => {
      useUIStore.getState().setGreenStreak(suite.id, 3)

      countGreenStreak(suite.id)
      expect(streak()).toBe(3)

      useScenarioRunStore.setState({ runs: { [suite.id]: { status: 'running', steps: [], threadVariables: {} } } })
      countGreenStreak(suite.id)
      expect(streak()).toBe(3)
    })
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

  // ── Assertion evaluation ───────────────────────────────────────────────────

  const assertionSuite: ScenarioSuite = {
    id: 'suite-assertions',
    project_id: 'proj-1',
    created_by: 'user-1',
    name: 'Coupon Race',
    description: null,
    thread_count: 3,
    delay_ms: 0,
    steps: [
      {
        id: 'step-assert',
        scenario_suite_id: 'suite-assertions',
        path_params: null,
        endpoint_id: null,
        sort_order: 0,
        label: 'Redeem Coupon',
        method: 'POST',
        url: STEP_ONE_URL,
        headers: null,
        body: null,
        assertions: {
          perThread: [{ type: 'status', operator: 'eq', expected: 201 }],
          batch: [
            {
              type: 'statusDistribution',
              rules: [
                { status: 201, count: { operator: 'eq', expected: 1 } },
                { status: 422, count: { operator: 'eq', expected: 2 } },
              ],
            },
          ],
        },
        extract: null,
        thread_count: null,
        delay_ms: null,
        auth_type: null,
        auth_config: null,
        blocking: true,
        enabled: true,
        auth_login_id: null,
        endpoint_private_to: null,
        detached_from: null,
        detached_dismissed_by_name: null,
        detached_dismissed_at: null,
        created_at: '',
        updated_at: '',
      },
    ],
    created_at: '',
    updated_at: '',
  }

  it('evaluates perThread and batch assertions once all threads for a step resolve', async () => {
    let callCount = 0
    server.use(
      http.post(STEP_ONE_URL, () => {
        callCount++
        return callCount === 1
          ? HttpResponse.json({ ok: true }, { status: 201 })
          : HttpResponse.json({ message: 'Conflict' }, { status: 422 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(assertionSuite))
    await act(async () => {
      await result.current.execute()
    })

    const step = result.current.run?.steps[0]
    expect(step?.assertionResults?.perThread).toHaveLength(3)
    const perThreadPassCount = step?.assertionResults?.perThread.filter((results) => results[0].pass).length
    expect(perThreadPassCount).toBe(1)
    expect(step?.assertionResults?.batch.every((result) => result.pass)).toBe(true)
  })

  it('reports a failing batch assertion when more threads succeed than the rule allows', async () => {
    server.use(http.post(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 201 })))

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(assertionSuite))
    await act(async () => {
      await result.current.execute()
    })

    const step = result.current.run?.steps[0]
    expect(step?.assertionResults?.batch.some((r) => !r.pass)).toBe(true)
  })

  it('does not populate assertionResults for a step with no assertions configured', async () => {
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.execute()
    })

    expect(result.current.run?.steps[0].assertionResults).toBeUndefined()
  })

  // ── Matches-schema follows the bound endpoint's response shape (ADR 030) ──

  describe('schema assertion on a step bound to an endpoint', () => {
    const schemaField = {
      fieldable_type: 'resource' as const,
      required: true,
      nullable: false,
      default_value: null,
      example: null,
      description: null,
      enum_values: null,
      resource_id: null,
      created_at: '',
      updated_at: '',
    }

    function schemaSuite(endpointId: string | null, resourceId: string): ScenarioSuite {
      return {
        ...assertionSuite,
        id: `suite-schema-${endpointId ?? 'custom'}-${resourceId}`,
        thread_count: 1,
        steps: [
          {
            ...assertionSuite.steps[0],
            endpoint_id: endpointId,
            method: 'GET',
            assertions: { perThread: [{ type: 'schema', resourceId }] },
          },
        ],
      }
    }

    beforeEach(() => {
      server.use(
        http.get(`${API}/projects/:projectId/endpoints`, () =>
          HttpResponse.json({
            data: [{ id: 'endpoint-wrapped', resource_id: 'resource-user', response_shape: 'single', response_wrapped: true }],
          }),
        ),
        http.get(`${API}/resources/:resourceId/fields`, ({ params }) =>
          HttpResponse.json({
            data: [{ ...schemaField, id: `${String(params.resourceId)}-id`, fieldable_id: params.resourceId, name: 'id', type: 'string' }],
          }),
        ),
        http.get(`${API}/endpoints/:endpointId/response-fields`, ({ params }) =>
          HttpResponse.json({
            data: [{ ...schemaField, id: 'extra-message', fieldable_type: 'endpoint', fieldable_id: params.endpointId, name: 'message', type: 'string' }],
          }),
        ),
        http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { id: 'u-1' }, message: 'ok' })),
      )
    })

    async function runSchemaStep(target: ScenarioSuite) {
      const { result } = renderHookWithProviders(() => useRunScenarioSuite(target))
      await act(async () => {
        await result.current.execute()
      })
      return result.current.run?.steps[0].assertionResults?.perThread[0][0]
    }

    it("checks the endpoint's own Resource under data, with its extra fields beside it", async () => {
      const assertion = await runSchemaStep(schemaSuite('endpoint-wrapped', 'resource-user'))
      expect(assertion?.pass).toBe(true)
    })

    it('checks any other Resource at the root of the body', async () => {
      const assertion = await runSchemaStep(schemaSuite('endpoint-wrapped', 'resource-other'))
      expect(assertion?.pass).toBe(false)
      expect(assertion?.label).toContain('drift detected')
    })

    it('checks the Resource at the root of the body on a custom step', async () => {
      const assertion = await runSchemaStep(schemaSuite(null, 'resource-user'))
      expect(assertion?.pass).toBe(false)
    })

    it('fails as "contract not loaded" instead of rejecting the run when the contract fails to load', async () => {
      server.use(http.get(`${API}/resources/:resourceId/fields`, () => HttpResponse.json({ message: 'Server Error' }, { status: 500 })))

      const assertion = await runSchemaStep(schemaSuite('endpoint-wrapped', 'resource-user'))
      expect(assertion?.pass).toBe(false)
      expect(assertion?.label).toContain('contract not loaded')
    })

    it("fails as \"contract not loaded\" when the bound endpoint's shape can't be loaded, rather than guessing a root check", async () => {
      server.use(http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ message: 'Server Error' }, { status: 500 })))

      const assertion = await runSchemaStep(schemaSuite('endpoint-wrapped', 'resource-user'))
      expect(assertion?.pass).toBe(false)
      expect(assertion?.label).toContain('contract not loaded')
    })
  })

  // ── Shared Thread Variables ────────────────────────────────────────────────

  const extractSuite: ScenarioSuite = {
    id: 'suite-extract',
    project_id: 'proj-1',
    created_by: 'user-1',
    name: 'Coupon Race',
    description: null,
    thread_count: 1,
    delay_ms: 0,
    steps: [
      {
        id: 'step-extract-1',
        scenario_suite_id: 'suite-extract',
        path_params: null,
        endpoint_id: null,
        sort_order: 0,
        label: 'Redeem Coupon',
        method: 'GET',
        url: STEP_ONE_URL,
        headers: null,
        body: null,
        assertions: null,
        extract: [{ jsonPath: 'data.token', variableKey: 'couponToken' }],
        thread_count: null,
        delay_ms: null,
        auth_type: null,
        auth_config: null,
        blocking: true,
        enabled: true,
        auth_login_id: null,
        endpoint_private_to: null,
        detached_from: null,
        detached_dismissed_by_name: null,
        detached_dismissed_at: null,
        created_at: '',
        updated_at: '',
      },
      {
        id: 'step-extract-2',
        scenario_suite_id: 'suite-extract',
        path_params: null,
        endpoint_id: null,
        sort_order: 1,
        label: 'Use Coupon Token',
        method: 'GET',
        url: `${STEP_TWO_URL}?token={{couponToken}}`,
        headers: { Authorization: 'Bearer {{couponToken}}' },
        body: null,
        assertions: null,
        extract: null,
        thread_count: null,
        delay_ms: null,
        auth_type: null,
        auth_config: null,
        blocking: true,
        enabled: true,
        auth_login_id: null,
        endpoint_private_to: null,
        detached_from: null,
        detached_dismissed_by_name: null,
        detached_dismissed_at: null,
        created_at: '',
        updated_at: '',
      },
    ],
    created_at: '',
    updated_at: '',
  }

  it('extracts a variable from step one and interpolates it into step two url/headers', async () => {
    let capturedUrl = ''
    let capturedAuthHeader: string | null = null
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { token: 'abc123' } }, { status: 200 })),
      http.get(`${STEP_TWO_URL}*`, ({ request }) => {
        capturedUrl = request.url
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(extractSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(capturedUrl).toContain('token=abc123')
    expect(capturedAuthHeader).toBe('Bearer abc123')
    expect(result.current.run?.threadVariables).toEqual({ couponToken: 'abc123' })
  })

  it('leaves an unresolved {{variable}} marker in place when nothing extracted it', async () => {
    let capturedUrl = ''
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(`${STEP_TWO_URL}*`, ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(extractSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(capturedUrl).toContain('token={{couponToken}}')
  })

  // ── Pre-flight Unresolved-Variable Check (Phase 6.2 P0-5) ──────────────────

  it('blocks the run and fires zero requests when a step references a variable no scope or extract rule can ever resolve', async () => {
    let dispatchCount = 0
    const unresolvedSuite: ScenarioSuite = {
      ...suite,
      steps: [{ ...suite.steps[0], url: `${STEP_ONE_URL}?base={{raceBaseUrl}}` }, suite.steps[1]],
    }
    server.use(
      http.get(STEP_ONE_URL, () => {
        dispatchCount++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => {
        dispatchCount++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(unresolvedSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(dispatchCount).toBe(0)
    expect(result.current.run?.status).toBe('blocked')
    expect(result.current.run?.unresolvedVariables).toEqual(['raceBaseUrl'])
  })

  it('blocks the run and fires zero requests when a step url contains a bare {pathParam} (single-brace) token (2026-08-17 audit §2.5)', async () => {
    let dispatchCount = 0
    const pathParamSuite: ScenarioSuite = {
      ...suite,
      steps: [{ ...suite.steps[0], url: `${STEP_ONE_URL}/{id}` }, suite.steps[1]],
    }
    server.use(
      http.get(`${STEP_ONE_URL}/:id`, () => {
        dispatchCount++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => {
        dispatchCount++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(pathParamSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(dispatchCount).toBe(0)
    expect(result.current.run?.status).toBe('blocked')
    expect(result.current.run?.unresolvedVariables).toEqual(['{id}'])
  })

  it('blocks the run and fires zero requests when a step url has a :name path param with no value', async () => {
    let dispatchCount = 0
    const pathParamSuite: ScenarioSuite = {
      ...suite,
      steps: [{ ...suite.steps[0], url: `${STEP_ONE_URL}/:id`, path_params: { id: '' } }, suite.steps[1]],
    }
    server.use(
      http.get(STEP_TWO_URL, () => {
        dispatchCount++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(pathParamSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(dispatchCount).toBe(0)
    expect(result.current.run?.status).toBe('blocked')
    expect(result.current.run?.unresolvedVariables).toEqual([':id'])
  })

  it("dispatches a step to its url with the :name path param replaced by the step's value", async () => {
    let substitutedHits = 0
    const pathParamSuite: ScenarioSuite = {
      ...suite,
      steps: [{ ...suite.steps[0], url: `${STEP_ONE_URL}/:id`, path_params: { id: '42' } }, suite.steps[1]],
    }
    server.use(
      http.get(`${STEP_ONE_URL}/42`, () => {
        substitutedHits++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(pathParamSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(result.current.run?.status).not.toBe('blocked')
    expect(substitutedHits).toBeGreaterThan(0)
  })

  it('recomputes unresolvedVariables live as global variables change, without requiring another execute() call (Phase 6.2 stale-banner regression)', async () => {
    const unresolvedSuite: ScenarioSuite = {
      ...suite,
      steps: [{ ...suite.steps[0], url: `${STEP_ONE_URL}?base={{raceBaseUrl}}` }, suite.steps[1]],
    }

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(unresolvedSuite))

    // Reflects the unresolved variable immediately — even before any execute() call — since
    // this is now a memoized live value, not something only populated by a blocked run.
    expect(result.current.unresolvedVariables).toEqual(['raceBaseUrl'])

    // Saved from elsewhere (e.g. the Variables panel) — the global list refetches.
    setMockGlobalVariables([{ key: 'raceBaseUrl', value: 'https://api.example.com' }])
    await act(() => queryClient.invalidateQueries({ queryKey: globalVariableQueryKey }))

    // Fixing the variable and reopening/re-rendering — with no execute() call in between —
    // clears the stale unresolved state, unlike the pre-fix version where the blocked banner
    // only recomputed inside execute() and stayed stale until Run was clicked again.
    await waitFor(() => expect(result.current.unresolvedVariables).toEqual([]))
  })

  it("blocks a suite referencing a variable that only a LATER step's extract rule declares (used before defined)", async () => {
    let dispatchCount = 0
    const usedBeforeDefinedSuite: ScenarioSuite = {
      ...extractSuite,
      steps: [extractSuite.steps[1], extractSuite.steps[0]],
    }
    server.use(
      http.get(`${STEP_TWO_URL}*`, () => {
        dispatchCount++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_ONE_URL, () => {
        dispatchCount++
        return HttpResponse.json({ data: { token: 'abc123' } }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(usedBeforeDefinedSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(dispatchCount).toBe(0)
    expect(result.current.run?.status).toBe('blocked')
    expect(result.current.run?.unresolvedVariables).toEqual(['couponToken'])
  })

  it('an empty environment value falls back to the project variable of the same key in a run', async () => {
    let capturedUrl: string | null = null
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: 'proj-1', name: 'Env', is_active: true, created_at: '', updated_at: '' }] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [{ id: 'ev1', environment_id: 'env-1', key: 'greeting', value: null, created_at: '', updated_at: '' }] }),
      ),
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [{ id: 'pv1', project_id: 'proj-1', key: 'greeting', value: 'hello', created_at: '', updated_at: '' }] }),
      ),
      http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
      http.get(STEP_ONE_URL, ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    const greetingSuite: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [{ ...suite.steps[0], url: `${STEP_ONE_URL}?g={{greeting}}` }, suite.steps[1]],
    }

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(greetingSuite))
    await waitFor(() => {
      expect(queryClient.getQueryData(['project-variables', 'proj-1'])).toBeDefined()
      expect(queryClient.getQueryData(['environment-variables', 'env-1'])).toBeDefined()
    })
    await act(async () => {
      await result.current.execute()
    })

    expect(capturedUrl).toContain('g=hello')
  })

  it("does not resolve variables from a foreign project's active environment (cross-project leak guard)", async () => {
    // `env-2` belongs to a different project than this suite ('proj-1') — the globally
    // selected `activeEnvironmentId` must not silently govern a suite from another project.
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({
          data: [
            { id: 'v1', environment_id: 'env-2', key: 'raceBaseUrl', value: 'https://foreign.example.com', created_at: '', updated_at: '' },
          ],
        }),
      ),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-2' })

    const unresolvedSuite: ScenarioSuite = {
      ...suite,
      steps: [{ ...suite.steps[0], url: `${STEP_ONE_URL}?base={{raceBaseUrl}}` }, suite.steps[1]],
    }

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(unresolvedSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(result.current.run?.status).toBe('blocked')
    expect(result.current.run?.unresolvedVariables).toEqual(['raceBaseUrl'])
  })

  it('does not block a suite whose only {{var}} references are declared by an earlier step\'s extract rule', async () => {
    // Regression guard for the simulation itself: `extractSuite`'s step 2 references
    // `{{couponToken}}`, which only step 1's `extract` rule declares (not yet a real value
    // at pre-flight time) — this must NOT be treated as unresolved, matching the existing
    // "extracts a variable..." test's dispatching behavior above.
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { token: 'abc123' } }, { status: 200 })),
      http.get(`${STEP_TWO_URL}*`, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(extractSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(result.current.run?.status).toBe('done')
  })

  // ── Historical Audit Log persistence ───────────────────────────────────────

  it('persists a run record once the suite finishes, with computed passed + timestamps', async () => {
    let capturedBody: Record<string, unknown> | undefined
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ request, params }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        expect(params.suiteId).toBe(suite.id)
        return HttpResponse.json({ data: { id: 'run-1' } }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.execute()
    })

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody?.passed).toBeNull()
    expect(typeof capturedBody?.started_at).toBe('string')
    expect(typeof capturedBody?.finished_at).toBe('string')
    expect(Array.isArray(capturedBody?.steps)).toBe(true)
    expect((capturedBody?.steps as unknown[]).length).toBe(2)
    expect(capturedBody?.environment_name).toBeNull()
  })

  it("records each step's request line for the live view and History (UX-workflow-failed-step-no-response)", async () => {
    let capturedBody: { steps: Array<{ request?: { method: string; url: string } }> } | undefined
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })),
      http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ request }) => {
        capturedBody = (await request.json()) as typeof capturedBody
        return HttpResponse.json({ data: { id: 'run-1' } }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.execute()
    })

    expect(result.current.run?.steps[1].request).toEqual({ method: 'GET', url: STEP_TWO_URL })
    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody?.steps.map((step) => step.request)).toEqual([
      { method: 'GET', url: STEP_ONE_URL },
      { method: 'GET', url: STEP_TWO_URL },
    ])
  })

  it('saves a login token masked in History but keeps it for the live run (UX-workflow-secrets-in-run-history)', async () => {
    const TOKEN = 'pms_live_7f3a9c2e41b8d6'
    const loginSuite: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [
        { ...suite.steps[0], label: 'Log in', extract: [{ jsonPath: 'data.token', variableKey: 'session', scope: 'workflow' }] },
        {
          ...suite.steps[1],
          label: 'Echo',
          auth_type: 'bearer',
          auth_config: { type: 'bearer', token: '{{session}}' },
          assertions: { perThread: [{ type: 'field', path: 'echo', operator: 'eq', expected: 'x' }] },
        },
      ],
    }
    let capturedBody:
      | {
          thread_variables: Record<string, string>
          steps: Array<{ threads: Array<{ responseBody: string | null }>; assertionResults?: { perThread: Array<Array<{ label: string }>> } }>
        }
      | undefined
    let sentAuthorization: string | null = null
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { token: TOKEN, refresh_token: 'refresh-secret-value' } }, { status: 200 })),
      http.get(STEP_TWO_URL, ({ request }) => {
        sentAuthorization = request.headers.get('Authorization')
        return HttpResponse.json({ echo: `Bearer ${TOKEN}` }, { status: 200 })
      }),
      http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ request }) => {
        capturedBody = (await request.json()) as typeof capturedBody
        return HttpResponse.json({ data: { id: 'run-1' } }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(loginSuite))
    await act(async () => {
      await result.current.execute()
    })

    // The wire and the live view keep the real value.
    expect(sentAuthorization).toBe(`Bearer ${TOKEN}`)
    expect(result.current.run?.threadVariables.session).toBe(TOKEN)
    // Kept on the live run so the Run view masks what History saves.
    expect(result.current.run?.sentCredentials).toEqual([`Bearer ${TOKEN}`, TOKEN])
    await waitFor(() => expect(capturedBody).toBeDefined())
    // `session` is used as the Bearer token, so it is secret though its name isn't.
    expect(capturedBody?.thread_variables).toEqual({ session: '[redacted]' })
    const stored = JSON.stringify(capturedBody?.steps)
    expect(stored).not.toContain(TOKEN)
    expect(stored).not.toContain('refresh-secret-value')
    expect(capturedBody?.steps[0].threads[0].responseBody).toBe('{"data":{"token":"[redacted]","refresh_token":"[redacted]"}}')
    // The whole `Authorization` value it sent is masked where a response echoes it.
    expect(capturedBody?.steps[1].threads[0].responseBody).toBe('{"echo":"[redacted]"}')
    expect(capturedBody?.steps[1].assertionResults?.perThread[0][0].label).toContain('[redacted]')
  })

  it('saves a run variable masked in History when its Secret switch is on, though its name looks harmless (VAR-SECRET-FLAG)', async () => {
    const pinSuite: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [
        { ...suite.steps[0], extract: [
          { jsonPath: 'data.pin', variableKey: 'pin', scope: 'workflow' },
          { jsonPath: 'data.cart', variableKey: 'cartId', scope: 'workflow' },
        ] },
        suite.steps[1],
      ],
    }
    let capturedBody: { thread_variables: Record<string, string> } | undefined
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [{ id: 'pv1', project_id: 'proj-1', key: 'pin', value: '', is_secret: true, created_at: '', updated_at: '' }] }),
      ),
      http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { pin: '482913', cart: 'cart-77' } }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ request }) => {
        capturedBody = (await request.json()) as typeof capturedBody
        return HttpResponse.json({ data: { id: 'run-1' } }, { status: 201 })
      }),
    )

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(pinSuite))
    await waitFor(() => expect(queryClient.getQueryData(projectVariableQueryKey('proj-1'))).toBeDefined())
    await act(async () => {
      await result.current.execute()
    })

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(result.current.run?.threadVariables.pin).toBe('482913')
    expect(capturedBody?.thread_variables).toEqual({ pin: '[redacted]', cartId: 'cart-77' })
  })

  it('persists the name of the environment the run used (ADR 037 §6.2)', async () => {
    let capturedBody: Record<string, unknown> | undefined
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: 'proj-1', name: 'staging', is_active: true, is_local: false, created_at: '', updated_at: '' }] }),
      ),
      http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { id: 'run-1' } }, { status: 201 })
      }),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
    await act(async () => {
      await result.current.execute()
    })

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody?.environment_name).toBe('staging')
    expect(result.current.run?.environmentName).toBe('staging')
  })

  it('persists passed: true when every configured assertion in the run passes', async () => {
    const allPassingSuite: ScenarioSuite = {
      ...assertionSuite,
      thread_count: 1,
      steps: [
        {
          ...assertionSuite.steps[0],
          assertions: {
            perThread: [{ type: 'status', operator: 'eq', expected: 201 }],
            batch: [
              { type: 'statusDistribution', rules: [{ status: 201, count: { operator: 'eq', expected: 1 } }] },
            ],
          },
        },
      ],
    }

    let capturedBody: Record<string, unknown> | undefined
    server.use(
      http.post(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 201 })),
      http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { id: 'run-1' } }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(allPassingSuite))
    await act(async () => {
      await result.current.execute()
    })

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody?.passed).toBe(true)
  })

  // ── Non-Blocking Step Flag (Phase 6.2 P1-11) ───────────────────────────────

  it('persists passed: true when only a non-blocking step\'s assertion fails', async () => {
    const nonBlockingSetupSuite: ScenarioSuite = {
      ...assertionSuite,
      thread_count: 1,
      steps: [
        {
          ...assertionSuite.steps[0],
          blocking: false,
          assertions: {
            perThread: [{ type: 'status', operator: 'eq', expected: 999 }],
            batch: [],
          },
        },
        {
          ...assertionSuite.steps[0],
          id: 'step-race',
          label: 'Redeem Coupon',
          assertions: {
            perThread: [{ type: 'status', operator: 'eq', expected: 201 }],
            batch: [],
          },
        },
      ],
    }

    let capturedBody: Record<string, unknown> | undefined
    server.use(
      http.post(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 201 })),
      http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { id: 'run-1' } }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(nonBlockingSetupSuite))
    await act(async () => {
      await result.current.execute()
    })

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody?.passed).toBe(true)
  })

  // ── Variable Extraction Persistence (Finding 8) ────────────────────────────

  it('persists an extracted variable with no scope to the active environment (default scope)', async () => {
    let capturedPayload: { key: string; value: string } | null = null
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { token: 'abc123' } }, { status: 200 })),
      http.get(`${STEP_TWO_URL}*`, () => HttpResponse.json({ ok: true }, { status: 200 })),
      // Must belong to `suite.project_id` ('proj-1') — `useGoverningEnvironment` only treats
      // `activeEnvironmentId` as governing when it's a member of the suite's own project's
      // environment list (Phase 6.2 P0-6).
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: 'proj-1', name: 'Env 1', is_active: true, created_at: '', updated_at: '' }] }),
      ),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        capturedPayload = (await request.json()) as { key: string; value: string }
        return HttpResponse.json(
          { data: { id: 'new-ev', environment_id: 'env-1', key: capturedPayload.key, value: capturedPayload.value, created_at: '', updated_at: '' } },
          { status: 201 },
        )
      }),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(extractSuite))
    // Let the suite-project-scoped environment membership check (Phase 6.2 P0-6) resolve
    // before firing execute() — mirrors a real Run dialog mount, which has time to settle
    // this query before a user can physically click Run.
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
    await act(async () => {
      await result.current.execute()
    })

    await waitFor(() => expect(capturedPayload).not.toBeNull())
    expect(capturedPayload!.key).toBe('couponToken')
    expect(capturedPayload!.value).toBe('abc123')
  })

  it('persists an extracted variable with scope: "project" to the project variable store', async () => {
    let capturedPayload: { key: string; value: string } | null = null
    const projectScopedSuite: ScenarioSuite = {
      ...extractSuite,
      steps: [
        { ...extractSuite.steps[0], extract: [{ jsonPath: 'data.token', variableKey: 'couponToken', scope: 'project' }] },
        extractSuite.steps[1],
      ],
    }
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { token: 'proj-val' } }, { status: 200 })),
      http.get(`${STEP_TWO_URL}*`, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.post(`${API}/projects/proj-1/variables`, async ({ request }) => {
        capturedPayload = (await request.json()) as { key: string; value: string }
        return HttpResponse.json(
          { data: { id: 'new-pv', project_id: 'proj-1', key: capturedPayload.key, value: capturedPayload.value, created_at: '', updated_at: '' } },
          { status: 201 },
        )
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(projectScopedSuite))
    await act(async () => {
      await result.current.execute()
    })

    await waitFor(() => expect(capturedPayload).not.toBeNull())
    expect(capturedPayload!.key).toBe('couponToken')
    expect(capturedPayload!.value).toBe('proj-val')
  })

  it('persists an extracted variable with scope: "global" to the global variable store', async () => {
    const globalScopedSuite: ScenarioSuite = {
      ...extractSuite,
      steps: [
        { ...extractSuite.steps[0], extract: [{ jsonPath: 'data.token', variableKey: 'couponToken', scope: 'global' }] },
        extractSuite.steps[1],
      ],
    }
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { token: 'global-val' } }, { status: 200 })),
      http.get(`${STEP_TWO_URL}*`, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(globalScopedSuite))
    await act(async () => {
      await result.current.execute()
    })

    await waitFor(() => {
      expect(mockGlobalVariables.some((v) => v.key === 'couponToken' && v.value === 'global-val')).toBe(true)
    })
  })

  it("saves a member who can't edit the project's env and project extractions to their own overrides, writing nothing shared (WF-ANY-01)", async () => {
    const sharedWrites: string[] = []
    const qaSuite: ScenarioSuite = {
      ...extractSuite,
      steps: [
        {
          ...extractSuite.steps[0],
          extract: [
            { jsonPath: 'data.token', variableKey: 'couponToken' },
            { jsonPath: 'data.token', variableKey: 'projectToken', scope: 'project' },
          ],
        },
        extractSuite.steps[1],
      ],
    }
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], id: 'proj-1', my_role: 'qa', my_can_edit: false }] }),
      ),
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-1', project_id: 'proj-1', name: 'Env 1', is_active: true, created_at: '', updated_at: '' }] }),
      ),
      http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { token: 'qa-val' } }, { status: 200 })),
      http.get(`${STEP_TWO_URL}*`, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.post(`${API}/environments/env-1/variables`, () => {
        sharedWrites.push('env')
        return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
      }),
      http.post(`${API}/projects/proj-1/variables`, () => {
        sharedWrites.push('project')
        return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
      }),
    )
    useUIStore.setState({ activeEnvironmentId: 'env-1' })

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(qaSuite))
    await waitFor(() => {
      expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined()
      expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined()
    })
    await act(async () => {
      await result.current.execute()
    })

    await waitFor(() => expect(mockVariableOverrides).toHaveLength(2))
    expect(mockVariableOverrides.find((o) => o.key === 'couponToken')).toMatchObject({
      project_id: 'proj-1',
      environment_id: 'env-1',
      value: 'qa-val',
    })
    expect(mockVariableOverrides.find((o) => o.key === 'projectToken')).toMatchObject({
      project_id: 'proj-1',
      environment_id: null,
      value: 'qa-val',
    })
    expect(sharedWrites).toEqual([])
  })

  it('keeps a workflow-scoped extraction inside the workflow: chained to the next step, written to no variable store (WF-06)', async () => {
    let capturedAuthHeader: string | null = null
    let storeWrites = 0
    const workflowScopedSuite: ScenarioSuite = {
      ...extractSuite,
      steps: [
        { ...extractSuite.steps[0], extract: [{ jsonPath: 'data.token', variableKey: 'couponToken', scope: 'workflow' }] },
        extractSuite.steps[1],
      ],
    }
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ data: { token: 'wf-val' } }, { status: 200 })),
      http.get(`${STEP_TWO_URL}*`, ({ request }) => {
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.post(`${API}/projects/proj-1/variables`, () => {
        storeWrites += 1
        return HttpResponse.json({}, { status: 201 })
      }),
      http.post(`${API}/environments/:id/variables`, () => {
        storeWrites += 1
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    // A same-named session override loses to the workflow's own value inside the workflow.
    useUIStore.setState({ sessionOverrides: { couponToken: 'session-val' } })

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(workflowScopedSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(result.current.unresolvedVariables).toEqual([])
    expect(capturedAuthHeader).toBe('Bearer wf-val')
    expect(useScenarioRunStore.getState().workflowVariables['suite-extract']).toEqual({ couponToken: 'wf-val' })
    expect(storeWrites).toBe(0)
    expect(mockGlobalVariables.some((v) => v.key === 'couponToken')).toBe(false)
  })

  it('a logout mid-run stops the run and drops what its in-flight step extracts (WF-06)', async () => {
    let releaseStepOne!: () => void
    let stepTwoCalls = 0
    const workflowScopedSuite: ScenarioSuite = {
      ...extractSuite,
      steps: [
        { ...extractSuite.steps[0], extract: [{ jsonPath: 'data.token', variableKey: 'couponToken', scope: 'workflow' }] },
        extractSuite.steps[1],
      ],
    }
    server.use(
      http.get(
        STEP_ONE_URL,
        () =>
          new Promise<Response>((resolve) => {
            releaseStepOne = () => resolve(HttpResponse.json({ data: { token: 'user-a-token' } }, { status: 200 }))
          }),
      ),
      http.get(`${STEP_TWO_URL}*`, () => {
        stepTwoCalls += 1
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(workflowScopedSuite))
    let running!: Promise<void>
    act(() => {
      running = result.current.execute()
    })
    await waitFor(() => expect(releaseStepOne).toBeDefined())

    act(() => clearSessionOnLogout())
    releaseStepOne()
    await act(async () => {
      await running
    })

    expect(useScenarioRunStore.getState().workflowVariables).toEqual({})
    expect(stepTwoCalls).toBe(0)
  })

  // ── Per-Step Concurrency Override (Finding 9) ──────────────────────────────

  it('fans out a step to its own thread_count override instead of the suite-level value', async () => {
    let stepOneCalls = 0
    let stepTwoCalls = 0
    const perStepSuite: ScenarioSuite = {
      ...suite,
      thread_count: 1,
      steps: [
        { ...suite.steps[0], thread_count: null }, // inherits suite thread_count (1)
        { ...suite.steps[1], thread_count: 5 }, // overrides to 5
      ],
    }
    server.use(
      http.get(STEP_ONE_URL, () => {
        stepOneCalls++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => {
        stepTwoCalls++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(perStepSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(stepOneCalls).toBe(1)
    expect(stepTwoCalls).toBe(5)
    expect(result.current.run?.steps[0].threads).toHaveLength(1)
    expect(result.current.run?.steps[1].threads).toHaveLength(5)
  })

  // ── Step Auth (Finding 11) ─────────────────────────────────────────────────

  it('injects a bearer Authorization header for a step with a bearer auth snapshot', async () => {
    let capturedAuthHeader: string | null = null
    const authSuite: ScenarioSuite = {
      ...suite,
      steps: [
        {
          ...suite.steps[0],
          auth_type: 'bearer',
          auth_config: { type: 'bearer', token: 'literal-token' },
        },
        suite.steps[1],
      ],
    }
    server.use(
      http.get(STEP_ONE_URL, ({ request }) => {
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(authSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(capturedAuthHeader).toBe('Bearer literal-token')
  })

  it('does not override an explicit Authorization header already set on the step', async () => {
    let capturedAuthHeader: string | null = null
    const authSuite: ScenarioSuite = {
      ...suite,
      steps: [
        {
          ...suite.steps[0],
          headers: { Authorization: 'Bearer manual-header' },
          auth_type: 'bearer',
          auth_config: { type: 'bearer', token: 'from-auth-config' },
        },
        suite.steps[1],
      ],
    }
    server.use(
      http.get(STEP_ONE_URL, ({ request }) => {
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(authSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(capturedAuthHeader).toBe('Bearer manual-header')
  })

  it('sends no Authorization header for a step with auth_type none', async () => {
    let capturedAuthHeader: string | null = null
    server.use(
      http.get(STEP_ONE_URL, ({ request }) => {
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.execute()
    })

    expect(capturedAuthHeader).toBeNull()
  })

  // F-A4 — a project default header sharing the auth-derived header's key must not
  // silently overwrite the step's own auth on the wire.
  it('does not let a project default Authorization header override the step auth on the wire', async () => {
    let capturedAuthHeader: string | null = null
    const authSuite: ScenarioSuite = {
      ...suite,
      steps: [
        {
          ...suite.steps[0],
          auth_type: 'bearer',
          auth_config: { type: 'bearer', token: 'ENDPOINTBEARER' },
        },
        suite.steps[1],
      ],
    }
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: 'proj-1', key: 'authorization', value: 'Basic PROJECTDEFAULT', order: 0 },
        ] }),
      ),
      http.get(STEP_ONE_URL, ({ request }) => {
        capturedAuthHeader = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(authSuite))
    await waitFor(() =>
      expect(queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )
    await act(async () => {
      await result.current.execute()
    })

    expect(capturedAuthHeader).toBe('Bearer ENDPOINTBEARER')
  })

  // F-A3 — a query-param API key is injected into the URL, not a header.
  it('appends a query-param API key auth to the step URL instead of a header', async () => {
    let capturedUrl = ''
    const authSuite: ScenarioSuite = {
      ...suite,
      steps: [
        {
          ...suite.steps[0],
          auth_type: 'api_key',
          auth_config: { type: 'api_key', keyLocation: 'query', keyVariable: 'apiKey', keyParamName: 'key' },
        },
        suite.steps[1],
      ],
    }
    server.use(
      http.get(STEP_ONE_URL, ({ request }) => {
        capturedUrl = request.url
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )
    setMockGlobalVariables([{ key: 'apiKey', value: 'secret-key' }])

    const { result, queryClient } = renderHookWithProviders(() => useRunScenarioSuite(authSuite))
    await waitFor(() => expect(queryClient.getQueryData(globalVariableQueryKey)).toHaveLength(1))
    await act(async () => {
      await result.current.execute()
    })

    expect(capturedUrl).toBe(`${STEP_ONE_URL}?key=secret-key`)
  })

  it('uses a step-level delay_ms override instead of the suite-level delay before that step', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const delayedSuite: ScenarioSuite = {
      ...suite,
      delay_ms: 0,
      steps: [suite.steps[0], { ...suite.steps[1], delay_ms: 30 }],
    }
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(delayedSuite))
    await act(async () => {
      await result.current.execute()
    })

    expect(setTimeoutSpy.mock.calls.some(([, ms]) => ms === 30)).toBe(true)
    setTimeoutSpy.mockRestore()
  })

  // ── Re-run Failed Steps Only (2026-08-21 UX audit) ─────────────────────────

  it('hasExtractRules is false for a suite with no extract rules and true when any step has one', () => {
    const { result: withoutExtract } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    expect(withoutExtract.current.hasExtractRules).toBe(false)

    const withExtractSuite: ScenarioSuite = {
      ...suite,
      steps: [
        { ...suite.steps[0], extract: [{ jsonPath: 'data.token', variableKey: 'token' }] },
        suite.steps[1],
      ],
    }
    const { result: withExtract } = renderHookWithProviders(() => useRunScenarioSuite(withExtractSuite))
    expect(withExtract.current.hasExtractRules).toBe(true)
  })

  it('executeFailedSteps only dispatches the given step ids, as a fresh standalone run', async () => {
    let stepOneCalls = 0
    let stepTwoCalls = 0
    server.use(
      http.get(STEP_ONE_URL, () => {
        stepOneCalls++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
      http.get(STEP_TWO_URL, () => {
        stepTwoCalls++
        return HttpResponse.json({ ok: true }, { status: 200 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.executeFailedSteps(['step-2'])
    })

    expect(stepOneCalls).toBe(0)
    expect(stepTwoCalls).toBe(2)
    expect(result.current.run?.status).toBe('done')
    expect(result.current.run?.steps.length).toBe(1)
    expect(result.current.run?.steps[0].stepId).toBe('step-2')
  })

  it("records a detached step's deleted endpoint in the run, so History marks it (ADR 037 §6.4)", async () => {
    server.use(
      http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
    )
    const detachedSuite = { ...suite, steps: [{ ...suite.steps[0], detached_from: 'GET /v1/reasons' }, suite.steps[1]] }

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(detachedSuite))
    await act(async () => {
      await result.current.executeFailedSteps([detachedSuite.steps[0].id, detachedSuite.steps[1].id])
    })

    expect(result.current.run?.steps[0].detachedFrom).toBe('GET /v1/reasons')
    expect(result.current.run?.steps[1]).not.toHaveProperty('detachedFrom')
  })

  it('executeFailedSteps persists the retried subset as its own new run record', async () => {
    let capturedBody: Record<string, unknown> | undefined
    server.use(
      http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true }, { status: 200 })),
      http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { id: 'run-2' } }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suite))
    await act(async () => {
      await result.current.executeFailedSteps(['step-2'])
    })

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect((capturedBody?.steps as unknown[]).length).toBe(1)
  })

  describe('OAuth 2.0 Authorization Code pre-flight (ADR 026 §3)', () => {
    const authCodeSuite: ScenarioSuite = {
      ...suite,
      steps: suite.steps.map((step) => ({
        ...step,
        auth_type: 'oauth2' as const,
        auth_config: {
          type: 'oauth2' as const,
          grant_type: 'authorization_code' as const,
          auth_url: 'https://auth.example.com/authorize',
          token_url: 'https://auth.example.com/token',
          client_id: 'app',
        },
      })),
    }

    async function renderReady() {
      const rendered = renderHookWithProviders(() => useRunScenarioSuite(authCodeSuite))
      await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
      return rendered
    }

    it('blocks the run, with no sign-in and nothing sent, when no token is stored', async () => {
      let stepCalls = 0
      server.use(http.get(STEP_ONE_URL, () => { stepCalls++; return HttpResponse.json({ ok: true }) }))
      const signIn = vi.fn()
      window.electronAPI!.oauth2Authorize = signIn

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(signIn).not.toHaveBeenCalled()
      expect(stepCalls).toBe(0)
      expect(result.current.run).toMatchObject({
        status: 'blocked',
        blockReason: "no OAuth 2.0 token in {{oauth2_access_token}}: sign in with Get new token in the step's Auth (or the project's Default Auth) first",
      })
    })

    it('blocks even when a Client Credentials step sharing the token variable comes first', async () => {
      let tokenCalls = 0
      server.use(http.post('https://auth.example.com/token', () => { tokenCalls++; return HttpResponse.json({ access_token: 'cc' }) }))
      const [first, second] = authCodeSuite.steps
      const mixed: ScenarioSuite = {
        ...authCodeSuite,
        steps: [
          { ...first, auth_config: { type: 'oauth2' as const, grant_type: 'client_credentials' as const, token_url: 'https://auth.example.com/token', client_id: 'svc', client_secret: 's' } },
          second,
        ],
      }

      const rendered = renderHookWithProviders(() => useRunScenarioSuite(mixed))
      await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
      await act(async () => { await rendered.result.current.execute() })

      expect(tokenCalls).toBe(0)
      expect(rendered.result.current.run?.status).toBe('blocked')
    })

    it('runs with the token you signed in for', async () => {
      const seenAuth: Array<string | null> = []
      server.use(
        http.get(STEP_ONE_URL, ({ request }) => { seenAuth.push(request.headers.get('Authorization')); return HttpResponse.json({ ok: true }) }),
        http.get(STEP_TWO_URL, ({ request }) => { seenAuth.push(request.headers.get('Authorization')); return HttpResponse.json({ ok: true }) }),
      )
      setMockVariableOverrides('proj-1', [{ key: 'oauth2_access_token', value: 'signed-in' }])

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(result.current.run?.status).toBe('done')
      expect(new Set(seenAuth)).toEqual(new Set(['Bearer signed-in']))
    })
  })

  describe('OAuth 2.0 Client Credentials pre-flight (ADR 026 §3)', () => {
    const TOKEN_URL = 'https://auth.example.com/token'
    const oauth2Suite: ScenarioSuite = {
      ...suite,
      thread_count: 3,
      steps: suite.steps.map((step) => ({
        ...step,
        auth_type: 'oauth2' as const,
        auth_config: { type: 'oauth2' as const, token_url: TOKEN_URL, client_id: 'app', client_secret: 'shh' },
      })),
    }

    beforeEach(() => {
      resetJournalStore()
    })

    async function renderReady(target: ScenarioSuite = oauth2Suite) {
      const rendered = renderHookWithProviders(() => useRunScenarioSuite(target))
      await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
      return rendered
    }

    it('fetches one token for the whole run, before any thread fires, and sends every thread with it', async () => {
      let tokenCalls = 0
      const seenAuth: Array<string | null> = []
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'run-token' }) }),
        http.get(STEP_ONE_URL, ({ request }) => { seenAuth.push(request.headers.get('Authorization')); return HttpResponse.json({ ok: true }) }),
        http.get(STEP_TWO_URL, ({ request }) => { seenAuth.push(request.headers.get('Authorization')); return HttpResponse.json({ ok: true }) }),
      )

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(1)
      expect(seenAuth).toEqual(Array(6).fill('Bearer run-token'))
      expect(mockVariableOverrides.find((o) => o.key === 'oauth2_access_token')?.value).toBe('run-token')
      expect(useJournalStore.getState().entries[0]).toMatchObject({ kind: 'oauth2_token', url: TOKEN_URL })
      expect(result.current.run?.status).toBe('done')
    })

    it('does not fetch when a token is already stored', async () => {
      let tokenCalls = 0
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'x' }) }),
        http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true })),
        http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true })),
      )
      setMockVariableOverrides('proj-1', [{ key: 'oauth2_access_token', value: 'stored' }])

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(0)
      expect(result.current.run?.status).toBe('done')
    })

    it('blocks the run, with nothing sent, when the token fetch fails', async () => {
      let stepCalls = 0
      server.use(
        http.post(TOKEN_URL, () => HttpResponse.json({ error: 'invalid_client' }, { status: 401 })),
        http.get(STEP_ONE_URL, () => { stepCalls++; return HttpResponse.json({ ok: true }) }),
      )

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(stepCalls).toBe(0)
      expect(result.current.run).toMatchObject({
        status: 'blocked',
        blockReason: "couldn't get an OAuth 2.0 token: Token request failed (401) — invalid_client",
      })
    })

    it("skips a step that sends its own Authorization header", async () => {
      let tokenCalls = 0
      let seenAuth: string | null = null
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'x' }) }),
        http.get(STEP_ONE_URL, ({ request }) => { seenAuth = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
      )
      const ownHeaderSuite: ScenarioSuite = {
        ...oauth2Suite,
        thread_count: 1,
        steps: [{ ...oauth2Suite.steps[0], headers: { Authorization: 'Bearer hand-typed' } }],
      }

      const { result } = await renderReady(ownHeaderSuite)
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(0)
      expect(seenAuth).toBe('Bearer hand-typed')
    })

    it("fetches for an inherit step whose area's active login is OAuth 2.0", async () => {
      let tokenCalls = 0
      let seenAuth: string | null = null
      server.use(
        authAreasHandler('proj-1', [makeAuthArea('proj-1', {
          logins: [makeAuthLogin('proj-1', {
            auth_type: 'oauth2',
            auth_config: { type: 'oauth2', token_url: TOKEN_URL, client_id: 'app', client_secret: 'shh' },
          })],
        })]),
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'project-token' }) }),
        http.get(STEP_ONE_URL, ({ request }) => { seenAuth = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
      )
      const inheritSuite: ScenarioSuite = {
        ...suite,
        thread_count: 1,
        steps: [{ ...suite.steps[0], auth_type: 'inherit' }],
      }

      const { result, queryClient } = await renderReady(inheritSuite)
      await waitFor(() => expect(queryClient.getQueryData(authAreasQueryKey('proj-1'))).toBeDefined())
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(1)
      expect(seenAuth).toBe('Bearer project-token')
    })

    it('does not refetch on a 401 during the run', async () => {
      let tokenCalls = 0
      server.use(
        http.post(TOKEN_URL, () => { tokenCalls++; return HttpResponse.json({ access_token: 'x' }) }),
        http.get(STEP_ONE_URL, () => HttpResponse.json({ message: 'no' }, { status: 401 })),
        http.get(STEP_TWO_URL, () => HttpResponse.json({ message: 'no' }, { status: 401 })),
      )
      setMockVariableOverrides('proj-1', [{ key: 'oauth2_access_token', value: 'stale' }])

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(tokenCalls).toBe(0)
      expect(result.current.run?.status).toBe('done')
    })
  })

  describe('a skipped step (UX-workflow-postman-runner-parity)', () => {
    it('is never sent and is left out of the run', async () => {
      let stepOneCalls = 0
      let stepTwoCalls = 0
      server.use(
        http.get(STEP_ONE_URL, () => { stepOneCalls++; return HttpResponse.json({ ok: true }) }),
        http.get(STEP_TWO_URL, () => { stepTwoCalls++; return HttpResponse.json({ ok: true }) }),
      )
      const skipSuite: ScenarioSuite = { ...suite, steps: [{ ...suite.steps[0], enabled: false }, suite.steps[1]] }

      const { result } = renderHookWithProviders(() => useRunScenarioSuite(skipSuite))
      await act(async () => { await result.current.execute() })

      expect(stepOneCalls).toBe(0)
      expect(stepTwoCalls).toBe(2)
      expect(result.current.run?.steps.map((step) => step.stepId)).toEqual(['step-2'])
    })

    it('blocks the run on a variable only the skipped step extracts, and names that step', async () => {
      let calls = 0
      server.use(http.get(`${STEP_TWO_URL}*`, () => { calls++; return HttpResponse.json({ ok: true }) }))
      const skipSuite: ScenarioSuite = {
        ...suite,
        steps: [
          { ...suite.steps[0], enabled: false, extract: [{ jsonPath: 'data.id', variableKey: 'cartId', scope: 'workflow' }] },
          { ...suite.steps[1], url: `${STEP_TWO_URL}?cart={{cartId}}` },
        ],
      }

      const { result } = renderHookWithProviders(() => useRunScenarioSuite(skipSuite))
      expect(result.current.unresolvedVariables).toEqual(['cartId'])
      expect(result.current.skippedExtractors.get('cartId')).toEqual({ index: 0, label: 'Step One' })
      await act(async () => { await result.current.execute() })

      expect(calls).toBe(0)
      expect(result.current.run?.status).toBe('blocked')
    })
  })

  describe('Login Token Automation pre-flight (UX-workflow-login-automation-ignored)', () => {
    const LOGIN_URL = 'https://api.example.com/login'
    const FRESH_TOKEN = 'fresh-login-token-91c2'
    const tokenSuite: ScenarioSuite = {
      ...suite,
      thread_count: 3,
      steps: suite.steps.map((step) => ({
        ...step,
        auth_type: 'bearer' as const,
        auth_config: { type: 'bearer' as const, token: '{{access_token}}' },
      })),
    }

    function mockLoginAutomation(options: { envToken?: string; loginStatus?: number } = {}) {
      let loginCalls = 0
      let stored = options.envToken
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [{ id: 'env-1', project_id: 'proj-1', name: 'Env 1', is_active: true, created_at: '', updated_at: '' }] }),
        ),
        http.get(`${API}/projects/proj-1/endpoints`, () =>
          HttpResponse.json({
            data: [{
              id: 'endpoint-login', project_id: 'proj-1', folder_id: null, order: 0, resource_id: null, request_schema_id: null,
              method: 'POST', path: LOGIN_URL, name: 'Login', description: null, auth_type: 'none', auth_config: null,
              query_params: null, headers: null, body: null, body_mode: null, path_params: null, created_at: '', updated_at: '',
            }],
          }),
        ),
        authAreasHandler('proj-1', [makeAuthArea('proj-1', {
          logins: [makeAuthLogin('proj-1', {
            login_endpoint_id: 'endpoint-login', token_path: 'token', username: 'alice', password: 'secret', token_variable_key: 'access_token',
          })],
        })]),
        http.get(`${API}/environments/env-1/variables`, () =>
          HttpResponse.json({
            data: stored === undefined ? [] : [{ id: 'ev-token', environment_id: 'env-1', key: 'access_token', value: stored, created_at: '', updated_at: '' }],
          }),
        ),
        http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
          const body = (await request.json()) as { key: string; value: string }
          stored = body.value
          return HttpResponse.json(
            { data: { id: 'ev-token', environment_id: 'env-1', key: body.key, value: body.value, created_at: '', updated_at: '' } },
            { status: 201 },
          )
        }),
        http.post(LOGIN_URL, () => {
          loginCalls++
          return options.loginStatus
            ? HttpResponse.json({ message: 'bad credentials' }, { status: options.loginStatus })
            : HttpResponse.json({ token: FRESH_TOKEN })
        }),
      )
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      return { loginCalls: () => loginCalls }
    }

    beforeEach(() => {
      setMockVariableOverrides('proj-1', [])
    })

    async function renderReady(target: ScenarioSuite = tokenSuite) {
      const rendered = renderHookWithProviders(() => useRunScenarioSuite(target))
      await waitFor(() => expect(rendered.result.current.loginToken.stepIds.size).toBeGreaterThan(0))
      await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
      return rendered
    }

    it('logs in once for the whole run, before any thread fires, and sends every thread with the new token', async () => {
      const login = mockLoginAutomation()
      const seenAuth: Array<string | null> = []
      server.use(
        http.get(STEP_ONE_URL, ({ request }) => { seenAuth.push(request.headers.get('Authorization')); return HttpResponse.json({ ok: true }) }),
        http.get(STEP_TWO_URL, ({ request }) => { seenAuth.push(request.headers.get('Authorization')); return HttpResponse.json({ ok: true }) }),
      )

      const { result } = await renderReady()
      // The token the run will log in for doesn't block it up front.
      expect(result.current.unresolvedVariables).toEqual([])
      await act(async () => { await result.current.execute() })

      expect(login.loginCalls()).toBe(1)
      expect(seenAuth).toEqual(Array(6).fill(`Bearer ${FRESH_TOKEN}`))
      expect(result.current.run?.status).toBe('done')
    })

    it('does not log in when the token already has a value, and never retries a 401', async () => {
      const login = mockLoginAutomation({ envToken: 'expired-token-value' })
      let stepCalls = 0
      server.use(
        http.get(STEP_ONE_URL, () => { stepCalls++; return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 }) }),
        http.get(STEP_TWO_URL, () => { stepCalls++; return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 }) }),
      )

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(login.loginCalls()).toBe(0)
      expect(stepCalls).toBe(6)
      expect(result.current.run?.status).toBe('done')
      expect([...result.current.loginToken.stepIds]).toEqual(['step-1', 'step-2'])
    })

    it("logs each step's area login in once, so each step sends its own login's token (ADR 039)", async () => {
      const login = mockLoginAutomation()
      const loginsBy: string[] = []
      const seen: Record<string, string | null> = {}
      server.use(
        authAreasHandler('proj-1', [
          makeAuthArea('proj-1', {
            logins: [makeAuthLogin('proj-1', {
              auth_type: 'bearer', auth_config: null, login_endpoint_id: 'endpoint-login', token_path: 'token',
              username: 'alice', password: 'secret', token_variable_key: 'access_token',
            })],
          }),
          makeAuthArea('proj-1', {
            id: 'area-landlord', name: 'Landlord API', is_default: false, endpoint_ids: ['ep-landlord'],
            logins: [makeAuthLogin('proj-1', {
              id: 'login-landlord', auth_area_id: 'area-landlord', name: 'Landlord', auth_type: 'bearer', auth_config: null,
              login_endpoint_id: 'endpoint-login', token_path: 'token', username: 'lord', password: 'lpw',
              token_variable_key: 'token_landlord',
            })],
          }),
        ]),
        http.post(LOGIN_URL, async ({ request }) => {
          const body = (await request.json()) as { username: string }
          loginsBy.push(body.username)
          return HttpResponse.json({ token: `${body.username}-token` })
        }),
        http.get(STEP_ONE_URL, ({ request }) => { seen.one = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
        http.get(STEP_TWO_URL, ({ request }) => { seen.two = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
      )
      const areaSuite: ScenarioSuite = {
        ...suite,
        thread_count: 1,
        steps: [
          { ...suite.steps[0], endpoint_id: 'ep-tenant', auth_type: 'inherit', auth_config: null },
          { ...suite.steps[1], endpoint_id: 'ep-landlord', auth_type: 'inherit', auth_config: null },
        ],
      }

      const rendered = renderHookWithProviders(() => useRunScenarioSuite(areaSuite))
      await waitFor(() => expect(rendered.result.current.loginToken.stepIds.size).toBe(2))
      await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
      expect(rendered.result.current.unresolvedVariables).toEqual([])
      await act(async () => { await rendered.result.current.execute() })

      expect(login.loginCalls()).toBe(0)
      expect(loginsBy.sort()).toEqual(['alice', 'lord'])
      expect(seen).toEqual({ one: 'Bearer alice-token', two: 'Bearer lord-token' })
      expect(rendered.result.current.run?.status).toBe('done')
    })

    describe('Run as (ADR 039 §7)', () => {
      const sellerAndBuyer = (buyer: Partial<ReturnType<typeof makeAuthLogin>> = {}) => [
        makeAuthArea('proj-1', {
          logins: [
            makeAuthLogin('proj-1', {
              id: 'login-seller', name: 'Seller', auth_type: 'bearer', auth_config: null, login_endpoint_id: 'endpoint-login',
              token_path: 'token', username: 'alice', password: 'secret', token_variable_key: 'token_seller',
            }),
            makeAuthLogin('proj-1', {
              id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer', auth_config: null, login_endpoint_id: 'endpoint-login',
              token_path: 'token', username: 'bob', password: 'bpw', token_variable_key: 'token_buyer', ...buyer,
            }),
          ],
        }),
      ]
      const runAsSuite = (pin: string | null): ScenarioSuite => ({
        ...suite,
        thread_count: 1,
        steps: [
          { ...suite.steps[0], auth_type: 'inherit', auth_config: null },
          { ...suite.steps[1], auth_type: 'inherit', auth_config: null, auth_login_id: pin },
        ],
      })

      it("sends a step with the login it runs as, over the active one, logs it in, and records each step's login", async () => {
        mockLoginAutomation()
        const loginsBy: string[] = []
        const seen: Record<string, string | null> = {}
        server.use(
          authAreasHandler('proj-1', sellerAndBuyer()),
          http.post(LOGIN_URL, async ({ request }) => {
            const body = (await request.json()) as { username: string }
            loginsBy.push(body.username)
            return HttpResponse.json({ token: `${body.username}-token` })
          }),
          http.get(STEP_ONE_URL, ({ request }) => { seen.one = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
          http.get(STEP_TWO_URL, ({ request }) => { seen.two = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
        )

        const rendered = renderHookWithProviders(() => useRunScenarioSuite(runAsSuite('login-buyer')))
        await waitFor(() => expect(rendered.result.current.loginToken.stepIds.size).toBe(2))
        await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
        expect(rendered.result.current.unresolvedVariables).toEqual([])
        await act(async () => { await rendered.result.current.execute() })

        expect(loginsBy.sort()).toEqual(['alice', 'bob'])
        expect(seen).toEqual({ one: 'Bearer alice-token', two: 'Bearer bob-token' })
        expect(rendered.result.current.run?.status).toBe('done')
        expect(rendered.result.current.run?.steps.map((step) => step.loginName)).toEqual(['Seller', 'Buyer'])
      })

      it("records no login for a step that sends its own Authorization header", async () => {
        mockLoginAutomation()
        server.use(
          authAreasHandler('proj-1', sellerAndBuyer()),
          http.post(LOGIN_URL, () => HttpResponse.json({ token: 'seller-token' })),
          http.get(STEP_ONE_URL, () => HttpResponse.json({ ok: true })),
          http.get(STEP_TWO_URL, () => HttpResponse.json({ ok: true })),
        )
        const own: ScenarioSuite = {
          ...runAsSuite('login-buyer'),
          steps: runAsSuite('login-buyer').steps.map((step) => ({ ...step, headers: { Authorization: 'Bearer own-token' } })),
        }

        const rendered = renderHookWithProviders(() => useRunScenarioSuite(own))
        await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
        await waitFor(() => expect(rendered.queryClient.getQueryData(authAreasQueryKey('proj-1'))).toBeDefined())
        await act(async () => { await rendered.result.current.execute() })

        expect(rendered.result.current.run?.status).toBe('done')
        expect(rendered.result.current.run?.steps.map((step) => step.loginName)).toEqual([undefined, undefined])
      })

      it('ignores a login that no longer exists and follows the active one', async () => {
        mockLoginAutomation()
        const seen: Record<string, string | null> = {}
        server.use(
          authAreasHandler('proj-1', sellerAndBuyer()),
          http.post(LOGIN_URL, () => HttpResponse.json({ token: 'seller-token' })),
          http.get(STEP_ONE_URL, ({ request }) => { seen.one = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
          http.get(STEP_TWO_URL, ({ request }) => { seen.two = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
        )

        const rendered = renderHookWithProviders(() => useRunScenarioSuite(runAsSuite('login-deleted')))
        await waitFor(() => expect(rendered.result.current.loginToken.stepIds.size).toBe(2))
        await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
        await act(async () => { await rendered.result.current.execute() })

        expect(seen).toEqual({ one: 'Bearer seller-token', two: 'Bearer seller-token' })
        expect(rendered.result.current.run?.steps.map((step) => step.loginName)).toEqual(['Seller', 'Seller'])
      })

      it('blocks the run before anything is sent, naming the login a step runs as, when that login fails', async () => {
        mockLoginAutomation()
        let stepCalls = 0
        server.use(
          authAreasHandler('proj-1', sellerAndBuyer()),
          http.post(LOGIN_URL, async ({ request }) => {
            const body = (await request.json()) as { username: string }
            return body.username === 'bob'
              ? HttpResponse.json({ message: 'bad credentials' }, { status: 422 })
              : HttpResponse.json({ token: 'seller-token' })
          }),
          http.get(STEP_ONE_URL, () => { stepCalls++; return HttpResponse.json({ ok: true }) }),
          http.get(STEP_TWO_URL, () => { stepCalls++; return HttpResponse.json({ ok: true }) }),
        )

        const rendered = renderHookWithProviders(() => useRunScenarioSuite(runAsSuite('login-buyer')))
        await waitFor(() => expect(rendered.result.current.loginToken.stepIds.size).toBe(2))
        await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())
        await act(async () => { await rendered.result.current.execute() })

        expect(stepCalls).toBe(0)
        expect(rendered.result.current.run).toMatchObject({
          status: 'blocked',
          blockReason: expect.stringContaining('Login Token Automation of "Buyer" couldn\'t get a token for {{token_buyer}}'),
        })
      })
    })

    it('blocks the run, naming the automation and with nothing sent, when the login fails', async () => {
      mockLoginAutomation({ loginStatus: 422 })
      let stepCalls = 0
      server.use(http.get(STEP_ONE_URL, () => { stepCalls++; return HttpResponse.json({ ok: true }) }))

      const { result } = await renderReady()
      await act(async () => { await result.current.execute() })

      expect(stepCalls).toBe(0)
      expect(result.current.run).toMatchObject({
        status: 'blocked',
        blockReason: "Login Token Automation couldn't get a token for {{access_token}}: Login request failed (422): bad credentials",
      })
    })

    it('leaves the login to a workflow whose own step extracts the token', async () => {
      const login = mockLoginAutomation()
      const ownLoginSuite: ScenarioSuite = {
        ...tokenSuite,
        thread_count: 1,
        steps: [
          { ...suite.steps[0], extract: [{ jsonPath: 'token', variableKey: 'access_token', scope: 'workflow' }] },
          tokenSuite.steps[1],
        ],
      }
      let seenAuth: string | null = null
      server.use(
        http.get(STEP_ONE_URL, () => HttpResponse.json({ token: 'own-login-token-55' })),
        http.get(STEP_TWO_URL, ({ request }) => { seenAuth = request.headers.get('Authorization'); return HttpResponse.json({ ok: true }) }),
      )

      const { result } = await renderReady(ownLoginSuite)
      await act(async () => { await result.current.execute() })

      expect(login.loginCalls()).toBe(0)
      expect(seenAuth).toBe('Bearer own-login-token-55')
    })

    it("logs a member who can't edit the project in to their own override, writing no shared variable", async () => {
      mockLoginAutomation()
      const sharedWrites: string[] = []
      const seenAuth: Array<string | null> = []
      server.use(
        http.get(`${API}/projects`, () =>
          HttpResponse.json({ data: [{ ...mockProjects[0], id: 'proj-1', my_role: 'qa', my_can_edit: false }] }),
        ),
        http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
          sharedWrites.push(JSON.stringify(await request.json()))
          return HttpResponse.json({ message: 'Forbidden' }, { status: 403 })
        }),
        http.get(STEP_ONE_URL, ({ request }) => { seenAuth.push(request.headers.get('Authorization')); return HttpResponse.json({ ok: true }) }),
        http.get(STEP_TWO_URL, ({ request }) => { seenAuth.push(request.headers.get('Authorization')); return HttpResponse.json({ ok: true }) }),
      )

      const { result, queryClient } = await renderReady()
      await waitFor(() => expect(queryClient.getQueryData(projectsQueryKey)).toBeDefined())
      await act(async () => { await result.current.execute() })

      expect(sharedWrites).toEqual([])
      expect(mockVariableOverrides.find((o) => o.key === 'access_token')).toMatchObject({ value: FRESH_TOKEN, environment_id: 'env-1' })
      expect(seenAuth).toEqual(Array(6).fill(`Bearer ${FRESH_TOKEN}`))
    })

    it('starts no run and saves nothing when every failed step to re-run is now skipped', async () => {
      mockLoginAutomation({ envToken: 'kept-token-value' })
      let saved = 0
      server.use(
        http.post(`${API}/scenario-suites/:suiteId/runs`, () => { saved++; return HttpResponse.json({ data: { id: 'run-1' } }, { status: 201 }) }),
      )
      const skipSuite: ScenarioSuite = { ...tokenSuite, steps: [{ ...tokenSuite.steps[0], enabled: false }, tokenSuite.steps[1]] }

      const { result } = await renderReady(skipSuite)
      await act(async () => { await result.current.executeFailedSteps(['step-1']) })

      expect(result.current.run).toBeUndefined()
      expect(saved).toBe(0)
    })

    it('masks the token wherever a response echoes it in History, even under a field name that is not a credential', async () => {
      mockLoginAutomation()
      let stored: string | undefined
      const headerSuite: ScenarioSuite = {
        ...suite,
        thread_count: 1,
        steps: [{ ...suite.steps[0], headers: { 'X-Session': '{{access_token}}' } }],
      }
      server.use(
        http.get(STEP_ONE_URL, ({ request }) => HttpResponse.json({ echo: request.headers.get('X-Session') })),
        http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ request }) => {
          stored = JSON.stringify(await request.json())
          return HttpResponse.json({ data: { id: 'run-1' } }, { status: 201 })
        }),
      )

      const { result } = await renderReady(headerSuite)
      await act(async () => { await result.current.execute() })

      expect(result.current.run?.steps[0].threads[0].responseBody).toContain(FRESH_TOKEN)
      await waitFor(() => expect(stored).toBeDefined())
      expect(stored).not.toContain(FRESH_TOKEN)
      expect(stored).toContain('{\\"echo\\":\\"[redacted]\\"}')
    })
  })
})
