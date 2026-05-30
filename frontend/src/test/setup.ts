import '@testing-library/jest-dom'
import { server } from './server'

// JSDOM does not implement scrollIntoView — stubbed so EndpointRow's isActive effect doesn't throw
window.HTMLElement.prototype.scrollIntoView = () => {}

// Start the MSW interceptor before all tests, reset per-test overrides after
// each test, and tear down after the suite. The `onUnhandledRequest: 'warn'`
// setting surfaces unexpected fetch calls without hard-failing unrelated tests.
beforeAll(() => server.listen({ onUnhandledRequest: 'warn' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())
