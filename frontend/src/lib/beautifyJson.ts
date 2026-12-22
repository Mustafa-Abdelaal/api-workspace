// Re-indents a JSON-ish body with two spaces, changing whitespace only.
// Tokenises the raw text (strings, {{variables}}, brackets, whitespace, other runs)
// and re-emits it from its own tokens — never from JSON.parse/stringify — so big
// integers, decimals, key order, escapes and bare {{variables}} survive untouched.
// Returns null when the text can't be formatted (empty, malformed, or a token
// stream that doesn't rejoin to the original).
const TOKEN = /"(?:\\.|[^"\\])*"|\{\{[^{}"]*\}\}|[ \t\r\n]+|[{}[\]:,]|[^{}[\]:,"\s]+/g

type Token = { type: 'string' | 'variable' | 'whitespace' | 'bracket' | 'other'; value: string }

function tokenise(text: string): Token[] | null {
  const tokens: Token[] = []
  TOKEN.lastIndex = 0
  let match: RegExpExecArray | null
  let lastIndex = 0
  while ((match = TOKEN.exec(text))) {
    if (match.index > lastIndex) return null // a character no token consumed
    const value = match[0]
    let type: Token['type']
    if (value.startsWith('"')) type = 'string'
    else if (value.startsWith('{{')) type = 'variable'
    else if (/^[ \t\r\n]+$/.test(value)) type = 'whitespace'
    else if (value.length === 1 && /[{}[\]:,]/.test(value)) type = 'bracket'
    else type = 'other'
    tokens.push({ type, value })
    lastIndex = TOKEN.lastIndex
  }
  if (lastIndex !== text.length) return null
  return tokens
}

export function beautifyJson(text: string): string | null {
  if (!text.trim()) return null

  const tokens = tokenise(text)
  if (!tokens) return null

  // The token stream must rejoin to the exact input (e.g. an unterminated string).
  if (tokens.map((t) => t.value).join('') !== text) return null

  // Validity: replace each {{variable}} with ` 0 ` and parse. Throws -> not JSON.
  const parseText = tokens.map((t) => (t.type === 'variable' ? ' 0 ' : t.value)).join('')
  try {
    JSON.parse(parseText)
  } catch {
    return null
  }

  // Re-emit the meaningful tokens with two-space indentation.
  const meaningful = tokens.filter((t) => t.type !== 'whitespace')
  const out: string[] = []
  let indent = 0
  const newline = () => out.push('\n' + '  '.repeat(indent))
  for (let i = 0; i < meaningful.length; i++) {
    const t = meaningful[i]
    const next = meaningful[i + 1]
    if (t.type === 'bracket') {
      if (t.value === '{') {
        if (next?.value === '}') {
          out.push('{}')
          i++ // skip the matching }
        } else {
          out.push('{')
          indent++
          newline()
        }
      } else if (t.value === '[') {
        if (next?.value === ']') {
          out.push('[]')
          i++
        } else {
          out.push('[')
          indent++
          newline()
        }
      } else if (t.value === '}' || t.value === ']') {
        indent--
        newline()
        out.push(t.value)
      } else if (t.value === ':') {
        out.push(': ')
      } else {
        // ','
        out.push(',')
        newline()
      }
    } else {
      // string, variable, other
      out.push(t.value)
    }
  }
  return out.join('')
}
