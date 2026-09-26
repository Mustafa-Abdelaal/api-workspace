import '@testing-library/jest-dom'
import { configure } from '@testing-library/react'
import { server } from './server'
import { resetMockScenarioRuns, resetMockPersonalVariables } from './handlers'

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
    onCloseActiveTab: () => {},
    removeCloseActiveTab: () => {},
    oauth2Authorize: async () => ({ cancelled: true as const }),
  }
})

afterEach(() => {
  delete (window as { electronAPI?: unknown }).electronAPI
})
