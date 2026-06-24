import { useState, useEffect, useRef } from 'react'
import { Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { VariableInput } from './VariableInput'
import type { Endpoint, QueryParamRow } from '@/types/endpoint'

interface ParamsEditorRow extends QueryParamRow {
  id: string
}

interface ParamsEditorProps {
  endpoint: Endpoint
  projectId: string
  onCountChange?: (count: number) => void
}

export function ParamsEditor({ endpoint, projectId, onCountChange }: ParamsEditorProps) {
  const [rows, setRows] = useState<ParamsEditorRow[]>(() =>
    (endpoint.query_params ?? []).map((p) => ({ ...p, id: crypto.randomUUID() })),
  )
  const updateEndpoint = useUpdateEndpoint(projectId)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isMountedRef = useRef(false)
  const suggestions = useAllVariableSuggestions()

  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true
      return
    }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      updateEndpoint.mutate({
        id: endpoint.id,
        payload: {
          query_params: rows.map(({ key, value, enabled }) => ({ key, value, enabled })),
        },
      })
    }, 500)
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [rows]) // eslint-disable-line react-hooks/exhaustive-deps

  function addRow() {
    setRows((prev) => [...prev, { id: crypto.randomUUID(), key: '', value: '', enabled: true }])
  }

  function removeRow(id: string) {
    setRows((prev) => prev.filter((r) => r.id !== id))
  }

  function updateRow(id: string, patch: Partial<Omit<ParamsEditorRow, 'id'>>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  const activeCount = rows.filter((r) => r.enabled && r.key.trim()).length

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
              value={row.key}
              onChange={(e) => updateRow(row.id, { key: e.target.value })}
              aria-label="Parameter key"
            />
            <VariableInput
              className={cn(
                'flex-1 h-7 bg-transparent border border-border/50 rounded text-xs font-mono px-2 focus:outline-none focus:border-ring/60 transition-colors shadow-none focus-visible:ring-0',
                !row.enabled && 'opacity-50',
              )}
              placeholder="value"
              value={row.value}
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
