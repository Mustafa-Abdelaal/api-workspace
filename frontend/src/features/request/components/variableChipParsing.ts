// Shared by URLBar.tsx (its own local copy, url-specific) and VariableInput's
// opt-in `chips` mode — any field that accepts `{{var}}` templates can render
// the same hover-preview-with-local-override chip Postman-style.
// Split from variableChips.tsx (react-refresh/only-export-components — that
// file exports only the VariableChipSpan component now).

type TextPart = { type: 'text'; content: string }
type VarPart = { type: 'var'; key: string }
export type VariableChipPart = TextPart | VarPart

export function parseVariableChips(value: string): VariableChipPart[] {
  const parts: VariableChipPart[] = []
  const regex = /\{\{([^}]+)}}/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(value)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: value.slice(lastIndex, match.index) })
    }
    parts.push({ type: 'var', key: match[1].trim() })
    lastIndex = regex.lastIndex
  }
  if (lastIndex < value.length) {
    parts.push({ type: 'text', content: value.slice(lastIndex) })
  }
  return parts
}
