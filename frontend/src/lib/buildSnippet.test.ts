import { describe, expect, it } from 'vitest'
import { buildCurl } from './buildCurl'
import { buildSnippet } from './buildSnippet'
import type { ExecutionRequest } from '@/types/execution'

function req(overrides: Partial<ExecutionRequest> = {}): ExecutionRequest {
  return {
    method: 'GET',
    url: 'https://api.example.com/users',
    headers: {},
    body: null,
    ...overrides,
  }
}

describe('buildSnippet', () => {
  // ── fetch ───────────────────────────────────────────────────────────────────

  it('fetch GET without headers or body', () => {
    expect(buildSnippet(req(), 'fetch')).toBe('fetch("https://api.example.com/users")')
  })

  it('fetch POST with headers and body', () => {
    const result = buildSnippet(
      req({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"a":1}',
      }),
      'fetch',
    )
    expect(result).toBe(
      'fetch("https://api.example.com/users", {\n' +
        '  method: "POST",\n' +
        '  headers: {\n' +
        '    "Content-Type": "application/json",\n' +
        '  },\n' +
        '  body: "{\\"a\\":1}",\n' +
        '})',
    )
    expect(result).toContain('method: "POST"')
    expect(result).toContain('    "Content-Type": "application/json",')
    expect(result).toContain('body: "{\\"a\\":1}"')
  })

  it('fetch omits method for GET but keeps headers', () => {
    const result = buildSnippet(
      req({ headers: { 'Accept': 'application/json' } }),
      'fetch',
    )
    expect(result).toContain('headers: {')
    expect(result).not.toContain('method:')
  })

  it('fetch escapes quotes and newlines in values', () => {
    const result = buildSnippet(
      req({
        method: 'POST',
        headers: { 'X-Message': 'say "hi"' },
        body: 'line one\nline two',
      }),
      'fetch',
    )
    expect(result).toContain('    "X-Message": "say \\"hi\\"",')
    expect(result).toContain('body: "line one\\nline two",')
  })

  // ── Python ──────────────────────────────────────────────────────────────────

  it('python GET without headers or body', () => {
    expect(buildSnippet(req(), 'python')).toBe(
      'import requests\n\n' +
        'url = "https://api.example.com/users"\n\n' +
        'response = requests.request("GET", url)\n' +
        'print(response.text)',
    )
  })

  it('python POST with headers and body', () => {
    const result = buildSnippet(
      req({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"a":1}',
      }),
      'python',
    )
    expect(result).toContain('headers = {\n    "Content-Type": "application/json",\n}')
    expect(result).toContain('payload = "{\\"a\\":1}"')
    expect(result).toContain('requests.request("POST", url, headers=headers, data=payload)')
  })

  it('python encodes a non-ASCII body as utf-8', () => {
    const unicode = buildSnippet(req({ method: 'POST', body: 'é' }), 'python')
    expect(unicode).toContain('data=payload.encode("utf-8")')
    const ascii = buildSnippet(req({ method: 'POST', body: '{"a":1}' }), 'python')
    expect(ascii).toContain('data=payload')
    expect(ascii).not.toContain('encode("utf-8")')
  })

  it('python upper-cases the method', () => {
    const result = buildSnippet(req({ method: 'post' }), 'python')
    expect(result).toContain('requests.request("POST", url)')
  })

  // ── cURL ────────────────────────────────────────────────────────────────────

  it('curl format returns buildCurl output', () => {
    const request = req({ method: 'POST', body: '{"a":1}' })
    expect(buildSnippet(request, 'curl')).toBe(buildCurl(request))
  })
})
