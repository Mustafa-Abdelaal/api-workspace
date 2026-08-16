import { describe, expect, it } from 'vitest'
import {
  dedupeProjectDefaultHeaders,
  getVisibleProjectDefaultHeaders,
  normalizeHeaderKey,
} from './headerDedupe'
import type { ProjectDefaultHeader } from '@/types/project'

function makeHeader(overrides: Partial<ProjectDefaultHeader> = {}): ProjectDefaultHeader {
  return {
    id: 'dh-1',
    project_id: 'proj-1',
    key: 'Content-Type',
    value: 'application/json',
    order: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

describe('normalizeHeaderKey', () => {
  it('trims and lowercases the key', () => {
    expect(normalizeHeaderKey('  Content-Type  ')).toBe('content-type')
  })
})

describe('dedupeProjectDefaultHeaders', () => {
  it('keeps a single header unchanged', () => {
    const headers = [makeHeader()]
    expect(dedupeProjectDefaultHeaders(headers)).toEqual(headers)
  })

  it('drops a later duplicate that only differs by key case', () => {
    const first = makeHeader({ id: 'dh-1', key: 'Content-Type' })
    const second = makeHeader({ id: 'dh-2', key: 'content-type', value: 'text/plain' })

    expect(dedupeProjectDefaultHeaders([first, second])).toEqual([first])
  })

  it('drops a later duplicate that only differs by surrounding whitespace', () => {
    const first = makeHeader({ id: 'dh-1', key: 'Accept' })
    const second = makeHeader({ id: 'dh-2', key: ' Accept ' })

    expect(dedupeProjectDefaultHeaders([first, second])).toEqual([first])
  })

  it('keeps headers with genuinely distinct keys', () => {
    const headers = [makeHeader({ key: 'Content-Type' }), makeHeader({ id: 'dh-2', key: 'Accept' })]
    expect(dedupeProjectDefaultHeaders(headers)).toEqual(headers)
  })
})

describe('getVisibleProjectDefaultHeaders', () => {
  it('dedupes duplicate project defaults before suppressing by own headers', () => {
    const first = makeHeader({ id: 'dh-1', key: 'Content-Type' })
    const second = makeHeader({ id: 'dh-2', key: 'content-type' })

    expect(getVisibleProjectDefaultHeaders([first, second], [])).toEqual([first])
  })

  it('suppresses a default header whose key an own header already overrides', () => {
    const headers = [makeHeader({ key: 'Content-Type' })]
    expect(getVisibleProjectDefaultHeaders(headers, [{ key: 'content-type' }])).toEqual([])
  })

  it('is unaffected by own headers with no matching key', () => {
    const headers = [makeHeader({ key: 'Content-Type' })]
    expect(getVisibleProjectDefaultHeaders(headers, [{ key: 'Authorization' }])).toEqual(headers)
  })
})
