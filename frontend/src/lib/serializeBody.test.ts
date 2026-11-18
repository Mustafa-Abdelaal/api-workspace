import { describe, it, expect } from 'vitest'
import {
  defaultBodyMode,
  editFormRowChildren,
  formRowChildren,
  formRowKind,
  formRowText,
  newFormRowChild,
  openingBody,
  openingBodyMode,
  parseJsonBodyToFormRows,
  retypeFormRow,
  serializeFormRowsToJson,
  serializeUrlencodedRowsToBody,
} from './serializeBody'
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

describe('typed Form rows', () => {
  it('sends a typed row as its number, true/false, null, list or object and a text row as a string', () => {
    const rows = [
      row({ id: '1', key: 'age', value: '30', literal: true }),
      row({ id: '2', key: 'on', value: 'true', literal: true }),
      row({ id: '3', key: 'gone', value: 'null', literal: true }),
      row({ id: '4', key: 'tags', value: '["a","b"]', literal: true }),
      row({ id: '5', key: 'address', value: '{"city":"Cairo"}', literal: true }),
      row({ id: '6', key: 'zip', value: '30' }),
    ]
    expect(JSON.parse(serializeFormRowsToJson(rows))).toEqual({
      age: 30, on: true, gone: null, tags: ['a', 'b'], address: { city: 'Cairo' }, zip: '30',
    })
  })

  it('sends a typed row whose text is not a valid value (a half-typed number, a bare variable) as text', () => {
    const rows = [row({ id: '1', key: 'age', value: '3x', literal: true }), row({ id: '2', key: 'id', value: '{{id}}', literal: true })]
    expect(JSON.parse(serializeFormRowsToJson(rows))).toEqual({ age: '3x', id: '{{id}}' })
  })

  it('reads a JSON object into rows without losing a value type', () => {
    const body = '{"name":"Ada","age":30,"on":false,"gone":null,"tags":["a"],"address":{"city":"Cairo"}}'
    const rows = parseJsonBodyToFormRows(body) ?? []
    expect(rows.map((r) => [r.key, formRowKind(r)])).toEqual([
      ['name', 'text'], ['age', 'number'], ['on', 'boolean'], ['gone', 'null'], ['tags', 'list'], ['address', 'object'],
    ])
    expect(JSON.parse(serializeFormRowsToJson(rows))).toEqual(JSON.parse(body))
  })

  it('retypes a row, keeping a value that already fits and falling back to a neutral one', () => {
    const text = row({ key: 'qty', value: '12' })
    expect(retypeFormRow(text, 'number')).toMatchObject({ value: '12', literal: true })
    expect(retypeFormRow(row({ value: 'abc' }), 'number')).toMatchObject({ value: '0', literal: true })
    expect(retypeFormRow(row({ value: 'abc' }), 'boolean')).toMatchObject({ value: 'true', literal: true })
    expect(retypeFormRow(row({ value: 'abc' }), 'null')).toMatchObject({ value: 'null', literal: true })
    expect(retypeFormRow(row({ value: 'abc' }), 'list')).toMatchObject({ value: '[]', literal: true })
    expect(retypeFormRow(row({ value: '[1]' }), 'object')).toMatchObject({ value: '{}', literal: true })
    expect(retypeFormRow(row({ value: '12', literal: true }), 'text')).toMatchObject({ value: '12', literal: false })
  })

  it('keeps a {{variable}} as written when retyping, and reads a typed null as empty text for Urlencoded', () => {
    expect(retypeFormRow(row({ value: '{{count}}' }), 'number')).toMatchObject({ value: '{{count}}', literal: false })
    expect(formRowText(row({ value: 'null', literal: true }))).toBe('')
    expect(formRowText(row({ value: 'null' }))).toBe('null')
    expect(formRowText(row({ value: '[1]', literal: true }))).toBe('[1]')
  })

  it('reads a typed row holding a quoted string as text, and sends it as written', () => {
    expect(formRowKind(row({ value: '"abc"', literal: true }))).toBe('text')
    expect(JSON.parse(serializeFormRowsToJson([row({ key: 'k', value: '"abc"', literal: true })]))).toEqual({ k: '"abc"' })
  })
})

describe('Object and List rows edited in place', () => {
  const order = row({ id: 'order', key: 'order', value: '{"address":{"city":"Cairo","zip":"11511"},"items":[{"sku":"A","qty":2}]}', literal: true })

  it('reads the fields of an Object and the items of a List as rows named by their place', () => {
    const fields = formRowChildren(order)
    expect(fields.map((f) => [f.id, f.key, formRowKind(f)])).toEqual([['order/0', 'address', 'object'], ['order/1', 'items', 'list']])
    const items = formRowChildren(fields[1])
    expect(items.map((i) => [i.id, i.key, formRowKind(i)])).toEqual([['order/1/0', '', 'object']])
  })

  it('rewrites the value of every row on the way up when a nested field changes', () => {
    const edited = editFormRowChildren(order, ['order/1', 'order/1/0'], (fields) =>
      fields.map((f) => (f.key === 'qty' ? { ...f, value: '5' } : f)))
    expect(JSON.parse(edited.value)).toEqual({ address: { city: 'Cairo', zip: '11511' }, items: [{ sku: 'A', qty: 5 }] })
    expect(JSON.parse(serializeFormRowsToJson([edited]))).toEqual({ order: JSON.parse(edited.value) })
    // The edited rows keep their ids, so a second edit finds the same rows.
    expect(formRowChildren(edited).map((f) => f.id)).toEqual(['order/0', 'order/1'])
  })

  it('leaves out a disabled field or item and a field without a key, but keeps them as rows', () => {
    const list = row({ id: 'tags', key: 'tags', value: '["a","b"]', literal: true })
    const withoutB = editFormRowChildren(list, [], (items) => items.map((i) => (i.value === 'b' ? { ...i, enabled: false } : i)))
    expect(withoutB.value).toBe('["a"]')
    expect(formRowChildren(withoutB)).toHaveLength(2)
    const added = editFormRowChildren(order, [], (fields) => [...fields, newFormRowChild()])
    expect(Object.keys(JSON.parse(added.value))).toEqual(['address', 'items'])
    expect(formRowChildren(added)).toHaveLength(3)
  })

  it('keeps a half-typed number in a nested field as typed, sent as text until it is a number', () => {
    const address = row({ id: 'a', key: 'address', value: '{"zip":1}', literal: true })
    const typing = editFormRowChildren(address, [], (fields) => fields.map((f) => ({ ...f, value: '1.' })))
    expect(JSON.parse(typing.value)).toEqual({ zip: '1.' })
    const typed = editFormRowChildren(typing, [], (fields) => fields.map((f) => ({ ...f, value: '1.5' })))
    expect(JSON.parse(typed.value)).toEqual({ zip: 1.5 })
  })

  it('drops the fields being edited when a row changes type, so they are read again from its value', () => {
    const edited = editFormRowChildren(order, [], (fields) => fields.slice(0, 1))
    expect(edited.children).toHaveLength(1)
    const retyped = retypeFormRow(edited, 'list')
    expect(retyped).toMatchObject({ value: '[]', children: undefined })
  })
})

