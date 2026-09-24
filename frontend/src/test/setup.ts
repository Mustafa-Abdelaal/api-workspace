import '@testing-library/jest-dom'
import { server } from './server'
import { resetMockScenarioRuns, resetMockPersonalVariables } from './handlers'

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
  }
})

afterEach(() => {
  delete (window as { electronAPI?: unknown }).electronAPI
})
