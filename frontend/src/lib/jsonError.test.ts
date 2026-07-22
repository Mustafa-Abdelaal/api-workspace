import { describe, expect, it } from 'vitest'
import { locateJsonError } from './jsonError'

describe('locateJsonError', () => {
  it('returns null for a non-SyntaxError value', () => {
    expect(locateJsonError('abc', new Error('boom'))).toBeNull()
  })

  it('returns null when the message has neither a position nor a line/column', () => {
    expect(locateJsonError('', new SyntaxError('Unexpected end of JSON input'))).toBeNull()
  })

  it('extracts line/column directly when the message already reports them (Firefox/Safari-style)', () => {
    const err = new SyntaxError('JSON.parse: unexpected character at line 3 column 5 of the JSON data')
    expect(locateJsonError('irrelevant', err)).toEqual({ line: 3, column: 5 })
  })

  it('derives line/column from a position offset on a single-line source (V8-style)', () => {
    const source = '{"a":1,}'
    const err = new SyntaxError('Expected double-quoted property name in JSON at position 7')
    expect(locateJsonError(source, err)).toEqual({ line: 1, column: 8 })
  })

  it('derives line/column from a position offset that spans multiple lines', () => {
    const source = '{\n  "a": 1\n}'
    const err = new SyntaxError('Unexpected token in JSON at position 9')
    expect(locateJsonError(source, err)).toEqual({ line: 2, column: 8 })
  })

  it('stops at the end of the source when position exceeds its length', () => {
    const source = '{}'
    const err = new SyntaxError('Unexpected end of JSON input at position 5')
    expect(locateJsonError(source, err)).toEqual({ line: 1, column: 3 })
  })

  it('matches the real SyntaxError thrown by JSON.parse for malformed JSON', () => {
    const source = '{"a":1,}'
    try {
      JSON.parse(source)
      expect.unreachable('expected JSON.parse to throw')
    } catch (err) {
      expect(locateJsonError(source, err)).toEqual({ line: 1, column: 8 })
    }
  })
})
