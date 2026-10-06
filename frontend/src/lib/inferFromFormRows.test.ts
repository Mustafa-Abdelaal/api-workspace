import { describe, it, expect } from 'vitest'
import { inferFromFormRows } from './inferFromFormRows'
import type { FormBodyRow } from '@/types/request'

function row(overrides: Partial<FormBodyRow> = {}): FormBodyRow {
  return { id: crypto.randomUUID(), key: 'key', value: 'value', enabled: true, ...overrides }
}

describe('inferFromFormRows', () => {
  it('returns empty array for empty input', () => {
    expect(inferFromFormRows([])).toEqual([])
  })

  it('excludes disabled rows', () => {
    const rows = [row({ key: 'active', value: 'yes', enabled: true }), row({ key: 'skip', value: 'no', enabled: false })]
    const result = inferFromFormRows(rows)
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe('active')
  })

  it('excludes rows with empty keys', () => {
    const rows = [row({ key: '', value: 'something', enabled: true })]
    expect(inferFromFormRows(rows)).toHaveLength(0)
  })

  it('excludes rows with whitespace-only keys', () => {
    const rows = [row({ key: '   ', value: 'something', enabled: true })]
    expect(inferFromFormRows(rows)).toHaveLength(0)
  })

  it('infers string type for plain string values', () => {
    const [f] = inferFromFormRows([row({ key: 'name', value: 'Alice' })])
    expect(f.type).toBe('string')
    expect(f.nullable).toBe(false)
  })

  it('infers string type for empty string values', () => {
    const [f] = inferFromFormRows([row({ key: 'label', value: '' })])
    expect(f.type).toBe('string')
  })

  it('does NOT coerce empty string to number (0)', () => {
    // Number('') === 0, so the guard `v !== ''` must be in place
    const [f] = inferFromFormRows([row({ key: 'count', value: '' })])
    expect(f.type).toBe('string')
  })

  it('infers boolean true for value "true"', () => {
    const [f] = inferFromFormRows([row({ key: 'active', value: 'true' })])
    expect(f.type).toBe('boolean')
    expect(f.nullable).toBe(false)
  })

  it('infers boolean false for value "false"', () => {
    const [f] = inferFromFormRows([row({ key: 'deleted', value: 'false' })])
    expect(f.type).toBe('boolean')
  })

  it('infers integer type for whole-number string values', () => {
    const [f] = inferFromFormRows([row({ key: 'count', value: '42' })])
    expect(f.type).toBe('integer')
    expect(f.nullable).toBe(false)
  })

  it('infers number type for decimal string values', () => {
    const [f] = inferFromFormRows([row({ key: 'price', value: '9.99' })])
    expect(f.type).toBe('number')
  })

  it('infers integer for negative whole number', () => {
    const [f] = inferFromFormRows([row({ key: 'offset', value: '-5' })])
    expect(f.type).toBe('integer')
  })

  it('infers number for negative decimal', () => {
    const [f] = inferFromFormRows([row({ key: 'delta', value: '-0.5' })])
    expect(f.type).toBe('number')
  })

  it('maps multiple valid rows to correctly ordered fields', () => {
    const rows = [
      row({ key: 'email', value: 'user@example.com' }),
      row({ key: 'age', value: '30' }),
      row({ key: 'verified', value: 'true' }),
    ]
    const result = inferFromFormRows(rows)
    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({ name: 'email', type: 'string' })
    expect(result[1]).toMatchObject({ name: 'age', type: 'integer' })
    expect(result[2]).toMatchObject({ name: 'verified', type: 'boolean' })
  })

  it('infers required: true from !nullable — form row values are never null', () => {
    const [f] = inferFromFormRows([row({ key: 'x', value: 'y' })])
    expect(f.nullable).toBe(false)
    expect(f.required).toBe(true)
  })

  it('reads a typed row as the type it is sent as', () => {
    const rows = [row({ key: 'price', value: '1.5', literal: true }), row({ key: 'on', value: 'false', literal: true })]
    const types = Object.fromEntries(inferFromFormRows(rows).map((f) => [f.name, f.type]))
    expect(types).toEqual({ price: 'number', on: 'boolean' })
  })
})
