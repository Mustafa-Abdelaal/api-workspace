import { useMemo } from 'react'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useExecutionStore } from '@/stores/executionStore'
import { validateDrift } from '@/lib/driftValidator'
import type { DriftViolation } from '@/types/drift'

export function useDriftValidation(
  tabId: string,
  resourceId: string | null | undefined,
): DriftViolation[] {
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const { data: fields } = useFieldListForResource(resourceId)

  return useMemo(() => {
    if (!response || !fields || !resourceId) return []

    let parsed: unknown
    try {
      parsed = JSON.parse(response.body)
    } catch {
      return []
    }

    return validateDrift(fields, parsed)
  }, [response, fields, resourceId])
}
