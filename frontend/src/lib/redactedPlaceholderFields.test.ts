import { describe, expect, it } from 'vitest'
import { redactedPlaceholderFields } from '@/lib/redactedPlaceholderFields'
import type { ExecutionRequest } from '@/types/execution'

function request(overrides: Partial<ExecutionRequest>): ExecutionRequest {
  return { method: 'POST', url: 'https://api.test/login', headers: {}, body: null, ...overrides }
}

describe('redactedPlaceholderFields', () => {
  it('finds nothing in a request without the placeholder', () => {
    expect(redactedPlaceholderFields(request({ body: '{"email":"a@b.co","password":"hunter2"}' }))).toEqual([])
    expect(redactedPlaceholderFields(null)).toEqual([])
  })

  it('names JSON body fields by path, nested and in lists', () => {
    const body = JSON.stringify({ email: 'a@b.co', password: '[redacted]', auth: { otp: '[redacted]' }, keys: ['ok', '[redacted]'] })
    expect(redactedPlaceholderFields(request({ body }))).toEqual([
      { name: 'password', location: 'body' },
      { name: 'auth.otp', location: 'body' },
      { name: 'keys[1]', location: 'body' },
    ])
  })

  it('reads a form-encoded body decoded, as Send encodes it', () => {
    expect(redactedPlaceholderFields(request({ body: 'username=me&password=%5Bredacted%5D' }))).toEqual([
      { name: 'password', location: 'body' },
    ])
  })

  it('names the whole body when it is text', () => {
    expect(redactedPlaceholderFields(request({ body: 'secret is [redacted] here' }))).toEqual([{ name: 'body', location: 'body' }])
  })

  it('names headers and query params', () => {
    const fields = redactedPlaceholderFields(
      request({ method: 'GET', url: 'https://api.test/me?page=1&api_key=%5Bredacted%5D#top', headers: { 'X-Session': '[redacted]', Accept: '*/*' } }),
    )
    expect(fields).toEqual([
      { name: 'api_key', location: 'params' },
      { name: 'X-Session', location: 'headers' },
    ])
  })
})
