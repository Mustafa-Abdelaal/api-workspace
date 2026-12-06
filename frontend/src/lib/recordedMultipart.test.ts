import { describe, expect, it } from 'vitest'
import { parseRecordedMultipart, recordedMultipartBody } from './multipartBody'
import type { ExecutionPart } from '@/types/execution'

describe('parseRecordedMultipart', () => {
  it('reads back what recordedMultipartBody wrote, a file part under a fresh id', () => {
    const parts: ExecutionPart[] = [
      { name: 'title', kind: 'text', value: 'Hello' },
      { name: 'avatar', kind: 'file', fileId: 'old', fileName: 'me.png', size: 12 },
    ]
    const read = parseRecordedMultipart(recordedMultipartBody(parts))
    expect(read).toHaveLength(2)
    expect(read?.[0]).toEqual(parts[0])
    expect(read?.[1]).toMatchObject({ name: 'avatar', kind: 'file', fileName: 'me.png', size: 12 })
    expect(read?.[1]).not.toMatchObject({ fileId: 'old' })
  })

  it('keeps a masked text value as it is recorded', () => {
    const read = parseRecordedMultipart(recordedMultipartBody([{ name: 'password', kind: 'text', value: 'x' }]))
    expect(read).toEqual([{ name: 'password', kind: 'text', value: '[redacted]' }])
  })

  it.each([
    ['null', null],
    ['empty text', ''],
    ['not JSON', 'a=b&c=d'],
    ['a JSON object', '{"key":"a","type":"text"}'],
    ['an empty list', '[]'],
    ['an item with no key', '[{"type":"text","value":"a"}]'],
    ['an unknown type', '[{"key":"a","type":"binary"}]'],
    ['a file with no size', '[{"key":"a","type":"file","file_name":"x.png"}]'],
    ['a list with a non-object', '[{"key":"a","type":"text","value":"1"}, 3]'],
  ])('stays Raw for %s', (_name, body) => {
    expect(parseRecordedMultipart(body)).toBeNull()
  })
})
