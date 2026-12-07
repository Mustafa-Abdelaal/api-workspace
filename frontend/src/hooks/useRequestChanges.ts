import { useCallback, useMemo } from 'react'
import { useUIStore } from '@/lib/store'
import { requestSnapshotOf } from '@/lib/historyTab'
import { serializeBinaryBody } from '@/lib/multipartBody'
import { describeRequestChanges, type RequestChangeLine, type RequestSnapshot } from '@/lib/requestChanges'
import { undoRequestChange } from '@/lib/requestUndo'
import type { FormBodyRow, MultipartRow, RequestHeader } from '@/types/request'

const NO_ROWS: FormBodyRow[] = []
const NO_MULTIPART_ROWS: MultipartRow[] = []
const NO_HEADERS: RequestHeader[] = []
const NO_PATH_VALUES: Record<string, string> = {}
const NO_LINES: RequestChangeLine[] = []

/**
 * What differs between a tab's request now and a `baseline` (a History tab's recording, or an endpoint
 * tab as it was before a History row was loaded into it): one line per difference, each undoable on its
 * own, all undoable together. The editors mark the row a line is about (`HistoryChangesContext`); nothing
 * here is shown as a list. Hidden values carry no value in their line, so a hidden line is marked but never
 * printed. `kept` lines (hidden values a load kept) are passed through after the differences.
 */
export function useRequestChanges(tabId: string, baseline: RequestSnapshot | null, kept: RequestChangeLine[] = NO_LINES) {
  const draft = useUIStore((s) => (baseline ? s.requestDrafts[tabId] : undefined))
  const bodyMode = useUIStore((s) => s.bodyModes[tabId] ?? 'form')
  const formRows = useUIStore((s) => s.formRows[tabId] ?? NO_ROWS)
  const urlencodedRows = useUIStore((s) => s.urlencodedRows[tabId] ?? NO_ROWS)
  const multipartRows = useUIStore((s) => s.multipartRows[tabId] ?? NO_MULTIPART_ROWS)
  const pathParams = useUIStore((s) => s.pathParamDrafts[tabId] ?? NO_PATH_VALUES)
  const applyRequestPatch = useUIStore((s) => s.applyRequestPatch)

  const current = useMemo(
    () => draft && requestSnapshotOf({
      method: draft.method,
      url: draft.url,
      pathParams,
      headers: draft.headers ?? NO_HEADERS,
      bodyMode,
      // A Binary tab's body is its file, which the rows hold (a file picked after the last save isn't in `draft.body`).
      body: bodyMode === 'binary' ? serializeBinaryBody(multipartRows) : draft.body,
      formRows,
      urlencodedRows,
      multipartRows: multipartRows.filter((r) => r.kind !== 'binary'),
    }),
    [draft, pathParams, bodyMode, formRows, urlencodedRows, multipartRows],
  )
  // Send ignores a row with no name, so a row just added and not yet named is not a change. Only the
  // comparison drops them: Undo works on the tab's own rows and leaves them in place.
  const lines = useMemo(() => {
    if (!baseline || !current) return NO_LINES
    const named = <T extends { key: string }>(rows: T[]) => rows.filter((row) => row.key.trim() !== '')
    const differences = describeRequestChanges(
      baseline,
      { ...current, headers: named(current.headers), formRows: named(current.formRows), urlencodedRows: named(current.urlencodedRows), multipartRows: named(current.multipartRows) },
      [],
    )
    return kept.length > 0 ? [...differences, ...kept] : differences
  }, [baseline, current, kept])

  const revert = useCallback((line: RequestChangeLine) => {
    if (!baseline || !current) return
    applyRequestPatch(tabId, undoRequestChange(current, baseline, line))
  }, [baseline, current, applyRequestPatch, tabId])

  /** The whole request back to the baseline: method, address, path values, headers and body. */
  const revertAll = useCallback(() => {
    if (!baseline) return
    applyRequestPatch(tabId, {
      method: baseline.method,
      url: baseline.url,
      pathParams: baseline.pathParams,
      headers: baseline.headers,
      bodyMode: baseline.bodyMode,
      body: baseline.body,
      formRows: baseline.formRows,
      urlencodedRows: baseline.urlencodedRows,
      multipartRows: baseline.multipartRows,
    })
  }, [baseline, applyRequestPatch, tabId])

  return { lines, revert, revertAll }
}
