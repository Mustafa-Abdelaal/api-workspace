import { useCallback } from 'react'
import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import { interpolate, buildVariableMap } from '@/lib/interpolation'

/**
 * Fires a native browser `fetch()` using the current request draft for `tabId`.
 * Requests go directly from the browser to the target URL — never proxied through
 * Laravel. Servers that don't send CORS headers will be blocked by the browser;
 * the error is captured and surfaced in the response panel as status 0.
 *
 * `isLoading` is stored in Zustand (not local state) so the in-flight indicator
 * survives tab switches — switching away from a loading tab and back shows the
 * spinner correctly on return.
 */
export function useRequestExecution(tabId: string) {
  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const isLoading = useUIStore((s) => s.requestLoading[tabId] ?? false)
  const setResponseResult = useUIStore((s) => s.setResponseResult)
  const setRequestLoading = useUIStore((s) => s.setRequestLoading)
  const globalVariables = useUIStore((s) => s.globalVariables)

  const execute = useCallback(async () => {
    if (!draft || isLoading) return

    setRequestLoading(tabId, true)
    const start = performance.now()

    const scopes = [buildVariableMap(globalVariables)]

    try {
      const headers: Record<string, string> = {}

      if (BODY_METHODS.has(draft.method) && draft.body.trim()) {
        headers['Content-Type'] = 'application/json'
      }

      for (const h of draft.headers) {
        if (h.enabled && h.key.trim()) {
          headers[h.key.trim()] = interpolate(h.value, scopes)
        }
      }

      const init: RequestInit = { method: draft.method, headers }

      if (BODY_METHODS.has(draft.method) && draft.body.trim()) {
        init.body = interpolate(draft.body, scopes)
      }

      const response = await fetch(interpolate(draft.url, scopes), init)
      const body = await response.text()
      const durationMs = Math.round(performance.now() - start)

      const responseHeaders: Record<string, string> = {}
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value
      })

      setResponseResult(tabId, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
        body,
        durationMs,
      })
    } catch (err) {
      const durationMs = Math.round(performance.now() - start)
      const message = err instanceof Error ? err.message : 'Network Error'
      const isCorsLikely = message === 'Failed to fetch' || message === 'Load failed'

      setResponseResult(tabId, {
        status: 0,
        statusText: isCorsLikely
          ? 'Could not connect — the server may be unreachable or blocking cross-origin requests (CORS)'
          : message,
        headers: {},
        body: '',
        durationMs,
      })
    } finally {
      setRequestLoading(tabId, false)
    }
  }, [draft, isLoading, tabId, setResponseResult, setRequestLoading, globalVariables])

  return { execute, isLoading }
}
