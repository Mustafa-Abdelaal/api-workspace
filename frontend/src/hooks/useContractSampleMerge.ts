import { useEffect } from 'react'
import { useUIStore } from '@/lib/store'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useFieldListForDTO } from '@/features/fields/queries/useFieldList'
import { contractSampleRows } from '@/lib/contractSampleRows'

/**
 * The Run view's merge for a source-managed endpoint (ADR 038 §4): every request field the
 * Form rows lack gets a sample row — its example, then its default, then the generated sample (`sample_value`), then the type's placeholder —
 * shown muted and sent as shown, while the rows the team saved stay as they are. Runs wherever the
 * request panel is open (not only on the Body sub-tab), once the tab's draft is seeded, so a Send
 * from any sub-tab carries the same body; a field a push adds, or a row someone removes, gets its
 * sample back on the next render.
 */
export function useContractSampleMerge(tabId: string, endpointId: string | undefined, managed: boolean) {
  const { data: dto } = useDTOQuery(managed ? (endpointId ?? '') : '')
  const { data: fields } = useFieldListForDTO(managed ? dto?.id : undefined)
  const seeded = useUIStore((s) => s.requestDrafts[tabId] !== undefined)
  const inForm = useUIStore((s) => (s.bodyModes[tabId] ?? 'form') === 'form')
  const rows = useUIStore((s) => s.formRows[tabId])
  const addSampleFormRows = useUIStore((s) => s.addSampleFormRows)

  useEffect(() => {
    if (!managed || !seeded || !inForm || !fields?.length) return
    const samples = contractSampleRows(fields, rows ?? [])
    if (samples.length > 0) addSampleFormRows(tabId, samples)
  }, [managed, seeded, inForm, fields, rows, tabId, addSampleFormRows])
}
