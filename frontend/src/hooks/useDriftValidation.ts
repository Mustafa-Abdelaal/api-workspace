import { useMemo } from 'react'
import { useResourceFieldTree } from '@/hooks/useResourceFieldTree'
import { useExecutionStore } from '@/stores/executionStore'
import { validateDrift, buildFieldChecklist } from '@/lib/driftValidator'
import type { DriftViolation, FieldChecklistEntry } from '@/types/drift'

interface DriftValidationResult {
  violations: DriftViolation[]
  checklist: FieldChecklistEntry[]
  /** True when the response status fell outside 2xx — the request itself failed
   * (auth error, server error, network error), so the body's shape was never
   * evaluated against the contract at all (P1-4: this is distinct from a genuine
   * 2xx-with-wrong-shape drift, and consumers must not render it as one). */
  requestFailed: boolean
}

const EMPTY_RESULT: DriftValidationResult = { violations: [], checklist: [], requestFailed: false }

/** Validates the tab's last response against the linked Resource and every nested
 * resource it references (fetched by `useResourceFieldTree`). */
export function useDriftValidation(
  tabId: string,
  resourceId: string | null | undefined,
): DriftValidationResult {
  const tabExecutionStatus = useExecutionStore((s) => s.tabs[tabId]?.status)
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const { rootFields, fieldsByResourceId } = useResourceFieldTree(resourceId)

  return useMemo(() => {
    if (!resourceId) return EMPTY_RESULT

    // A dispatch-level failure (network error, CORS, unresolved URL) never produces a
    // response body at all — `useExecuteRequest` routes it to the 'error' execution
    // status instead of `setSuccess` (see `executionStore.ts`). This is as much a
    // request-level failure as a non-2xx HTTP response below, so it must not be left
    // to fall through to the "not yet validated" idle state.
    if (tabExecutionStatus === 'error') {
      return { violations: [], checklist: [], requestFailed: true }
    }

    if (!response || !rootFields) return EMPTY_RESULT

    if (response.status < 200 || response.status >= 300) {
      return { violations: [], checklist: [], requestFailed: true }
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(response.body)
    } catch {
      return EMPTY_RESULT
    }

    return {
      violations: validateDrift(rootFields, parsed, fieldsByResourceId),
      checklist: buildFieldChecklist(rootFields, parsed, fieldsByResourceId),
      requestFailed: false,
    }
  }, [resourceId, tabExecutionStatus, response, rootFields, fieldsByResourceId])
}
