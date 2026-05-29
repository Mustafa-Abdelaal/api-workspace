import { useExecuteRequest } from '@/hooks/useExecuteRequest'

/**
 * Fires a native browser `fetch()` using the current request draft for `tabId`.
 * Requests go directly from the browser to the target URL — never proxied through
 * Laravel. Servers that don't send CORS headers will be blocked by the browser;
 * the error is captured and surfaced in the response panel as status 0.
 *
 * `isLoading` is stored in Zustand (not local state) so the in-flight indicator
 * survives tab switches — switching away from a loading tab and back shows the
 * spinner correctly on return.
 *
 * Delegates to useExecuteRequest, which additionally writes to the execution
 * store and persists a journal entry on every completed request.
 */
export function useRequestExecution(tabId: string) {
  return useExecuteRequest(tabId)
}
