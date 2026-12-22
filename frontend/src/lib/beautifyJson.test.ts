import { describe, expect, it } from 'vitest'
import { beautifyJson } from './beautifyJson'

describe('beautifyJson', () => {
  // ── Happy path ──────────────────────────────────────────────────────────

  it('re-indents nested JSON with two spaces', () => {
    expect(beautifyJson('{"a":{"b":[1,2]},"c":null}')).toBe(
      '{\n  "a": {\n    "b": [\n      1,\n      2\n    ]\n  },\n  "c": null\n}',
    )
  })

  it('keeps empty {} and [] on one line', () => {
    expect(beautifyJson('{"a":{},"b":[ ]}')).toBe('{\n  "a": {},\n  "b": []\n}')
  })

  it('copies string contents byte for byte, including braces, colons, spaces and escapes', () => {
    expect(beautifyJson('{"a":"{,}: \\"x\\""}')).toBe('{\n  "a": "{,}: \\"x\\""\n}')
  })

  it('keeps {{variables}} as typed, including inside arrays', () => {
    expect(beautifyJson('{"a":{{id}},"b":"x {{y}}"}')).toBe(
      '{\n  "a": {{id}},\n  "b": "x {{y}}"\n}',
    )
    expect(beautifyJson('[{{a}}]')).toBe('[\n  {{a}}\n]')
  })

  it('leaves exact numbers, decimals, exponents and escapes unchanged', () => {
    expect(beautifyJson('{"a":12345678901234567890,"b":1.10,"c":1e5,"d":"\\u0041"}')).toBe(
      '{\n  "a": 12345678901234567890,\n  "b": 1.10,\n  "c": 1e5,\n  "d": "\\u0041"\n}',
    )
  })

  it('is stable: formatting its own output returns the same string', () => {
    const input = '{"a":{"b":[1,2]},"c":null}'
    const formatted = beautifyJson(input)
    expect(formatted).not.toBeNull()
    expect(beautifyJson(formatted!)).toBe(formatted)
  })

  // ── Refused ─────────────────────────────────────────────────────────────

  it.each([
    '{"a":',
    '{"a":1]',
    '"abc',
    '{a:1}',
    '[1,]',
    '12{{x}}',
    '',
  ])('returns null for %j', (text) => {
    expect(beautifyJson(text)).toBeNull()
  })
})
