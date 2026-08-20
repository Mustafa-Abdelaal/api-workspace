import { useState } from 'react'
import { JsonTreeNode } from '@/features/request/components/JsonTreeNode'
import { renderHighlightedJson } from '@/lib/jsonHighlight'

export type BodyMode = 'raw' | 'pretty'

interface ResponseBodyViewProps {
  body: string
  bodyMode: BodyMode
  /** Forwarded to the root JsonTreeNode — see JsonTreeNodeProps for semantics. */
  expandToken?: number
  expandTarget?: boolean
  projectId?: string | null
  environmentId?: string | null
}

function parseJSON(body: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(body) }
  } catch {
    return { ok: false }
  }
}

// No windowing/virtualization in the frontend (2026-08-20 UX audit P2-10) — a large
// response would otherwise synchronously render its full syntax-highlighted string or
// its full JsonTreeNode tree on every mode/expand toggle. Gate the expensive render
// paths behind an explicit opt-in past this size instead of reaching for a
// virtualization dependency, per the audit's own recommended fix.
const LARGE_BODY_THRESHOLD_BYTES = 300_000

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(0)} KB`
}

export function ResponseBodyView({
  body,
  bodyMode,
  expandToken,
  expandTarget,
  projectId,
  environmentId,
}: ResponseBodyViewProps) {
  const [forceRenderLarge, setForceRenderLarge] = useState(false)
  // Re-guard on every new response — opting into one large body shouldn't silently
  // skip the guard for whatever the next request happens to return. Adjusting state
  // during render (not an effect) per React's own guidance for resetting state when
  // a prop changes.
  const [priorBody, setPriorBody] = useState(body)
  if (body !== priorBody) {
    setPriorBody(body)
    setForceRenderLarge(false)
  }
  const byteSize = new TextEncoder().encode(body).length
  const isLarge = byteSize > LARGE_BODY_THRESHOLD_BYTES

  if (isLarge && !forceRenderLarge) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-8 bg-muted/30 rounded p-2 text-center">
        <span className="text-xs text-muted-foreground max-w-xs">
          This response is {formatBytes(byteSize)} — rendering it fully may be slow.
        </span>
        <button
          className="text-xs font-medium text-foreground underline hover:no-underline"
          onClick={() => setForceRenderLarge(true)}
        >
          Show full response anyway
        </button>
      </div>
    )
  }

  const parsed = bodyMode === 'pretty' ? parseJSON(body) : null
  const rawParsed = bodyMode === 'raw' && body ? parseJSON(body) : null

  return (
    <>
      {bodyMode === 'raw' || !body ? (
        <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-words">
          {!body ? '(empty response)' : rawParsed?.ok ? renderHighlightedJson(body) : body}
        </pre>
      ) : parsed && parsed.ok ? (
        <div className="bg-muted/30 rounded p-2 overflow-auto max-h-72" aria-label="Response tree">
          <JsonTreeNode
            value={parsed.value}
            expandToken={expandToken}
            expandTarget={expandTarget}
            projectId={projectId}
            environmentId={environmentId}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-yellow-700 dark:text-yellow-400">Could not parse response as JSON</span>
          <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-words">
            {body}
          </pre>
        </div>
      )}
    </>
  )
}