describe('defaultBodyMode', () => {
  it('opens a JSON object, and no body at all, in Form', () => {
    expect(defaultBodyMode('{"a":1,"b":{"c":[1]}}')).toBe('form')
    expect(defaultBodyMode('')).toBe('form')
    expect(defaultBodyMode(null)).toBe('form')
  })

  it('opens what the rows cannot hold (a list, text, JSON with a bare variable) in Raw', () => {
    expect(defaultBodyMode('[1,2]')).toBe('raw')
    expect(defaultBodyMode('<a/>')).toBe('raw')
    expect(defaultBodyMode('{"id": {{id}}}')).toBe('raw')
  })

  it('opens a body with an empty key at any depth in Raw, since a row without a key is not sent', () => {
    expect(defaultBodyMode('{"":"x","a":"1"}')).toBe('raw')
    expect(defaultBodyMode('{"meta":{"":"x","a":"1"}}')).toBe('raw')
    expect(defaultBodyMode('{"items":[{"":"x"}]}')).toBe('raw')
    expect(defaultBodyMode('{"meta":{"a":"1"},"items":[{"b":2}]}')).toBe('form')
  })

  it('opens an empty object in Raw, since no rows send no body at all', () => {
    expect(defaultBodyMode('{}')).toBe('raw')
    expect(defaultBodyMode(' { } ')).toBe('raw')
  })

  it('opens JSON the rows would round or reorder in Raw, and keeps long digits inside text in Form', () => {
    expect(defaultBodyMode('{"id": 9007199254740993}')).toBe('raw')
    expect(defaultBodyMode('{"price": 0.12345678901234567}')).toBe('raw')
    expect(defaultBodyMode('{"": 1}')).toBe('raw')
    expect(defaultBodyMode('{"2": "b", "1": "a"}')).toBe('raw')
    expect(defaultBodyMode('{"card": "4242424242424242", "qty": 12345, "note": "a \\" 99999999999999999"}')).toBe('form')
  })
})

describe('openingBodyMode', () => {
  it('opens a JSON object saved as Raw (an older import or sync) in Form, written as its rows send it', () => {
    const saved = '{"email":"a@b.co","age":31,"active":true}'
    expect(openingBodyMode('raw', saved)).toBe('form')
    expect(openingBody('raw', saved)).toBe('{\n  "email": "a@b.co",\n  "age": 31,\n  "active": true\n}')
    expect(openingBodyMode('raw', '')).toBe('form')
  })

  it('keeps Raw only for what the rows cannot hold, and leaves other modes alone', () => {
    expect(openingBodyMode('raw', '[1,2]')).toBe('raw')
    expect(openingBody('raw', '[1,2]')).toBe('[1,2]')
    expect(openingBodyMode('raw', '{}')).toBe('raw')
    expect(openingBody('raw', '{}')).toBe('{}')
    expect(openingBody('raw', '')).toBe('')
    expect(openingBody('form', '{"a":1}')).toBe('{"a":1}')
    expect(openingBody('form', '[1,2]')).toBe('[1,2]')
    expect(openingBody('form', '{"id": 9007199254740993}')).toBe('{"id": 9007199254740993}')
    expect(openingBodyMode('urlencoded', '[1,2]')).toBe('urlencoded')
    expect(openingBodyMode(null, '[1,2]')).toBeNull()
    expect(openingBodyMode('form', '{"a":1}')).toBe('form')
    expect(openingBodyMode(null, '{"a":1}')).toBeNull()
  })

  it('opens a stored Form body in Raw when the rows cannot hold it, and in Form otherwise', () => {
    expect(openingBodyMode('form', '{"id": 9007199254740993}')).toBe('raw')
    expect(openingBodyMode('form', '[1,2]')).toBe('raw')
    expect(openingBodyMode('form', 'not json')).toBe('raw')
    expect(openingBodyMode('form', '{}')).toBe('raw')
    expect(openingBodyMode('form', '{"": 1}')).toBe('raw')
    expect(openingBodyMode('form', '{"2": "b", "1": "a"}')).toBe('raw')
    expect(openingBodyMode('form', '{"id": {{userId}}}')).toBe('raw')
    expect(openingBodyMode('form', '{"email":"a@b.co","age":31}')).toBe('form')
    expect(openingBodyMode('form', '')).toBe('form')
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
