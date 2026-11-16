import type { ReactNode } from 'react'

// Matches JsonTreeNode's color semantics so every JSON surface in the app —
// Raw response, Pretty response, and the request Body editor — reads as the
// same data, not visually different tools. Regex-based rather than a real
// tokenizer since none of these surfaces need interactive/structural nodes.
const JSON_TOKEN_PATTERN = /"(?:\\.|[^"\\])*"(?:\s*:)?|\btrue\b|\bfalse\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g

export const SEARCH_MARK_CLASS = 'bg-yellow-500/40 text-inherit rounded-[1px] data-[current=true]:bg-orange-500/70'

/** Wraps EVERY case-insensitive occurrence of `query` in `text` with a `<mark>`.
 *  Returns `text` unchanged when `query` is empty. `query` is expected to be
 *  already lowercased by the caller, but lowercasing here is harmless. */
export function markMatches(text: string, query: string): ReactNode {
  if (!query) return text
  const needle = query.toLowerCase()
  const haystack = text.toLowerCase()
  const nodes: ReactNode[] = []
  let cursor = 0
  let index = haystack.indexOf(needle, cursor)
  while (index !== -1) {
    if (index > cursor) {
      nodes.push(<span key={`t-${cursor}`}>{text.slice(cursor, index)}</span>)
    }
    nodes.push(
      <mark key={`m-${index}`} className={SEARCH_MARK_CLASS}>
        {text.slice(index, index + needle.length)}
      </mark>,
    )
    cursor = index + needle.length
    index = haystack.indexOf(needle, cursor)
  }
  if (cursor < text.length) {
    nodes.push(<span key={`t-${cursor}`}>{text.slice(cursor)}</span>)
  }
  if (nodes.length === 0) return text
  return <>{nodes}</>
}

export function renderHighlightedJson(source: string, query?: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  JSON_TOKEN_PATTERN.lastIndex = 0
  while ((match = JSON_TOKEN_PATTERN.exec(source))) {
    if (match.index > lastIndex) {
      nodes.push(<span key={lastIndex}>{markMatches(source.slice(lastIndex, match.index), query ?? '')}</span>)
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
        {markMatches(token, query ?? '')}
      </span>,
    )
    lastIndex = match.index + token.length
  }
  if (lastIndex < source.length) {
    nodes.push(<span key={lastIndex}>{markMatches(source.slice(lastIndex), query ?? '')}</span>)
  }
  return nodes
}