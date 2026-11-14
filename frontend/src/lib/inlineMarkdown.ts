/**
 * Parses a single line of markdown into inline tokens for safe rendering as React elements.
 *
 * Only three marks are recognised, in this order: code (backticks), bold (double asterisks),
 * and links (http(s) or mailto targets). Anything else stays literal text — `_`/`*` italics
 * would mangle snake_case names, and there is no nesting, no HTML and no dependency.
 * The stored string is the raw markdown; this only formats the view.
 */
export type InlineToken = { kind: 'text' | 'bold' | 'code' | 'link'; text: string; href?: string }

/** One global regex, three alternatives in order. Character classes exclude `*`, backtick and
 *  newline on purpose, so an unclosed `**` can never backtrack badly. */
const INLINE_MARKDOWN = /`[^`\n]+`|\*\*[^*\n]+?\*\*|\[[^\]\n]+\]\((?:https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g

export function parseInlineMarkdown(source: string): InlineToken[] {
  const tokens: InlineToken[] = []
  let lastIndex = 0
  for (const match of source.matchAll(INLINE_MARKDOWN)) {
    const [full] = match
    const index = match.index ?? 0
    // Text between matches is never dropped.
    if (index > lastIndex) {
      tokens.push({ kind: 'text', text: source.slice(lastIndex, index) })
    }
    if (full[0] === '`') {
      tokens.push({ kind: 'code', text: full.slice(1, -1) })
    } else if (full.startsWith('**')) {
      tokens.push({ kind: 'bold', text: full.slice(2, -2) })
    } else {
      const marker = full.indexOf('](')
      tokens.push({ kind: 'link', text: full.slice(1, marker), href: full.slice(marker + 2, -1) })
    }
    lastIndex = index + full.length
  }
  if (lastIndex < source.length) {
    tokens.push({ kind: 'text', text: source.slice(lastIndex) })
  }
  return tokens
}
