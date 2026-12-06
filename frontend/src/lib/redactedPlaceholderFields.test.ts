import { describe, expect, it } from 'vitest'
import { redactedPlaceholderFields, redactedStepFields } from '@/lib/redactedPlaceholderFields'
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

  it('names Form-data text fields still holding the placeholder, not file parts', () => {
    const multipart = [
      { name: 'username', kind: 'text' as const, value: 'me' },
      { name: 'password', kind: 'text' as const, value: '[redacted]' },
      { name: 'avatar', kind: 'file' as const, fileId: 'f1', fileName: '[redacted].png', size: 3 },
    ]
    expect(redactedPlaceholderFields(request({ multipart }))).toEqual([{ name: 'password', location: 'body' }])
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

  it('names a path segment that still holds the placeholder by its position, typed or encoded (HIST-MASK-URL-SECRETS)', () => {
    expect(redactedPlaceholderFields(request({ method: 'GET', url: 'https://api.test/keys/[redacted]/usage' }))).toEqual([
      { name: 'path segment 2', location: 'params' },
    ])
    expect(redactedPlaceholderFields(request({ method: 'GET', url: 'https://api.test/v1/%5Bredacted%5D?page=2' }))).toEqual([
      { name: 'path segment 2', location: 'params' },
    ])
    expect(redactedPlaceholderFields(request({ method: 'GET', url: '/keys/[redacted]' }))).toEqual([{ name: 'path segment 2', location: 'params' }])
  })
})

describe('redactedStepFields', () => {
  const step = (overrides: Partial<Parameters<typeof redactedStepFields>[0][number]>) => ({
    id: 's1',
    label: 'Log in',
    url: 'https://api.test/login',
    headers: null,
    path_params: null,
    body: null,
    ...overrides,
  })

  it('finds nothing in steps without the placeholder', () => {
    expect(redactedStepFields([step({ body: { password: 'hunter2' } })])).toEqual([])
  })

  it('names each step field that still holds it, with the step', () => {
    const fields = redactedStepFields([
      step({ id: 's0' }),
      step({
        body: { email: 'a@b.co', password: '[redacted]' },
        headers: { Authorization: 'Bearer [redacted]' },
        path_params: { id: '[redacted]' },
      }),
    ])
    expect(fields).toEqual([
      { name: 'Authorization', location: 'headers', stepId: 's1', stepNumber: 2, stepLabel: 'Log in' },
      { name: 'password', location: 'body', stepId: 's1', stepNumber: 2, stepLabel: 'Log in' },
      { name: ':id', location: 'params', stepId: 's1', stepNumber: 2, stepLabel: 'Log in' },
    ])
  })

  it('numbers a step by its place among all steps, and skips the steps it is told not to check', () => {
    const steps = [
      step({ id: 's1', label: 'Log in', body: { password: '[redacted]' } }),
      step({ id: 's2', label: 'Create order', body: { password: '[redacted]' } }),
    ]
    expect(redactedStepFields(steps, new Set(['s2']))).toEqual([
      { name: 'password', location: 'body', stepId: 's2', stepNumber: 2, stepLabel: 'Create order' },
    ])
  })
})
