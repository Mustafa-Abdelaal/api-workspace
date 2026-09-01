import { describe, it, expect } from 'vitest'
import { serializeFormRowsToJson, serializeUrlencodedRowsToBody } from './serializeBody'
import type { FormBodyRow } from '@/types/request'

function row(patch: Partial<FormBodyRow>): FormBodyRow {
  return { id: 'r1', key: '', value: '', enabled: true, ...patch }
}

describe('serializeFormRowsToJson', () => {
  it('serializes enabled, keyed rows into a JSON object', () => {
    const rows = [row({ id: '1', key: 'name', value: 'Ada' }), row({ id: '2', key: 'role', value: 'admin' })]
    expect(JSON.parse(serializeFormRowsToJson(rows))).toEqual({ name: 'Ada', role: 'admin' })
  })

  it('excludes disabled rows', () => {
    const rows = [row({ id: '1', key: 'name', value: 'Ada' }), row({ id: '2', key: 'role', value: 'admin', enabled: false })]
    expect(JSON.parse(serializeFormRowsToJson(rows))).toEqual({ name: 'Ada' })
  })

  it('excludes rows with a blank key', () => {
    const rows = [row({ id: '1', key: '', value: 'orphan' })]
    expect(serializeFormRowsToJson(rows)).toBe('')
  })

  it('returns an empty string for no rows', () => {
    expect(serializeFormRowsToJson([])).toBe('')
  })
})

describe('serializeUrlencodedRowsToBody', () => {
  it('serializes enabled, keyed rows into key=value pairs', () => {
    const rows = [row({ id: '1', key: 'name', value: 'Ada' }), row({ id: '2', key: 'role', value: 'admin' })]
    expect(serializeUrlencodedRowsToBody(rows)).toBe('name=Ada&role=admin')
  })

  it('URL-encodes keys and values', () => {
    const rows = [row({ id: '1', key: 'full name', value: 'Ada & Grace' })]
    expect(serializeUrlencodedRowsToBody(rows)).toBe('full%20name=Ada%20%26%20Grace')
  })

  it('excludes disabled rows', () => {
    const rows = [row({ id: '1', key: 'a', value: '1' }), row({ id: '2', key: 'b', value: '2', enabled: false })]
    expect(serializeUrlencodedRowsToBody(rows)).toBe('a=1')
  })

  it('returns an empty string for no rows', () => {
    expect(serializeUrlencodedRowsToBody([])).toBe('')
  })
})
