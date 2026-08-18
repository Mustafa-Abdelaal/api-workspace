import { JsonTreeNode } from '@/features/request/components/JsonTreeNode'
import { renderHighlightedJson } from '@/lib/jsonHighlight'

export type BodyMode = 'raw' | 'pretty'

interface ResponseBodyViewProps {
  body: string
  bodyMode: BodyMode
  /** Forwarded to the root JsonTreeNode — see JsonTreeNodeProps for semantics. */
  expandToken?: number
  expandTarget?: boolean
}

function parseJSON(body: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(body) }
  } catch {
    return { ok: false }
  }
}

export function ResponseBodyView({ body, bodyMode, expandToken, expandTarget }: ResponseBodyViewProps) {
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
          <JsonTreeNode value={parsed.value} expandToken={expandToken} expandTarget={expandTarget} />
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
