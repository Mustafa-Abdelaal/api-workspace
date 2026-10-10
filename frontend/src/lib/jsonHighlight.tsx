import type { ReactNode } from 'react'

// Matches JsonTreeNode's color semantics so every JSON surface in the app —
// Raw response, Pretty response, and the request Body editor — reads as the
// same data, not visually different tools. Regex-based rather than a real
// tokenizer since none of these surfaces need interactive/structural nodes.
const JSON_TOKEN_PATTERN = /"(?:\\.|[^"\\])*"(?:\s*:)?|\btrue\b|\bfalse\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g

export function renderHighlightedJson(source: string): ReactNode[] {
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
        ? 'text-green-800 dark:text-green-400'
        : token === 'true' || token === 'false'
          ? 'text-yellow-700 dark:text-yellow-400'
          : token === 'null'
            ? 'text-muted-foreground'
            : 'text-blue-700 dark:text-blue-400'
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
