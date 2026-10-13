import { useState } from 'react'
import { X } from 'lucide-react'
import { JsonTreeNode } from '@/features/request/components/JsonTreeNode'
import { renderHighlightedJson } from '@/lib/jsonHighlight'
import { jsonValueMatchesQuery } from '@/lib/jsonTreeSearch'

export type BodyMode = 'raw' | 'pretty'

interface ResponseBodyViewProps {
  body: string
  bodyMode: BodyMode
  /** The response's Content-Type header (any case-insensitive match, already looked up by
   * the caller). Decides how a body that isn't JSON is labelled in Pretty mode. */
  contentType?: string | null
  /** Forwarded to the root JsonTreeNode — see JsonTreeNodeProps for semantics. */
  expandToken?: number
  expandTarget?: boolean
  projectId?: string | null
  environmentId?: string | null
  /** Forwarded to the root JsonTreeNode's "View in contract" leaf action — see
   * JsonTreeNodeProps for semantics. */
  resourceId?: string | null
  resourceFieldNames?: Set<string>
  contractMaxDepth?: number
  onNavigateToContractField?: (resourceId: string, fieldName: string) => void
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

// HTML and text responses are legitimate, so a body that isn't JSON is only a warning when
// the server claimed JSON (2026-10-05 UX audit UX-response-nonjson-warning).
function describeNonJsonBody(contentType: string | null | undefined): { warning: boolean; label: string } {
  const mediaType = contentType?.split(';')[0].trim().toLowerCase() ?? ''
  if (mediaType.includes('json')) return { warning: true, label: 'Could not parse response as JSON' }
  if (!mediaType) return { warning: false, label: 'Not a JSON response · no Content-Type header' }
  const kind =
    mediaType === 'text/html' ? 'HTML response'
    : mediaType.includes('xml') ? 'XML response'
    : mediaType === 'text/plain' ? 'Plain text response'
    : 'Not a JSON response'
  return { warning: false, label: `${kind} · ${mediaType}` }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(0)} KB`
}

export function ResponseBodyView({
  body,
  bodyMode,
  contentType,
  expandToken,
  expandTarget,
  projectId,
  environmentId,
  resourceId,
  resourceFieldNames,
  contractMaxDepth,
  onNavigateToContractField,
}: ResponseBodyViewProps) {
  const [forceRenderLarge, setForceRenderLarge] = useState(false)
  // Search-within-body (2026-08-20 UX audit §21/§23) — pretty/tree mode only, scoped to
  // the currently open response. Local, not persisted: it's a transient lookup aid, not
  // a saved preference.
  const [query, setQuery] = useState('')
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
  const trimmedQuery = query.trim().toLowerCase()

  return (
    <>
      {bodyMode === 'raw' || !body ? (
        <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-words">
          {!body ? '(empty response)' : rawParsed?.ok ? renderHighlightedJson(body) : body}
        </pre>
      ) : parsed && parsed.ok ? (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1">
            <input
              className="flex-1 h-6 text-xs bg-background border border-border rounded-sm px-2 placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring"
              placeholder="Search response…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search response body"
            />
            {query && (
              <button
                className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm shrink-0"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                title="Clear search"
              >
                <X size={11} />
              </button>
            )}
          </div>
          {trimmedQuery && !jsonValueMatchesQuery(parsed.value, undefined, trimmedQuery) ? (
            <div className="py-4 text-center text-xs text-muted-foreground">
              No matches for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="bg-muted/30 rounded p-2 overflow-auto max-h-72" aria-label="Response tree">
              {/* No AmbientTexture here: identity is never spent decorating the JSON a user is
                  reading (DESIGN.md; 2026-10-05 UX audit UX-sidebar-lattice-texture). */}
              <JsonTreeNode
                value={parsed.value}
                expandToken={expandToken}
                expandTarget={expandTarget}
                projectId={projectId}
                environmentId={environmentId}
                filterQuery={trimmedQuery || undefined}
                resourceId={resourceId}
                resourceFieldNames={resourceFieldNames}
                contractMaxDepth={contractMaxDepth}
                onNavigateToContractField={onNavigateToContractField}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <NonJsonBodyLabel contentType={contentType} />
          <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-words">
            {body}
          </pre>
        </div>
      )}
    </>
  )
}

function NonJsonBodyLabel({ contentType }: { contentType: string | null | undefined }) {
  const { warning, label } = describeNonJsonBody(contentType)
  return (
    <span className={warning ? 'text-xs text-yellow-700 dark:text-yellow-400' : 'text-xs text-muted-foreground'}>
      {label}
    </span>
  )
}
