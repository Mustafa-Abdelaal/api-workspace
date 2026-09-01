import { describe, it, expect } from 'vitest'
import { parseBulkKeyValue, serializeBulkKeyValue } from './bulkKeyValue'

describe('parseBulkKeyValue', () => {
  it('parses key: value lines into enabled rows', () => {
    expect(parseBulkKeyValue('Content-Type: application/json\nAuthorization: Bearer {{token}}')).toEqual([
      { key: 'Content-Type', value: 'application/json', enabled: true },
      { key: 'Authorization', value: 'Bearer {{token}}', enabled: true },
    ])
  })

  it('treats a //-prefixed line as a disabled row', () => {
    expect(parseBulkKeyValue('// X-Debug: 1')).toEqual([{ key: 'X-Debug', value: '1', enabled: false }])
  })

  it('ignores blank lines', () => {
    expect(parseBulkKeyValue('a: 1\n\n\nb: 2')).toEqual([
      { key: 'a', value: '1', enabled: true },
      { key: 'b', value: '2', enabled: true },
    ])
  })

  it('treats a line with no colon as a key with an empty value', () => {
    expect(parseBulkKeyValue('justakey')).toEqual([{ key: 'justakey', value: '', enabled: true }])
  })

  it('preserves {{variable}} tokens untouched', () => {
    expect(parseBulkKeyValue('X-Api-Key: {{apiKey}}')).toEqual([
      { key: 'X-Api-Key', value: '{{apiKey}}', enabled: true },
    ])
  })
})

describe('serializeBulkKeyValue', () => {
  it('round-trips through parseBulkKeyValue', () => {
    const rows = [
      { key: 'Content-Type', value: 'application/json', enabled: true },
      { key: 'X-Debug', value: '1', enabled: false },
    ]
    expect(parseBulkKeyValue(serializeBulkKeyValue(rows))).toEqual(rows)
  })

  it('prefixes disabled rows with //', () => {
    expect(serializeBulkKeyValue([{ key: 'a', value: '1', enabled: false }])).toBe('// a: 1')
  })
})
