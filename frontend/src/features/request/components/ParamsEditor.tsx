import { useState, useEffect, useMemo, useRef } from 'react'
import { AlertTriangle, Info, Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getParamsBasePath } from '@/lib/urlUtils'
import { extractPathParamKeys } from '@/lib/urlTokens'
import { useUIStore } from '@/lib/store'
import { playRowAdd, playRowRemove, playTick } from '@/lib/sakuga/playRow'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { parseBulkKeyValue, serializeBulkKeyValue } from '@/lib/bulkKeyValue'
import { VariableInput } from './VariableInput'
import { PathParamRows } from './PathParamRows'
import { FieldNote } from '@/components/FieldNote'
import { FieldFlags } from '@/features/fields/components/FieldFlags'
import { EnumValueInput } from './EnumValueInput'
import { isOffEnumValue, offEnumMessage } from '@/lib/enumValue'
import { NotSavedHint } from './NotSavedHint'
import { fieldNoteId, findFieldNote } from '@/lib/fieldNotes'
import type { Endpoint, QueryParamRow } from '@/types/endpoint'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { useChangeMarks, lineForRow, ghostLines } from '@/components/journal/HistoryChangesContext'
import { ChangedValue, GhostRow, RevertButton, CHANGED_ROW_CLASS } from '@/components/journal/ChangeMarks'

interface ParamsEditorRow extends QueryParamRow {
  id: string
}

interface ParamsEditorProps {
  endpoint: Endpoint | null
  projectId: string
  tabId: string
  /** The team's notes; a query row shows the one keyed `query:<key>` under it (ADR 038 §3). */
  fieldNotes?: Record<string, string> | null
  /** A source-managed endpoint (ADR 038 §1): its query keys are sync's, so a key added, renamed
   *  or removed here is sent but never saved; values and on/off still save (F24-RUN). */
  sourceManaged?: boolean
  onCountChange?: (count: number) => void
}

// Simple parse — no decoding so {{variable}} tokens survive the round-trip.
// eslint-disable-next-line react-refresh/only-export-components -- shared with RequestPanel's cURL paste so Save keeps the query rows
export function parseQueryString(url: string): Omit<ParamsEditorRow, 'id'>[] {
  const qIdx = url.indexOf('?')
  if (qIdx === -1) return []
  return url
    .slice(qIdx + 1)
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const eqIdx = pair.indexOf('=')
      return {
        key: eqIdx === -1 ? pair : pair.slice(0, eqIdx),
        value: eqIdx === -1 ? '' : pair.slice(eqIdx + 1),
        enabled: true,
      }
    })
}

// No encoding so {{variable}} tokens survive the round-trip.
function serializeRows(rows: QueryParamRow[]): string {
  return rows
    .filter((r) => r.enabled && (r.key ?? '').trim())
    .map((r) => `${(r.key ?? '').trim()}=${r.value ?? ''}`)
    .join('&')
}

