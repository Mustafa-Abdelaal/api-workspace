import { describe, expect, it } from 'vitest'
import { contractSampleRow, contractSampleRows, teamFormRows } from './contractSampleRows'
import type { Field, FieldType } from '@/types/field'
import type { FormBodyRow } from '@/types/request'

function field(name: string, type: FieldType, extra: Partial<Field> = {}): Field {
  return {
    id: `f-${name}`, fieldable_id: 'dto-1', fieldable_type: 'dto', name, type,
    required: false, nullable: false, default_value: null, example: null, description: null,
    enum_values: null, enum_labels: null, sample_value: null, alternatives: null, resource_id: null, created_at: '', updated_at: '', ...extra,
  }
}

function shape(row: FormBodyRow) {
  return { key: row.key, value: row.value, literal: row.literal ?? false, sample: row.sample, enabled: row.enabled }
}

describe('contractSampleRow (ADR 038 §4)', () => {
  it('takes the example, then the default, then the type placeholder', () => {
    expect(shape(contractSampleRow(field('name', 'string', { example: 'Jane', default_value: 'Bob' }))))
      .toEqual({ key: 'name', value: 'Jane', literal: false, sample: true, enabled: false })
    expect(shape(contractSampleRow(field('name', 'string', { default_value: 'Bob' })))).toMatchObject({ value: 'Bob' })
    expect(shape(contractSampleRow(field('name', 'string')))).toMatchObject({ value: '', literal: false })
  })

  it('uses the sample the import generated after the example and default, before the placeholder', () => {
    expect(shape(contractSampleRow(field('email', 'string', { sample_value: 'user@example.com' })))).toMatchObject({ value: 'user@example.com', literal: false })
    expect(shape(contractSampleRow(field('amount', 'number', { sample_value: '10.5' })))).toMatchObject({ value: '10.5', literal: true })
    expect(shape(contractSampleRow(field('is_active', 'boolean', { sample_value: 'true' })))).toMatchObject({ value: 'true', literal: true })
    expect(shape(contractSampleRow(field('name', 'string', { example: 'Jane', sample_value: 'Sample name' })))).toMatchObject({ value: 'Jane' })
    expect(shape(contractSampleRow(field('age', 'integer', { default_value: '18', sample_value: '30' })))).toMatchObject({ value: '18' })
  })

  it('switches on only a required field, as query rows are seeded (ADR 038 §3)', () => {
    expect(contractSampleRow(field('name', 'string', { required: true })).enabled).toBe(true)
    // An optional field without an example would otherwise send `"parent_id": 0` on every Send.
    expect(contractSampleRow(field('parent_id', 'integer')).enabled).toBe(false)
  })

  it('sends a typed example as its type and a typed placeholder for each non-text type', () => {
    expect(shape(contractSampleRow(field('age', 'integer', { example: '42' })))).toMatchObject({ value: '42', literal: true })
    expect(shape(contractSampleRow(field('age', 'integer')))).toMatchObject({ value: '0', literal: true })
    expect(shape(contractSampleRow(field('price', 'number')))).toMatchObject({ value: '0', literal: true })
    expect(shape(contractSampleRow(field('active', 'boolean', { default_value: 'true' })))).toMatchObject({ value: 'true', literal: true })
    expect(shape(contractSampleRow(field('active', 'boolean')))).toMatchObject({ value: 'false', literal: true })
    expect(shape(contractSampleRow(field('tags', 'array')))).toMatchObject({ value: '[]', literal: true })
    expect(shape(contractSampleRow(field('address', 'object', { example: '{"city":"Cairo"}' })))).toMatchObject({ value: '{"city":"Cairo"}', literal: true })
    expect(shape(contractSampleRow(field('role', 'enum', { enum_values: ['admin', 'user'] })))).toMatchObject({ value: 'admin', literal: false })
  })

  it('keeps an example a non-text type can not parse as text, and a numeric-looking string as text', () => {
    expect(shape(contractSampleRow(field('age', 'integer', { example: 'about 40' })))).toMatchObject({ value: 'about 40', literal: false })
    expect(shape(contractSampleRow(field('zip', 'string', { example: '12345' })))).toMatchObject({ value: '12345', literal: false })
  })
})

describe('contractSampleRows', () => {
  it('adds a sample only for the fields the rows lack, in contract order', () => {
    const rows: FormBodyRow[] = [{ id: 'r1', key: 'age', value: '7', enabled: false, literal: true }]
    const samples = contractSampleRows([field('name', 'string'), field('age', 'integer'), field('email', 'string')], rows)
    expect(samples.map((row) => row.key)).toEqual(['name', 'email'])
    expect(samples.every((row) => row.sample)).toBe(true)
  })

  it('adds nothing once every field has a row', () => {
    expect(contractSampleRows([field('name', 'string')], [{ id: 'r1', key: 'name', value: '', enabled: true }])).toEqual([])
  })
})

describe('teamFormRows', () => {
  it('leaves untouched samples out', () => {
    const team: FormBodyRow = { id: 'r1', key: 'name', value: 'Jane', enabled: true }
    const sample: FormBodyRow = { id: 'r2', key: 'age', value: '0', enabled: true, literal: true, sample: true }
    expect(teamFormRows([team, sample])).toEqual([team])
    const rows = [team]
    expect(teamFormRows(rows)).toBe(rows)
  })
})
