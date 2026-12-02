import { useRef } from 'react'
import { useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import type { HttpMethod } from '@/types/endpoint'
import { METHOD_COLORS } from '@/components/MethodBadge'
import { useChangeMarks, useBaselineName } from '@/components/journal/HistoryChangesContext'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

/** The same method colours as `METHOD_COLORS` in `components/MethodBadge.tsx` (Tailwind classes there, hex here because the effect draws on a canvas): keep the two in step with docs/rules/postman-ui.md. */
const METHOD_EFFECT_COLOURS: Record<HttpMethod, string> = {
  GET: '#3b82f6',
  POST: '#22c55e',
  PUT: '#eab308',
  PATCH: '#f97316',
  DELETE: '#ef4444',
}

interface MethodSelectorProps {
  tabId: string
  /** Id of a caption describing the selector (e.g. the "Not saved: managed by sync" hint). */
  describedBy?: string
}

export function MethodSelector({ tabId, describedBy }: MethodSelectorProps) {
  const method = useUIStore((s) => s.requestDrafts[tabId]?.method ?? 'GET')
  const setDraftMethod = useUIStore((s) => s.setDraftMethod)
  // A History tab marks a method that differs from its recording with a dot (null in every other tab).
  const recordedMethod = useChangeMarks()?.lines.find((l) => l.location === 'method')
  const baseline = useBaselineName()
  const selectRef = useRef<HTMLDivElement>(null)

  function changeMethod(next: HttpMethod) {
    setDraftMethod(tabId, next)
    void playEffect(selectRef.current, 'method-change', { colour: METHOD_EFFECT_COLOURS[next], name: next })
  }

  return (
    <div ref={selectRef} className="relative shrink-0 flex">
    <Select
      value={method}
      onValueChange={(v) => changeMethod(v as HttpMethod)}
    >
      <SelectTrigger
        size="sm"
        className={`w-24 font-mono text-xs font-bold border-0 rounded-none shadow-none focus:ring-0 bg-muted/40 ${METHOD_COLORS[method]}`}
        aria-label="HTTP method"
        aria-describedby={describedBy}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {HTTP_METHODS.map((m) => (
          <SelectItem key={m} value={m} className={`font-mono text-xs font-bold ${METHOD_COLORS[m]}`}>
            {m}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
    {recordedMethod && (
      <span className="pointer-events-none absolute right-1.5 top-1.5" title={`Was ${recordedMethod.from ?? ''} in ${baseline}`}>
        <span aria-hidden="true" className="block size-1.5 rounded-full bg-amber-700 dark:bg-amber-400" />
        <span className="sr-only">Changed from {baseline}, was {recordedMethod.from}</span>
      </span>
    )}
    </div>
  )
}