export function ParamsEditor({ endpoint, projectId, tabId, fieldNotes, sourceManaged = false, onCountChange }: ParamsEditorProps) {
  const draftUrl = useUIStore((s) => s.requestDrafts[tabId]?.url ?? '')
  const setDraftUrl = useUIStore((s) => s.setDraftUrl)
  const setQueryParamDraft = useUIStore((s) => s.setQueryParamDraft)
  // Seeded by RequestPanel's initDraft at tab-open and updated on every edit below —
  // preferred over `endpoint.query_params` so a remount (switching sub-tabs away from
  // Params and back) picks up in-progress, not-yet-saved edits instead of reverting to
  // the last-persisted value (2026-08-30 auto-save removal — this used to be masked by
  // the 500ms autosave keeping `endpoint.query_params` itself always near-current).
  const queryParamDraft = useUIStore((s) => (endpoint ? s.queryParamDrafts[tabId] : undefined))
  const suggestions = useAllVariableSuggestions(projectId)

  // `:name` path params are derived from the URL itself — rows appear/disappear as segments
  // are typed or removed, and only their values are edited here. Values live in the store
  // (seeded by RequestPanel's initDraft) so Send and a manual Save read them regardless of
  // which sub-tab is mounted.
  const pathParamKeys = useMemo(() => extractPathParamKeys(draftUrl), [draftUrl])
  const pathParamDraft = useUIStore((s) => s.pathParamDrafts[tabId])
  const setPathParamDraft = useUIStore((s) => s.setPathParamDraft)

  function updatePathParam(key: string, value: string) {
    setPathParamDraft(tabId, { ...pathParamDraft, [key]: value })
  }

  // The address can change while this editor is unmounted (the full-screen response's slim bar edits it with the
  // side menu closed), and nothing re-reads it on mount. So the rows are checked against the address once, here:
  // when its enabled params differ from the draft's, the address wins and only the disabled rows are kept.
  const [initial] = useState(() => {
    const urlRows = parseQueryString(draftUrl)
    // The Scratchpad has no endpoint and no stored rows: its address is the only source, so a mount (the sub-tab
    // switch, the full-screen side menu opening) shows the address's params instead of an empty table that the
    // next edit would write back over them.
    const base = endpoint ? queryParamDraft ?? endpoint.query_params ?? [] : urlRows
    // Only a draft the store holds is checked: without one the rows come from the saved endpoint, not from an edit.
    // The stored rows go through the same write-out-and-split first: a value holding `&` without an `=` after it
    // (q = "Tom & Jerry") does not survive that round trip, and would otherwise look like an edit of the address.
    const stale = queryParamDraft !== undefined
      && serializeRows(urlRows) !== serializeRows(parseQueryString(`?${serializeRows(base)}`))
    const reconciled = stale ? [...urlRows, ...base.filter((p) => !p.enabled)] : base
    return { rows: reconciled.map((p) => ({ ...p, id: crypto.randomUUID() })), stale }
  })
  const [rows, setRows] = useState<ParamsEditorRow[]>(initial.rows)
  // A History tab marks what differs from its recording on the row (null in every other tab).
  const marks = useChangeMarks()

  // A Save or Send before any row is touched must read the same params the rows show.
  useEffect(() => {
    if (initial.stale && endpoint) {
      setQueryParamDraft(tabId, initial.rows.map(({ key, value, enabled }) => ({ key, value, enabled })))
    }
    // Mount only: `initial` is fixed for this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Tracks whether the last draftUrl change originated from rows (to break the sync loop).
  const sourceRef = useRef<'rows' | null>(null)
  const lastSyncedUrlRef = useRef(draftUrl)

  // URL → rows: when the user manually types ?key=val directly into the URL bar.
  useEffect(() => {
    // Compare against the URL this editor last synced from, not a "has mounted" flag: the
    // flag is already set when React StrictMode re-runs the mount effect, which re-parsed an
    // unchanged URL and marked the tab unsaved just for switching to the Params sub-tab.
    if (lastSyncedUrlRef.current === draftUrl) return
    lastSyncedUrlRef.current = draftUrl
    if (sourceRef.current === 'rows') {
      // This draftUrl change was triggered by applyRows — skip to avoid a loop.
      sourceRef.current = null
      return
    }
    const parsed = parseQueryString(draftUrl)
    const nextRows = parsed.map((p) => ({ ...p, id: crypto.randomUUID() }))
    setRows(nextRows)
    if (endpoint) {
      setQueryParamDraft(tabId, nextRows.map(({ key, value, enabled }) => ({ key, value, enabled })))
    }
    // Deliberately depends on `draftUrl` alone — `endpoint` is only read for a truthy
    // check below, so a stale closure reference across renders is harmless, and
    // including it would re-run this effect on every endpoint-list refetch (including
    // the one a manual Save triggers) against an unchanged `draftUrl`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftUrl])

  // Single mutation point: updates rows state, the URL bar, and the store's shadow
  // copy read by a manual Save (2026-08-30 — replaced the previous debounced
  // autosave; persistence now happens only via RequestPanel's Save action).
  function applyRows(nextRows: ParamsEditorRow[]) {
    sourceRef.current = 'rows'
    setRows(nextRows)
    const qs = serializeRows(nextRows)
    const path = getParamsBasePath(draftUrl)
    setDraftUrl(tabId, qs ? `${path}?${qs}` : path)
    if (endpoint) {
      setQueryParamDraft(tabId, nextRows.map(({ key, value, enabled }) => ({ key, value, enabled })))
    }
  }

  function addRow() {
    applyRows([...rows, { id: crypto.randomUUID(), key: '', value: '', enabled: true }])
  }

  function removeRow(id: string) {
    applyRows(rows.filter((r) => r.id !== id))
  }

  function updateRow(id: string, patch: Partial<Omit<ParamsEditorRow, 'id'>>) {
    applyRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  // Bulk mode ("Table" | "Bulk Edit"), matching HeadersEditor's toggle and the
  // Form-First Input Principle (docs/rules/postman-ui.md). `bulkText` is the raw
  // textarea's own source of truth while active — parsed rows are committed via
  // applyRows on every change (also keeps the URL bar's query string in sync).
  const [bulkMode, setBulkMode] = useState(false)
  const [bulkText, setBulkText] = useState('')

  function handleSwitchToTable() {
    setBulkMode(false)
  }

  function handleSwitchToBulk() {
    setBulkText(serializeBulkKeyValue(rows))
    setBulkMode(true)
  }

  function handleBulkTextChange(text: string) {
    setBulkText(text)
    applyRows(parseBulkKeyValue(text).map((row) => ({ ...row, id: crypto.randomUUID() })))
  }

  // What the document says about each key (UX-run-query-params-no-metadata); a key it lacks has none.
  const docsByKey = useMemo(
    () => new Map((endpoint?.query_param_docs ?? []).map((doc) => [doc.key, doc])),
    [endpoint?.query_param_docs],
  )

  const activeCount = rows.filter((r) => r.enabled && (r.key ?? '').trim()).length
  const keysHintId = sourceManaged ? `${tabId}-query-keys-not-saved` : undefined

  useEffect(() => {
    onCountChange?.(activeCount + pathParamKeys.length)
  }, [activeCount, pathParamKeys.length, onCountChange])

  return (
    <div className="flex flex-col flex-1 overflow-y-auto" data-kv-editor>
      {pathParamKeys.length > 0 && (
        <>
          <div className="flex flex-col gap-1 px-2 pt-2 pb-2 border-b border-border">
            <span className="px-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Path Params</span>
            <PathParamRows
              keys={pathParamKeys}
              values={pathParamDraft}
              onChange={updatePathParam}
              suggestions={suggestions}
              docs={endpoint?.path_param_docs}
              gutters
            />
          </div>
          <span className="px-3 pt-2 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Query Params</span>
        </>
      )}
      <div className="flex items-center gap-2 px-3 pt-2">
      <div
        className="flex items-center gap-0"
        role="tablist" onKeyDown={handleTablistKeyDown}
        aria-label="Parameter input mode"
      >
        <button
          role="tab"
          aria-selected={!bulkMode}
          onClick={handleSwitchToTable}
          className={cn(
            'h-6 px-3 text-xs font-medium rounded-l border border-border transition-colors',
            !bulkMode
              ? 'bg-muted/60 text-foreground border-border'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          Table
        </button>
        <button
          role="tab"
          aria-selected={bulkMode}
          onClick={handleSwitchToBulk}
          className={cn(
            'h-6 px-3 text-xs font-medium rounded-r border border-l-0 border-border transition-colors',
            bulkMode
              ? 'bg-muted/60 text-foreground'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          Bulk Edit
        </button>
      </div>
      {keysHintId && (
        <NotSavedHint id={keysHintId}>
          A query key you add, rename or remove is used by Send only. Values and on/off still save for the keys already there.
        </NotSavedHint>
      )}
      </div>

      {bulkMode ? (
        <div className="flex flex-col gap-1.5 px-3 py-2">
          <textarea
            value={bulkText}
            onChange={(e) => handleBulkTextChange(e.target.value)}
            placeholder={'status: open\nlimit: 10\n// debug: 1'}
            aria-label="Bulk edit parameters"
            aria-describedby={keysHintId}
            spellCheck={false}
            className="min-h-[140px] w-full resize-y rounded border border-input bg-input/30 px-2 py-1.5 text-xs font-mono text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring transition-colors"
          />
          <p className="text-[10px] text-muted-foreground">
            One <span className="font-mono">key: value</span> pair per line. Prefix a line with{' '}
            <span className="font-mono">//</span> to disable it.
          </p>
        </div>
      ) : (
        <>
          {/* Column headers */}
          <div className="flex items-center gap-1 px-3 py-1 border-b border-border/50 shrink-0">
            <div className="w-4 shrink-0" />
            <span className="flex-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Key</span>
            <span className="flex-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Value</span>
            <div className="w-6 shrink-0" />
          </div>

          {/* Rows */}
          <div className="flex flex-col gap-0.5 px-2 py-2">
            {rows.map((row) => {
              const mark = marks ? lineForRow(marks.lines, 'query', row, rows) : null
              const note = findFieldNote(fieldNotes, 'query', row.key ?? '')
              const noteId = note ? fieldNoteId(`${tabId}-query`, row.id) : undefined
              const doc = docsByKey.get(row.key ?? '')
              const allowed = doc?.enum_values?.length ? doc.enum_values : null
              const offEnum = allowed !== null && isOffEnumValue(row.value ?? '', allowed)
              const description = doc?.description?.trim() || null
              const hintId = description ? `${fieldNoteId(`${tabId}-query`, row.id)}-hint` : undefined
              const enumNoteId = offEnum ? `${fieldNoteId(`${tabId}-query`, row.id)}-enum` : undefined
              const describedBy = [hintId, enumNoteId, noteId].filter(Boolean).join(' ') || undefined
              // The document's example, else its default, shows in an empty value.
              const placeholder = doc?.example ? `e.g. ${doc.example}` : doc?.default_value ? `default: ${doc.default_value}` : doc?.sample ? `sample: ${doc.sample}` : 'value'
              return (
              <div key={row.id} className="flex flex-col gap-0.5">
              <div data-kv-row className={cn('group/mark flex items-center gap-1', mark && CHANGED_ROW_CLASS)} title={mark?.kind === 'added' ? `Not in ${marks?.baselineName}` : undefined}>
                <input
                  type="checkbox"
                  checked={row.enabled}
                  onChange={(e) => {
                    playTick(e.currentTarget, e.target.checked)
                    updateRow(row.id, { enabled: e.target.checked })
                  }}
                  className="w-3 h-3 shrink-0 accent-primary cursor-pointer"
                  aria-label="Enable parameter"
                />
                <div className={cn('flex-1 min-w-0 flex items-center gap-1', !row.enabled && 'opacity-50')}>
                  <input
                    className="flex-1 min-w-0 h-7 bg-transparent border border-border/50 rounded text-xs font-mono px-2 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring transition-colors"
                    placeholder="key"
                    value={row.key ?? ''}
                    onChange={(e) => updateRow(row.id, { key: e.target.value })}
                    aria-label="Parameter key"
                    aria-describedby={keysHintId}
                  />
                  {doc?.type && (
                    <span className="shrink-0 text-[11px] font-mono text-muted-foreground">{doc.type}</span>
                  )}
                  {doc && <FieldFlags required={doc.required} nullable={false} side="request" className="shrink-0" />}
                </div>
                {allowed ? (
                  <div className={cn('flex-1 min-w-0', !row.enabled && 'opacity-50', mark && 'flex items-center gap-1 [&>:last-child]:min-w-0 [&>:last-child]:flex-1')}>
                    {mark && <ChangedValue line={mark} />}
                    <EnumValueInput
                      value={row.value ?? ''}
                      onChange={(v) => updateRow(row.id, { value: v })}
                      allowed={allowed}
                      labels={doc?.enum_labels ?? null}
                      suggestions={suggestions}
                      label="Parameter value"
                      name={row.key ?? ''}
                      aria-describedby={describedBy}
                    />
                  </div>
                ) : (
                  <div className={cn('flex-1 min-w-0', !row.enabled && 'opacity-50', mark && 'flex items-center gap-1 [&>:last-child]:min-w-0 [&>:last-child]:flex-1')}>
                    {mark && <ChangedValue line={mark} />}
                    <VariableInput
                      className="h-7 bg-transparent border border-border/50 rounded text-xs font-mono px-2 transition-colors shadow-none"
                      placeholder={placeholder}
                      value={row.value ?? ''}
                      onChange={(v) => updateRow(row.id, { value: v })}
                      suggestions={suggestions}
                      aria-label="Parameter value"
                      aria-describedby={describedBy}
                    />
                  </div>
                )}
                {marks && mark && mark.kind !== 'added' && (
                  <RevertButton label={`Revert parameter ${row.key ?? ''}`} onClick={() => marks.revert(mark)} />
                )}
                <button
                  className="w-6 h-6 flex items-center justify-center shrink-0 text-muted-foreground hover:text-destructive transition-colors"
                  onClick={(e) => {
                    playRowRemove(e.currentTarget)
                    removeRow(row.id)
                  }}
                  aria-label="Remove parameter"
                >
                  <X size={10} />
                </button>
              </div>
              {/* The document's description of the param, then a warning, then the team's note */}
              {description && hintId && (
                <p id={hintId} className="flex items-start gap-1 pl-5 pr-7 text-[11px] leading-snug text-muted-foreground">
                  <Info size={11} aria-hidden="true" className="mt-px shrink-0" />
                  <span className="min-w-0 break-words">{description}</span>
                </p>
              )}
              {offEnum && enumNoteId && (
                <p id={enumNoteId} className="flex items-start gap-1 pl-5 pr-7 text-[11px] leading-snug text-amber-700 dark:text-amber-400">
                  <AlertTriangle size={11} aria-hidden="true" className="mt-px shrink-0" />
                  <span className="min-w-0 break-words">{offEnumMessage(allowed, doc?.enum_labels ?? null)}</span>
                </p>
              )}
              {note && noteId && <FieldNote id={noteId} note={note} className="pl-5 pr-7" />}
              </div>
              )
            })}

            {marks && ghostLines(marks.lines, 'query', rows).map((line) => (
              <GhostRow key={`${line.key}:${line.index}`} line={line} onRestore={() => marks.revert(line)} />
            ))}

            <button
              className="self-start flex items-center gap-1 mt-1 h-7 px-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={(e) => {
                addRow()
                playRowAdd(e.currentTarget)
              }}
            >
              <Plus size={11} />
              Add Parameter
            </button>
          </div>
        </>
      )}

      {activeCount > 0 && (
        <p className="px-3 text-[10px] text-muted-foreground">
          {activeCount} active param{activeCount !== 1 ? 's' : ''} will be appended to the URL when sending
        </p>
      )}
    </div>
  )
}
