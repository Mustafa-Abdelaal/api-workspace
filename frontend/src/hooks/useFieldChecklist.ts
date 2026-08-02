import { useMemo } from 'react'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useExecutionStore } from '@/stores/executionStore'
import { buildFieldChecklist } from '@/lib/driftValidator'
import type { FieldChecklistEntry } from '@/types/drift'

export function useFieldChecklist(
  tabId: string,
  resourceId: string | null | undefined,
): FieldChecklistEntry[] {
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

    return buildFieldChecklist(fields, parsed)
  }, [response, fields, resourceId])
}
