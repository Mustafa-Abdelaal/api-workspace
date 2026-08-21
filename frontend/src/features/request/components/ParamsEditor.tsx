import { useState, useEffect, useRef } from 'react'
import { Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getParamsBasePath } from '@/lib/urlUtils'
import { useUIStore } from '@/lib/store'
import { useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { VariableInput } from './VariableInput'
import type { Endpoint, QueryParamRow } from '@/types/endpoint'

interface ParamsEditorRow extends QueryParamRow {
  id: string
}

interface ParamsEditorProps {
  endpoint: Endpoint | null
  projectId: string
  tabId: string
  onCountChange?: (count: number) => void
}

// Simple parse — no decoding so {{variable}} tokens survive the round-trip.
function parseQueryString(url: string): Omit<ParamsEditorRow, 'id'>[] {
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
function serializeRows(rows: ParamsEditorRow[]): string {
  return rows
    .filter((r) => r.enabled && (r.key ?? '').trim())
    .map((r) => `${(r.key ?? '').trim()}=${r.value ?? ''}`)
    .join('&')
}

export function ParamsEditor({ endpoint, projectId, tabId, onCountChange }: ParamsEditorProps) {
  const draftUrl = useUIStore((s) => s.requestDrafts[tabId]?.url ?? '')
  const setDraftUrl = useUIStore((s) => s.setDraftUrl)
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)
  const updateEndpoint = useUpdateEndpoint(projectId)
  const suggestions = useAllVariableSuggestions(projectId)

  const [rows, setRows] = useState<ParamsEditorRow[]>(() =>
    (endpoint?.query_params ?? []).map((p) => ({ ...p, id: crypto.randomUUID() })),
  )

  // Tracks whether the last draftUrl change originated from rows (to break the sync loop).
  const sourceRef = useRef<'rows' | null>(null)
  const urlMountedRef = useRef(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // URL → rows: when the user manually types ?key=val directly into the URL bar.
  useEffect(() => {
    if (!urlMountedRef.current) {
      urlMountedRef.current = true
      return
    }
    if (sourceRef.current === 'rows') {
      // This draftUrl change was triggered by applyRows — skip to avoid a loop.
      sourceRef.current = null
      return
    }
    const parsed = parseQueryString(draftUrl)
    if (parsed.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRows(parsed.map((p) => ({ ...p, id: crypto.randomUUID() })))
    }
  }, [draftUrl])

  useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
  }, [])

  // Single mutation point: updates rows state, URL bar, and debounces backend save.
  function applyRows(nextRows: ParamsEditorRow[]) {
    sourceRef.current = 'rows'
    setRows(nextRows)
    const qs = serializeRows(nextRows)
    const path = getParamsBasePath(draftUrl)
    setDraftUrl(tabId, qs ? `${path}?${qs}` : path)
    if (endpoint) {
      setSaveStatus(tabId, 'unsaved')
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(() => {
        setSaveStatus(tabId, 'saving')
        updateEndpoint.mutate({
          id: endpoint.id,
          payload: {
            query_params: nextRows.map(({ key, value, enabled }) => ({ key, value, enabled })),
          },
        }, {
          onSuccess: () => setSaveStatus(tabId, 'saved'),
          onError: () => setSaveStatus(tabId, 'unsaved'),
        })
      }, 500)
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

  const activeCount = rows.filter((r) => r.enabled && (r.key ?? '').trim()).length

  useEffect(() => {
    onCountChange?.(activeCount)
  }, [activeCount, onCountChange])

  return (
    <div className="flex flex-col flex-1 overflow-y-auto">
      {/* Column headers */}
      <div className="flex items-center gap-1 px-3 py-1 border-b border-border/50 shrink-0">
        <div className="w-4 shrink-0" />
        <span className="flex-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Key</span>
        <span className="flex-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Value</span>
        <div className="w-6 shrink-0" />
      </div>

      {/* Rows */}
      <div className="flex flex-col gap-0.5 px-2 py-2">
        {rows.map((row) => (
          <div key={row.id} className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={row.enabled}
              onChange={(e) => updateRow(row.id, { enabled: e.target.checked })}
              className="w-3 h-3 shrink-0 accent-primary cursor-pointer"
              aria-label="Enable parameter"
            />
            <input
              className={cn(
                'flex-1 h-7 bg-transparent border border-border/50 rounded text-xs font-mono px-2 focus:outline-none focus:border-ring/60 transition-colors',
                !row.enabled && 'opacity-50',
              )}
              placeholder="key"
              value={row.key ?? ''}
              onChange={(e) => updateRow(row.id, { key: e.target.value })}
              aria-label="Parameter key"
            />
            <VariableInput
              className={cn(
                'flex-1 h-7 bg-transparent border border-border/50 rounded text-xs font-mono px-2 focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0',
                !row.enabled && 'opacity-50',
              )}
              placeholder="value"
              value={row.value ?? ''}
              onChange={(v) => updateRow(row.id, { value: v })}
              suggestions={suggestions}
              aria-label="Parameter value"
            />
            <button
              className="w-6 h-6 flex items-center justify-center shrink-0 text-muted-foreground hover:text-destructive transition-colors"
              onClick={() => removeRow(row.id)}
              aria-label="Remove parameter"
            >
              <X size={10} />
            </button>
          </div>
        ))}

        <button
          className="self-start flex items-center gap-1 mt-1 h-7 px-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
          onClick={addRow}
        >
          <Plus size={11} />
          Add Parameter
        </button>
      </div>

      {activeCount > 0 && (
        <p className="px-3 text-[10px] text-muted-foreground">
          {activeCount} active param{activeCount !== 1 ? 's' : ''} will be appended to the URL when sending
        </p>
      )}
    </div>
  )
}
