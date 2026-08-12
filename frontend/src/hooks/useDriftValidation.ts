import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { listFieldsForResource } from '@/features/fields/api'
import { fieldListForResourceQueryKey, useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useAuthStore } from '@/lib/authStore'
import { useHasHydrated } from '@/hooks/useHasHydrated'
import { FIELD_STALE_TIME_MS } from '@/lib/constants'
import { useExecutionStore } from '@/stores/executionStore'
import { validateDrift, buildFieldChecklist } from '@/lib/driftValidator'
import type { FieldsByResourceId } from '@/lib/driftValidator'
import type { Field } from '@/types/field'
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

/** resource_ids referenced by any field in `fieldLists` that aren't already in `known`. */
function referencedResourceIds(fieldLists: (Field[] | undefined)[], known: FieldsByResourceId): string[] {
  const ids = new Set<string>()
  for (const fields of fieldLists) {
    if (!fields) continue
    for (const field of fields) {
      if (field.resource_id && !known.has(field.resource_id)) ids.add(field.resource_id)
    }
  }
  return Array.from(ids)
}

/** Fetches one BFS wave of resource field lists, sharing the query cache/key with
 * `useFieldListForResource` so a resource already fetched elsewhere (e.g. the Contract
 * tab's `ResourceContractTree`) costs no extra request here. */
function useResourceFieldsWave(ids: string[], enabled: boolean) {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: fieldListForResourceQueryKey(id),
      queryFn: () => listFieldsForResource(id),
      enabled,
      staleTime: FIELD_STALE_TIME_MS,
    })),
  })
}

/**
 * A linked Resource's fields can themselves reference further nested resources
 * (`Field.resource_id` — see ADR 014 / Phase 5.12 Track 7.5). Nested field lists are
 * fetched in BFS "waves": each wave fetches every resource_id newly discovered in the
 * previous wave's fields. Three waves beyond the root resource is comfortably deeper
 * than the founder's own reference example (Login → User → Role, three levels total)
 * — a contract nested deeper than that is not a case this hook needs to chase, and an
 * unbounded fetch loop would be unnecessary complexity for it.
 */
export function useDriftValidation(
  tabId: string,
  resourceId: string | null | undefined,
): DriftValidationResult {
  const tabExecutionStatus = useExecutionStore((s) => s.tabs[tabId]?.status)
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const token = useAuthStore((s) => s.token)
  const hasHydrated = useHasHydrated()
  const enabled = hasHydrated && !!token
  const { data: rootFields } = useFieldListForResource(resourceId)

  const known0: FieldsByResourceId = useMemo(() => {
    const map: FieldsByResourceId = new Map()
    if (resourceId && rootFields) map.set(resourceId, rootFields)
    return map
  }, [resourceId, rootFields])

  const wave1Ids = useMemo(() => referencedResourceIds([rootFields], known0), [rootFields, known0])
  const wave1 = useResourceFieldsWave(wave1Ids, enabled)
  const known1: FieldsByResourceId = useMemo(() => {
    const map = new Map(known0)
    wave1Ids.forEach((id, i) => {
      const data = wave1[i]?.data
      if (data) map.set(id, data)
    })
    return map
  }, [known0, wave1Ids, wave1])

  const wave2Ids = useMemo(
    () => referencedResourceIds(wave1Ids.map((id) => known1.get(id)), known1),
    [wave1Ids, known1],
  )
  const wave2 = useResourceFieldsWave(wave2Ids, enabled)
  const known2: FieldsByResourceId = useMemo(() => {
    const map = new Map(known1)
    wave2Ids.forEach((id, i) => {
      const data = wave2[i]?.data
      if (data) map.set(id, data)
    })
    return map
  }, [known1, wave2Ids, wave2])

  const wave3Ids = useMemo(
    () => referencedResourceIds(wave2Ids.map((id) => known2.get(id)), known2),
    [wave2Ids, known2],
  )
  const wave3 = useResourceFieldsWave(wave3Ids, enabled)
  const fieldsByResourceId: FieldsByResourceId = useMemo(() => {
    const map = new Map(known2)
    wave3Ids.forEach((id, i) => {
      const data = wave3[i]?.data
      if (data) map.set(id, data)
    })
    return map
  }, [known2, wave3Ids, wave3])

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
