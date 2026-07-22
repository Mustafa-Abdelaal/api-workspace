export interface JsonErrorLocation {
  line: number
  column: number
}

/**
 * Derive a 1-based line/column from a JSON.parse SyntaxError.
 * Engines disagree on message format: Firefox/Safari already report
 * "line N column M"; V8 (Chrome/Node) reports a character "position N"
 * that has to be walked against the source to find line/column.
 * Returns null when neither pattern is present in the message.
 */
export function locateJsonError(source: string, err: unknown): JsonErrorLocation | null {
  if (!(err instanceof SyntaxError)) return null

  const lineColMatch = err.message.match(/line (\d+) column (\d+)/i)
  if (lineColMatch) {
    return { line: Number(lineColMatch[1]), column: Number(lineColMatch[2]) }
  }

  const positionMatch = err.message.match(/position (\d+)/i)
  if (!positionMatch) return null

  const position = Number(positionMatch[1])
  let line = 1
  let column = 1
  for (let i = 0; i < position && i < source.length; i++) {
    if (source[i] === '\n') {
      line++
      column = 1
    } else {
      column++
    }
  }
  return { line, column }
}
