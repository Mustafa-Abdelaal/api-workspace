import { vi } from 'vitest'
import type { StateCreator, StoreApi, UseBoundStore } from 'zustand'
import '@testing-library/jest-dom'
import { configure, cleanup } from '@testing-library/react'
import { server } from './server'
import { resetMockScenarioRuns, resetMockPersonalVariables } from './handlers'

// Test files share one jsdom environment per worker (`isolate: false`, see vitest.config.ts), so
// booting a fresh jsdom per file (~3 s of the ~4 s a typical file takes) is paid once per worker. What
// that gives up is the clean slate each file used to start from; the afterEach at the bottom of this
// file puts back what a test can leave on the page and the window.

// Every Zustand store goes back to its initial state after each test: a store is module-level state,
// and with files sharing a worker the next file would otherwise start from what the last one left.
// (Zustand's own testing recipe: wrap `create` so each store registers a reset.)
// The set lives on globalThis: a store module loaded by an earlier file in this worker stays cached,
// so its reset must still be reachable from the next file's run of this setup.
const shared = globalThis as { __storeResets?: Set<() => void> }
const storeResets = (shared.__storeResets ??= new Set<() => void>())
vi.mock('zustand', async () => {
  const actual = await vi.importActual<typeof import('zustand')>('zustand')
  const register = <T>(initializer: StateCreator<T>): UseBoundStore<StoreApi<T>> => {
    const store = actual.create<T>(initializer)
    const initial = store.getInitialState()
    storeResets.add(() => store.setState(initial, true))
    return store
  }
  const create = (<T>(initializer?: StateCreator<T>) => (initializer ? register(initializer) : register)) as typeof actual.create
  return { ...actual, create }
})

// Failing tests lose their JS stack frames when this is on; React's development build captures an
// Error stack for every element it creates, which is about 40% of the time in the big page tests.
// scripts/verify.sh sets it for the all-green path; to debug a failure, re-run that file without it.
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
if (env?.VITEST_NO_STACK === '1') (Error as unknown as { stackTraceLimit: number }).stackTraceLimit = 0

// findBy*/waitFor default to 1s — enough for a file run alone, not for page-level tests (full
// WorkspacePage/ScenarioSuiteEditView trees) while 7 jsdom workers share the CPU in a full-suite
// run. Those failed only under load, never alone. Raised here so no single test needs its own.
configure({ asyncUtilTimeout: 3000 })

// JSDOM does not implement scrollIntoView — stubbed so EndpointRow's isActive effect doesn't throw
window.HTMLElement.prototype.scrollIntoView = () => {}

// JSDOM does not implement navigator.clipboard — define it once so tests can vi.spyOn it
Object.defineProperty(navigator, 'clipboard', {
  value: {
    writeText: () => Promise.resolve(),
    readText: () => Promise.resolve(''),
  },
  configurable: true,
})

// Start the MSW interceptor before all tests, reset per-test overrides after
// each test, and tear down after the suite. The `onUnhandledRequest: 'warn'`
// setting surfaces unexpected fetch calls without hard-failing unrelated tests.
beforeAll(() => server.listen({ onUnhandledRequest: 'warn' }))
afterEach(() => server.resetHandlers())
afterEach(() => resetMockScenarioRuns())
afterEach(() => resetMockPersonalVariables())
afterAll(() => server.close())

// Most existing tests were written assuming requestDispatcher's direct-fetch
// path (mocking the target URL itself via MSW) — that's the Electron build's
// behavior. Default every test to that path; requestDispatcher.test.ts is the
// one place that explicitly exercises both the Electron and browser-proxy
// branches, and it manages its own window.electronAPI per describe block.
beforeEach(() => {
  window.electronAPI = {
    versions: { node: 'test', chrome: 'test', electron: 'test' },
    isDesktop: true,
    onCertificateError: () => {},
    acceptCertificate: () => {},
    oauth2Authorize: async () => ({ cancelled: true as const }),
  }
})

afterEach(() => {
  delete (window as { electronAPI?: unknown }).electronAPI
})

// What one test may leave behind must not reach the next one, in this file or the next file in the
// same worker: the rendered trees (testing-library's own auto-cleanup registers only once per worker,
// so it is called here for every file), the page's body, browser storage (the auth token) and every
// Zustand store. A test that changes anything else (timers, stubbed globals, the theme class) undoes it.
afterEach(() => {
  cleanup()
  storeResets.forEach((reset) => reset())
  document.body.innerHTML = ''
  localStorage.clear()
  sessionStorage.clear()
})
