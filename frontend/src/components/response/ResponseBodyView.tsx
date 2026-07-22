import type { ReactNode } from 'react'
import { JsonTreeNode } from '@/features/request/components/JsonTreeNode'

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

// Matches JsonTreeNode's color semantics so Raw and Pretty read as the same
// response, not two visually different tools. Regex-based rather than a real
// tokenizer since Raw is display-only — it never needs interactive nodes.
const JSON_TOKEN_PATTERN = /"(?:\\.|[^"\\])*"(?:\s*:)?|\btrue\b|\bfalse\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g

function renderHighlightedJson(source: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  JSON_TOKEN_PATTERN.lastIndex = 0
  while ((match = JSON_TOKEN_PATTERN.exec(source))) {
    if (match.index > lastIndex) {
      nodes.push(<span key={lastIndex}>{source.slice(lastIndex, match.index)}</span>)
    }
    const token = match[0]
    const isKey = /:\s*$/.test(token)
    const className = isKey
      ? 'text-foreground'
      : token.startsWith('"')
        ? 'text-green-400'
        : token === 'true' || token === 'false'
          ? 'text-yellow-400'
          : token === 'null'
            ? 'text-muted-foreground'
            : 'text-blue-400'
    nodes.push(
      <span key={match.index} className={className}>
        {token}
      </span>,
    )
    lastIndex = match.index + token.length
  }
  if (lastIndex < source.length) {
    nodes.push(<span key={lastIndex}>{source.slice(lastIndex)}</span>)
  }
  return nodes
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
          <span className="text-xs text-yellow-400">Could not parse response as JSON</span>
          <pre className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto max-h-72 whitespace-pre-wrap break-words">
            {body}
          </pre>
        </div>
      )}
    </>
  )
}
