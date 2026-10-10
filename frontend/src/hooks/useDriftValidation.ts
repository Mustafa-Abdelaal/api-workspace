import { useMemo } from 'react'
import { useEndpointResponseContract } from '@/hooks/useEndpointResponseContract'
import { useExecutionStore } from '@/stores/executionStore'
import { validateDrift, buildFieldChecklist } from '@/lib/driftValidator'
import type { ResponseShapeSource } from '@/lib/responseContract'
import type { DriftViolation, FieldChecklistEntry } from '@/types/drift'

interface DriftValidationResult {
  violations: DriftViolation[]
  checklist: FieldChecklistEntry[]
  /** True when the response status fell outside 2xx — the request itself failed
   * (auth error, server error, network error), so the body's shape was never
   * evaluated against the contract at all (P1-4: this is distinct from a genuine
   * 2xx-with-wrong-shape drift, and consumers must not render it as one). */
  requestFailed: boolean
  /** True when a successful response arrived but the contract it is checked against isn't loaded
   * (still loading, or one of its field requests failed) — it was not evaluated, so consumers must
   * not show it as matching (ADR 030 §4: the contract now waits on more than one request). */
  contractUnavailable: boolean
  /** Set when a successful response's body isn't JSON (HTML, text, an empty body, malformed
   * JSON): it can't be checked against a JSON contract, so consumers must show it as not checked
   * — neither matching nor drifted. The text says why, e.g. "the response isn't JSON (text/html)". */
  notJsonReason: string | null
}

const EMPTY_RESULT: DriftValidationResult = {
  violations: [],
  checklist: [],
  requestFailed: false,
  contractUnavailable: false,
  notJsonReason: null,
}

function describeNotJson(body: string, headers: Record<string, string>): string {
  if (!body.trim()) return 'the response body is empty'
  const contentType = Object.entries(headers).find(([name]) => name.toLowerCase() === 'content-type')?.[1]
  const mediaType = contentType?.split(';')[0].trim().toLowerCase() ?? ''
  if (!mediaType) return "the response isn't JSON"
  if (mediaType.includes('json')) return `the body isn't valid JSON (${mediaType})`
  return `the response isn't JSON (${mediaType})`
}

/** Validates the tab's last response against the endpoint's response contract: its linked Resource
 * (under `data`, as a list, with a paginator's `links` and `meta`, and the endpoint's extra fields,
 * as its shape says) and every nested resource it references (`useEndpointResponseContract`). */
export function useDriftValidation(
  tabId: string,
  endpoint: (ResponseShapeSource & { id: string }) | null | undefined,
): DriftValidationResult {
  const resourceId = endpoint?.resource_id
  const tabExecutionStatus = useExecutionStore((s) => s.tabs[tabId]?.status)
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const { rootFields, fieldsByResourceId } = useEndpointResponseContract(endpoint)

  return useMemo(() => {
    if (!resourceId) return EMPTY_RESULT

    // A dispatch-level failure (network error, CORS, unresolved URL) never produces a
    // response body at all — `useExecuteRequest` routes it to the 'error' execution
    // status instead of `setSuccess` (see `executionStore.ts`). This is as much a
    // request-level failure as a non-2xx HTTP response below, so it must not be left
    // to fall through to the "not yet validated" idle state.
    if (tabExecutionStatus === 'error') {
      return { ...EMPTY_RESULT, requestFailed: true }
    }

    if (!response) return EMPTY_RESULT

    if (response.status < 200 || response.status >= 300) {
      return { ...EMPTY_RESULT, requestFailed: true }
    }

    if (!rootFields) return { ...EMPTY_RESULT, contractUnavailable: true }

    let parsed: unknown
    try {
      parsed = JSON.parse(response.body)
    } catch {
      return { ...EMPTY_RESULT, notJsonReason: describeNotJson(response.body, response.headers) }
    }

    return {
      ...EMPTY_RESULT,
      violations: validateDrift(rootFields, parsed, fieldsByResourceId),
      checklist: buildFieldChecklist(rootFields, parsed, fieldsByResourceId),
    }
  }, [resourceId, tabExecutionStatus, response, rootFields, fieldsByResourceId])
}
