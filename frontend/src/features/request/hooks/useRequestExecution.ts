import { useState, useCallback } from 'react'
import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'

/**
 * Fires a native browser `fetch()` using the current request draft for `tabId`.
 * The response is written back to `responseResults[tabId]` in the Zustand store
 * so it persists when the user switches to another tab and returns.
 *
 * The request is **never** proxied through Laravel — it goes directly to the URL
 * the developer has typed in the URL bar.
 */
export function useRequestExecution(tabId: string) {
  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const setResponseResult = useUIStore((s) => s.setResponseResult)
  const [isLoading, setIsLoading] = useState(false)

  const execute = useCallback(async () => {
    if (!draft || isLoading) return

    setIsLoading(true)
    const start = performance.now()

    try {
      // Build the outbound headers map.
      // Content-Type is set first so a custom header can override it if needed.
      const headers: Record<string, string> = {}

      if (BODY_METHODS.has(draft.method) && draft.body.trim()) {
        headers['Content-Type'] = 'application/json'
      }

      for (const h of draft.headers) {
        if (h.enabled && h.key.trim()) {
          headers[h.key.trim()] = h.value
        }
      }

      const init: RequestInit = { method: draft.method, headers }

      if (BODY_METHODS.has(draft.method) && draft.body.trim()) {
        init.body = draft.body
      }

      const response = await fetch(draft.url, init)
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
      setResponseResult(tabId, {
        status: 0,
        statusText: err instanceof Error ? err.message : 'Network Error',
        headers: {},
        body: '',
        durationMs,
      })
    } finally {
      setIsLoading(false)
    }
  }, [draft, isLoading, tabId, setResponseResult])

  return { execute, isLoading }
}
