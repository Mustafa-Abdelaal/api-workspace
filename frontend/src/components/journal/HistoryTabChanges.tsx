import { useEffect, useMemo, useRef } from 'react'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { buildHistoryBaseline, requestSnapshotOf } from '@/lib/historyTab'
import { describeRequestChanges } from '@/lib/requestChanges'
import { undoRequestChange } from '@/lib/requestUndo'
import { RequestChangeList } from '@/components/journal/RequestChangeList'
import type { FormBodyRow, RequestHeader } from '@/types/request'

const NO_ROWS: FormBodyRow[] = []
const NO_HEADERS: RequestHeader[] = []
const NO_PATH_VALUES: Record<string, string> = {}

/** The History tab's **What changed**: one line per difference between the tab's request now and the
 *  recording (its baseline, which a Send never moves), each with an **Undo**. Shows nothing while the
 *  request is as recorded. Hidden values are named as hidden, never printed. */
export function HistoryTabChanges({ tabId }: { tabId: string }) {
  const recorded = useExecutionStore((s) => s.recordedEntries[tabId])
  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const bodyMode = useUIStore((s) => s.bodyModes[tabId] ?? 'form')
  const formRows = useUIStore((s) => s.formRows[tabId] ?? NO_ROWS)
  const urlencodedRows = useUIStore((s) => s.urlencodedRows[tabId] ?? NO_ROWS)
  const pathParams = useUIStore((s) => s.pathParamDrafts[tabId] ?? NO_PATH_VALUES)
  const applyRequestPatch = useUIStore((s) => s.applyRequestPatch)

  const baseline = useMemo(() => (recorded ? buildHistoryBaseline(recorded) : null), [recorded])
  const current = useMemo(
    () => draft && requestSnapshotOf({
      method: draft.method,
      url: draft.url,
      pathParams,
      headers: draft.headers ?? NO_HEADERS,
      bodyMode,
      body: draft.body,
      formRows,
      urlencodedRows,
    }),
    [draft, pathParams, bodyMode, formRows, urlencodedRows],
  )
  // Send ignores a row with no name, so a row just added and not yet named is not a change. Only the
  // comparison drops them: Undo works on the tab's own rows and leaves them in place.
  const lines = useMemo(() => {
    if (!baseline || !current) return []
    const named = <T extends { key: string }>(rows: T[]) => rows.filter((row) => row.key.trim() !== '')
    return describeRequestChanges(
      baseline,
      { ...current, headers: named(current.headers), formRows: named(current.formRows), urlencodedRows: named(current.urlencodedRows) },
      [],
    )
  }, [baseline, current])

  // The last Undo removes the whole section with the focused button in it: focus goes to the address field.
  // Any other change of the list clears the mark, so a later edit that empties it leaves focus where it is.
  const undoneLast = useRef(false)
  const empty = lines.length === 0
  useEffect(() => {
    if (!empty) {
      undoneLast.current = false
      return
    }
    if (!undoneLast.current) return
    undoneLast.current = false
    document.querySelector<HTMLElement>('input[aria-label="Request URL"]')?.focus()
  }, [lines, empty])

  if (!baseline || !current || empty) return null

  return (
    <section className="shrink-0 border-b border-border bg-muted/20 px-3 py-1.5 max-h-28 overflow-y-auto">
      <h3 className="text-[11px] font-medium text-foreground mb-0.5">What changed from the recording</h3>
      <RequestChangeList lines={lines} onUndo={(line) => {
        undoneLast.current = lines.length === 1
        applyRequestPatch(tabId, undoRequestChange(current, baseline, line))
      }} />
    </section>
  )
}
