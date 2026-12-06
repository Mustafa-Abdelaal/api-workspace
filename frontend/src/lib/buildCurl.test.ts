import { describe, it, expect } from 'vitest'
import { buildCurl } from './buildCurl'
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

describe('buildCurl', () => {
  it('writes Form-data parts as -F files and --form-string text, without the multipart Content-Type', () => {
    const result = buildCurl(req({
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data', Accept: '*/*' },
      multipart: [
        { name: 'avatar', kind: 'file', fileId: 'f1', fileName: 'my face.png', size: 1 },
        { name: 'docs', kind: 'file', fileId: 'f2', fileName: 'a,b.pdf', size: 1 },
        { name: 'note', kind: 'text', value: '@home' },
      ],
    }))
    expect(result).toContain("-F 'avatar=@my face.png'")
    expect(result).toContain("-F 'docs=@\"a,b.pdf\"'")
    expect(result).toContain("--form-string 'note=@home'")
    expect(result).toContain("-H 'Accept: */*'")
    expect(result).not.toContain('multipart/form-data')
  })

  // ── Method ──────────────────────────────────────────────────────────────────

  it('omits -X for GET (GET is the curl default)', () => {
    const result = buildCurl(req())
    expect(result).not.toContain('-X GET')
    expect(result).toContain("'https://api.example.com/users'")
  })

  it('keeps -X GET when a GET carries a body, since curl would turn it into a POST', () => {
    const result = buildCurl(req({ body: '{"q":"a"}' }))
    expect(result).toContain('-X GET')
    expect(result).toContain(`--data-raw '{"q":"a"}'`)
  })

  it('includes -X for POST', () => {
    const result = buildCurl(req({ method: 'POST' }))
    expect(result).toContain('-X POST')
  })

  it('includes -X for PUT', () => {
    const result = buildCurl(req({ method: 'PUT' }))
    expect(result).toContain('-X PUT')
  })

  it('includes -X for PATCH', () => {
    const result = buildCurl(req({ method: 'PATCH' }))
    expect(result).toContain('-X PATCH')
  })

  it('includes -X for DELETE', () => {
    const result = buildCurl(req({ method: 'DELETE' }))
    expect(result).toContain('-X DELETE')
  })

  // ── URL ─────────────────────────────────────────────────────────────────────

  it('wraps the URL in single quotes', () => {
    const result = buildCurl(req({ url: 'https://api.example.com/users' }))
    expect(result).toContain("'https://api.example.com/users'")
  })

  it('escapes single quotes in the URL', () => {
    const result = buildCurl(req({ url: "https://api.example.com/it's-special" }))
    expect(result).toContain("'https://api.example.com/it'\\''s-special'")
  })

  // ── Headers ─────────────────────────────────────────────────────────────────

  it('emits -H for each header', () => {
    const result = buildCurl(req({
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    }))
    expect(result).toContain("-H 'Content-Type: application/json'")
    expect(result).toContain("-H 'Accept: application/json'")
  })

  it('emits Bearer auth header when present', () => {
    const result = buildCurl(req({
      headers: { 'Authorization': 'Bearer eyJtoken' },
    }))
    expect(result).toContain("-H 'Authorization: Bearer eyJtoken'")
  })

  it('emits Basic auth header when present', () => {
    const result = buildCurl(req({
      headers: { 'Authorization': 'Basic dXNlcjpwYXNz' },
    }))
    expect(result).toContain("-H 'Authorization: Basic dXNlcjpwYXNz'")
  })

  it('produces no -H flags when headers are empty', () => {
    const result = buildCurl(req({ headers: {} }))
    expect(result).not.toContain('-H')
  })

  // ── Body ────────────────────────────────────────────────────────────────────

  it('emits --data-raw for POST body', () => {
    const result = buildCurl(req({
      method: 'POST',
      body: '{"email":"test@example.com"}',
    }))
    expect(result).toContain("--data-raw '{\"email\":\"test@example.com\"}'")
  })

  it('omits body when null', () => {
    const result = buildCurl(req({ method: 'POST', body: null }))
    expect(result).not.toContain('--data-raw')
  })

  it('omits body when empty string', () => {
    const result = buildCurl(req({ method: 'POST', body: '' }))
    expect(result).not.toContain('--data-raw')
  })

  // ── Binary body ───────────────────────────────────────────────────────────────

  it('emits --data-binary with the file name and the request Content-Type, no --data-raw', () => {
    const result = buildCurl(req({
      method: 'POST',
      body: null,
      headers: { 'Content-Type': 'application/pdf' },
      binary: { fileId: 'f1', fileName: 'my data.bin', size: 3 },
    }))
    expect(result).toContain('-X POST')
    expect(result).toContain("--data-binary '@my data.bin'")
    expect(result).toContain("-H 'Content-Type: application/pdf'")
    expect(result).not.toContain('--data-raw')
  })

  it('escapes a single quote in a Binary file name', () => {
    const result = buildCurl(req({
      method: 'POST',
      binary: { fileId: 'f1', fileName: "it's.bin", size: 3 },
    }))
    expect(result).toContain("--data-binary '@it'\\''s.bin'")
  })

  it('writes --data-binary only when a file is chosen', () => {
    const chosen = buildCurl(req({
      method: 'POST',
      binary: { fileId: 'f1', fileName: 'a.bin', size: 1 },
    }))
    expect(chosen).toContain("--data-binary '@a.bin'")
    const empty = buildCurl(req({
      method: 'POST',
      binary: { fileId: 'f1', fileName: '', size: 0 },
    }))
    expect(empty).not.toContain('--data-binary')
  })

  // ── Multi-line formatting ───────────────────────────────────────────────────

  it('uses single-line format when there are no headers', () => {
    const result = buildCurl(req())
    expect(result).not.toContain('\\\n')
    expect(result).toBe("curl 'https://api.example.com/users'")
  })

  it('uses single-line format when there is exactly one header', () => {
    const result = buildCurl(req({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"key":"val"}',
    }))
    expect(result).not.toContain('\\\n')
  })

  it('uses multi-line format with backslash continuation when there are two or more headers', () => {
    const result = buildCurl(req({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: '{"key":"val"}',
    }))
    expect(result).toContain(' \\\n  ')
  })

  // ── Full round-trip ─────────────────────────────────────────────────────────

  it('produces a valid full cURL command', () => {
    const result = buildCurl({
      method: 'POST',
      url: 'https://api.example.com/api/auth/login',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer eyJtoken',
      },
      body: '{"email":"user@example.com","password":"password"}',
    })
    expect(result).toContain('curl')
    expect(result).toContain('-X POST')
    expect(result).toContain("'https://api.example.com/api/auth/login'")
    expect(result).toContain("-H 'Content-Type: application/json'")
    expect(result).toContain("-H 'Authorization: Bearer eyJtoken'")
    expect(result).toContain("--data-raw '{\"email\":\"user@example.com\",\"password\":\"password\"}'")
  })
})
