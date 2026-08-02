import { useMemo } from 'react'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useExecutionStore } from '@/stores/executionStore'
import { validateDrift, buildFieldChecklist } from '@/lib/driftValidator'
import type { DriftViolation, FieldChecklistEntry } from '@/types/drift'

interface DriftValidationResult {
  violations: DriftViolation[]
  checklist: FieldChecklistEntry[]
}

const EMPTY_RESULT: DriftValidationResult = { violations: [], checklist: [] }

export function useDriftValidation(
  tabId: string,
  resourceId: string | null | undefined,
): DriftValidationResult {
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const { data: fields } = useFieldListForResource(resourceId)

  return useMemo(() => {
    if (!response || !fields || !resourceId) return EMPTY_RESULT

    let parsed: unknown
    try {
      parsed = JSON.parse(response.body)
    } catch {
      return EMPTY_RESULT
    }

    return {
      violations: validateDrift(fields, parsed),
      checklist: buildFieldChecklist(fields, parsed),
    }
  }, [response, fields, resourceId])
}
