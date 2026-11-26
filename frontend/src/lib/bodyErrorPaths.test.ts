import { describe, expect, it } from 'vitest'
import type { ExecutionResponse } from '@/types/execution'
import { bodyErrorMessages, bodyErrorMessagesFrom, messagesForPath, urlencodedErrorPath } from './bodyErrorPaths'

function response(status: number, body: string, saved?: boolean): ExecutionResponse {
  return { status, statusText: '', headers: {}, body, durationMs: 5, saved }
}

describe('bodyErrorMessages', () => {
  it('returns the messages of a 422 Laravel body', () => {
    expect(bodyErrorMessages(response(422, JSON.stringify({ errors: { name: ['x'], 'items.0.name': ['y'] } })))).toEqual({
      name: ['x'],
      'items.0.name': ['y'],
    })
  })

  it('returns nothing for other statuses, a saved example, a non-JSON body or a body without errors', () => {
    expect(bodyErrorMessages(response(200, JSON.stringify({ errors: { name: ['x'] } })))).toEqual({})
    expect(bodyErrorMessages(response(500, '{}'))).toEqual({})
    expect(bodyErrorMessages(response(422, JSON.stringify({ errors: { name: ['x'] } }), true))).toEqual({})
    expect(bodyErrorMessages(response(422, 'oops'))).toEqual({})
    expect(bodyErrorMessages(response(422, '[]'))).toEqual({})
    expect(bodyErrorMessages(response(422, JSON.stringify({ message: 'x' })))).toEqual({})
  })

  it('skips an entry that is not a list of strings', () => {
    expect(bodyErrorMessages(response(422, JSON.stringify({ errors: { a: 'x', b: [1], c: ['ok'] } })))).toEqual({
      c: ['ok'],
    })
  })

  it('returns nothing when there is no response', () => {
    expect(bodyErrorMessages(null)).toEqual({})
    expect(bodyErrorMessages(response(422, ''))).toEqual({})
  })
})

describe('bodyErrorMessagesFrom', () => {
  it('returns errors for a 422', () => {
    expect(bodyErrorMessagesFrom(422, '{"errors":{"name":["Required."]}}')).toEqual({ name: ['Required.'] })
  })

  it('returns {} for 200, undefined body or non-JSON', () => {
    expect(bodyErrorMessagesFrom(200, '{"errors":{"name":["Required."]}}')).toEqual({})
    expect(bodyErrorMessagesFrom(422, undefined)).toEqual({})
    expect(bodyErrorMessagesFrom(422, 'oops')).toEqual({})
  })
})

describe('urlencodedErrorPath', () => {
  it('maps bracket keys', () => {
    expect(urlencodedErrorPath('a[b][0]')).toBe('a.b.0')
    expect(urlencodedErrorPath('tags[]')).toBe('tags')
    expect(urlencodedErrorPath('name')).toBe('name')
  })
})

describe('messagesForPath', () => {
  const all = {
    address: ['Address is required'],
    'address.street': ['Street is required'],
    'address.city': ['City is required'],
    'items.0.name': ['Name is required'],
    'items.1.name': ['Name is required'],
  }

  it('adds descendants in key order', () => {
    expect(messagesForPath(all, 'address')).toEqual([
      'Address is required',
      'City is required',
      'Street is required',
    ])
  })

  it('returns only its own messages when there are none below', () => {
    expect(messagesForPath(all, 'name')).toEqual([])
    expect(messagesForPath(all, 'items.0.name')).toEqual(['Name is required'])
  })

  it('honours skip', () => {
    expect(messagesForPath(all, 'address', ['address.street'])).toEqual([
      'Address is required',
      'City is required',
    ])
  })
})
