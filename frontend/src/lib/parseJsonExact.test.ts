import { describe, expect, it, vi } from 'vitest'
import { parseJsonExact } from './parseJsonExact'

describe('parseJsonExact', () => {
  it('keeps whole numbers past 2^53 exact, wherever they sit', () => {
    expect(parseJsonExact('[9007199254740993,{"a":-12345678901234567890}]')).toEqual([
      9007199254740993n,
      { a: -12345678901234567890n },
    ])
  })

  it('leaves safe integers, decimals, exponents and digits inside text as JSON.parse reads them', () => {
    const text = '{"safe":9007199254740991,"d":1234567890123456.5,"e":1e20,"s":"a \\" 9007199254740993","9007199254740993":1}'
    expect(parseJsonExact(text)).toEqual(JSON.parse(text))
  })

  it('falls back to the plain reading when the exact pass cannot run', () => {
    const deep = '['.repeat(3000) + '9007199254740993' + ']'.repeat(3000)
    const replace = vi.spyOn(String.prototype, 'replace').mockImplementationOnce(() => {
      throw new RangeError('Invalid string length')
    })
    expect(parseJsonExact('{"a":9007199254740993}')).toEqual({ a: 9007199254740992 })
    replace.mockRestore()
    expect(() => parseJsonExact(deep)).not.toThrow()
  })

  it('throws on text that is not JSON', () => {
    expect(() => parseJsonExact('{"a":9007199254740993')).toThrow(SyntaxError)
  })
})
