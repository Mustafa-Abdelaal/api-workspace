import { describe, it, expect } from 'vitest'
import { parseCurl } from './parseCurl'
import { buildCurl } from './buildCurl'

describe('parseCurl', () => {
  // ── Method extraction ───────────────────────────────────────────────────────

  it('extracts GET by default when no method flag', () => {
    const r = parseCurl("curl 'https://api.example.com/users'")
    expect(r.method).toBe('GET')
    expect(r.url).toBe('https://api.example.com/users')
  })

  it('extracts method from -X flag', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com/users'")
    expect(r.method).toBe('POST')
  })

  it('extracts method from --request flag', () => {
    const r = parseCurl("curl --request DELETE 'https://api.example.com/users/1'")
    expect(r.method).toBe('DELETE')
  })

  it('infers POST when body is present but no explicit method', () => {
    const r = parseCurl("curl 'https://api.example.com/users' -d '{\"name\":\"Alice\"}'")
    expect(r.method).toBe('POST')
  })

  it('normalises method to uppercase', () => {
    const r = parseCurl("curl -X patch 'https://api.example.com/users/1'")
    expect(r.method).toBe('PATCH')
  })

  // ── URL extraction ──────────────────────────────────────────────────────────

  it('extracts URL with single quotes', () => {
    const r = parseCurl("curl 'https://api.example.com/path'")
    expect(r.url).toBe('https://api.example.com/path')
  })

  it('extracts URL with double quotes', () => {
    const r = parseCurl('curl "https://api.example.com/path"')
    expect(r.url).toBe('https://api.example.com/path')
  })

  it('extracts URL from --url flag', () => {
    const r = parseCurl("curl --url 'https://api.example.com/v1/users'")
    expect(r.url).toBe('https://api.example.com/v1/users')
  })

  it('strips query string from URL and puts it in params', () => {
    const r = parseCurl("curl 'https://api.example.com/search?q=hello&page=1'")
    expect(r.url).toBe('https://api.example.com/search')
    expect(r.params).toEqual([
      { key: 'q', value: 'hello', enabled: true },
      { key: 'page', value: '1', enabled: true },
    ])
  })

  // ── Header extraction ───────────────────────────────────────────────────────

  it('extracts a single header via -H', () => {
    const r = parseCurl("curl 'https://api.example.com' -H 'Content-Type: application/json'")
    expect(r.headers['Content-Type']).toBe('application/json')
  })

  it('extracts a single header via --header', () => {
    const r = parseCurl("curl 'https://api.example.com' --header 'Accept: application/json'")
    expect(r.headers['Accept']).toBe('application/json')
  })

  it('extracts multiple headers', () => {
    const r = parseCurl(
      "curl 'https://api.example.com' -H 'Content-Type: application/json' -H 'X-Api-Key: mykey123'",
    )
    expect(r.headers['Content-Type']).toBe('application/json')
    expect(r.headers['X-Api-Key']).toBe('mykey123')
  })

  it('extracts Bearer auth from Authorization header', () => {
    const r = parseCurl("curl 'https://api.example.com' -H 'Authorization: Bearer mytoken'")
    expect(r.headers['Authorization']).toBe('Bearer mytoken')
  })

  it('extracts Basic auth from Authorization header', () => {
    const r = parseCurl("curl 'https://api.example.com' -H 'Authorization: Basic dXNlcjpwYXNz'")
    expect(r.headers['Authorization']).toBe('Basic dXNlcjpwYXNz')
  })

  it('handles header values containing colons', () => {
    const r = parseCurl("curl 'https://api.example.com' -H 'X-Timestamp: 2024:01:01'")
    expect(r.headers['X-Timestamp']).toBe('2024:01:01')
  })

  // ── Body extraction ─────────────────────────────────────────────────────────

  it('extracts body from -d flag', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com/users' -d '{\"name\":\"Alice\"}'")
    expect(r.body).toBe('{"name":"Alice"}')
  })

  it('extracts body from --data flag', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com/users' --data '{\"name\":\"Bob\"}'")
    expect(r.body).toBe('{"name":"Bob"}')
  })

  it('extracts body from --data-raw flag', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' --data-raw 'raw body'")
    expect(r.body).toBe('raw body')
  })

  it('extracts body from --data-binary flag', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' --data-binary '{\"key\":\"val\"}'")
    expect(r.body).toBe('{"key":"val"}')
  })

  it('returns null body for GET', () => {
    const r = parseCurl("curl 'https://api.example.com'")
    expect(r.body).toBeNull()
  })

  // ── Cookie handling ─────────────────────────────────────────────────────────

  it('treats -b / --cookie as Cookie header', () => {
    const r = parseCurl("curl 'https://api.example.com' -b 'session=abc123'")
    expect(r.headers['Cookie']).toBe('session=abc123')
  })

  it('treats --cookie as Cookie header', () => {
    const r = parseCurl("curl 'https://api.example.com' --cookie 'token=xyz'")
    expect(r.headers['Cookie']).toBe('token=xyz')
  })

  // ── Ignored flags ───────────────────────────────────────────────────────────

  it('silently ignores --compressed', () => {
    const r = parseCurl("curl 'https://api.example.com' --compressed")
    expect(r.url).toBe('https://api.example.com')
    expect(r.headers).toEqual({})
  })

  it('silently ignores -s / --silent', () => {
    const r = parseCurl("curl -s 'https://api.example.com'")
    expect(r.url).toBe('https://api.example.com')
  })

  it('silently ignores -L / --location', () => {
    const r = parseCurl("curl -L 'https://api.example.com'")
    expect(r.url).toBe('https://api.example.com')
  })

  // ── Multi-line cURL (line continuation) ─────────────────────────────────────

  it('parses multi-line cURL with backslash continuation', () => {
    const r = parseCurl(
      "curl -X POST 'https://api.example.com/api/auth/login' \\\n" +
      "  -H 'Content-Type: application/json' \\\n" +
      "  -d '{\"email\":\"test@example.com\",\"password\":\"pw\"}'",
    )
    expect(r.method).toBe('POST')
    expect(r.url).toBe('https://api.example.com/api/auth/login')
    expect(r.headers['Content-Type']).toBe('application/json')
    expect(r.body).toBe('{"email":"test@example.com","password":"pw"}')
  })

  // ── Smart/curly quotes (rich-text autocorrect) ──────────────────────────────
  // Regression for Phase 5.12 Track 7.2: cURL commands drafted/edited in a
  // rich-text app (Notes, Word, some chat clients) before being pasted can have
  // their straight quotes auto-converted to curly ones, which silently broke
  // tokenize()'s quote tracking and dropped the body.

  it('normalizes curly single quotes to straight quotes before tokenizing', () => {
    const r = parseCurl(
      'curl --location ‘https://api.example.com/v1/auth/login’ \\\n' +
      '--header ‘Content-Type: application/json’ \\\n' +
      '--data-raw ‘{\n    "identifier": "test@example.com",\n    "password": "secret123"\n}’',
    )
    expect(r.method).toBe('POST')
    expect(r.url).toBe('https://api.example.com/v1/auth/login')
    expect(r.headers['Content-Type']).toBe('application/json')
    expect(r.body).toBe('{\n    "identifier": "test@example.com",\n    "password": "secret123"\n}')
  })

  it('normalizes curly double quotes to straight quotes before tokenizing', () => {
    const r = parseCurl(
      'curl --location “https://api.example.com/v1/auth/login” ' +
      '--header “Content-Type: application/json” ' +
      '--data-raw “{\\"identifier\\":\\"test@example.com\\"}”',
    )
    expect(r.url).toBe('https://api.example.com/v1/auth/login')
    expect(r.headers['Content-Type']).toBe('application/json')
    expect(r.body).toBe('{"identifier":"test@example.com"}')
  })

  // ── Full real-world round-trip ──────────────────────────────────────────────

  it('parses a full real-world cURL command', () => {
    const r = parseCurl(
      "curl -X POST 'https://api.example.com/api/auth/login' " +
      "-H 'Content-Type: application/json' " +
      "-H 'Accept: application/json' " +
      "-H 'Authorization: Bearer eyJtoken' " +
      "-d '{\"email\":\"user@example.com\",\"password\":\"password\"}'",
    )
    expect(r.method).toBe('POST')
    expect(r.url).toBe('https://api.example.com/api/auth/login')
    expect(r.headers['Content-Type']).toBe('application/json')
    expect(r.headers['Accept']).toBe('application/json')
    expect(r.headers['Authorization']).toBe('Bearer eyJtoken')
    expect(r.body).toBe('{"email":"user@example.com","password":"password"}')
  })

  // ── Empty / degenerate input ────────────────────────────────────────────────

  it('handles empty body by returning null', () => {
    const r = parseCurl("curl 'https://api.example.com'")
    expect(r.body).toBeNull()
    expect(r.headers).toEqual({})
  })

  it('handles curl with only the command word', () => {
    const r = parseCurl('curl')
    expect(r.url).toBe('')
    expect(r.method).toBe('GET')
  })

  // ── New fields: default values ──────────────────────────────────────────────

  it('returns default new fields for a simple GET', () => {
    const r = parseCurl("curl 'https://api.example.com/users'")
    expect(r.params).toEqual([])
    expect(r.authType).toBe('none')
    expect(r.authConfig).toBeNull()
    expect(r.bodyMode).toBe('raw')
  })

  // ── Params extraction ───────────────────────────────────────────────────────

  it('returns empty params when URL has no query string', () => {
    const r = parseCurl("curl 'https://api.example.com/users'")
    expect(r.params).toEqual([])
    expect(r.url).toBe('https://api.example.com/users')
  })

  it('extracts -G --data-urlencode as params', () => {
    const r = parseCurl("curl -G 'https://api.example.com/search' --data-urlencode 'q=hello world'")
    expect(r.method).toBe('GET')
    expect(r.params).toEqual([{ key: 'q', value: 'hello world', enabled: true }])
  })

  it('combines URL query string and --data-urlencode params', () => {
    const r = parseCurl("curl -G 'https://api.example.com/search?page=1' --data-urlencode 'q=test'")
    expect(r.params).toContainEqual({ key: 'page', value: '1', enabled: true })
    expect(r.params).toContainEqual({ key: 'q', value: 'test', enabled: true })
  })

  // ── authType / authConfig ───────────────────────────────────────────────────

  it('derives bearer authType from Authorization header', () => {
    const r = parseCurl("curl 'https://api.example.com' -H 'Authorization: Bearer mytoken123'")
    expect(r.authType).toBe('bearer')
    expect(r.authConfig).toEqual({ token: 'mytoken123' })
  })

  it('derives basic authType from Authorization header and decodes base64', () => {
    const encoded = btoa('alice:secret')
    const r = parseCurl(`curl 'https://api.example.com' -H 'Authorization: Basic ${encoded}'`)
    expect(r.authType).toBe('basic')
    expect(r.authConfig).toEqual({ username: 'alice', password: 'secret' })
  })

  it('derives basic authType from -u flag', () => {
    const r = parseCurl("curl -u 'alice:secret' 'https://api.example.com'")
    expect(r.authType).toBe('basic')
    expect(r.authConfig).toEqual({ username: 'alice', password: 'secret' })
  })

  it('derives basic authType from --user flag', () => {
    const r = parseCurl("curl --user 'bob:pass123' 'https://api.example.com'")
    expect(r.authType).toBe('basic')
    expect(r.authConfig).toEqual({ username: 'bob', password: 'pass123' })
  })

  it('-u flag takes precedence over Authorization header', () => {
    const r = parseCurl("curl -u 'alice:secret' -H 'Authorization: Bearer sometoken' 'https://api.example.com'")
    expect(r.authType).toBe('basic')
    expect(r.authConfig?.username).toBe('alice')
  })

  // ── bodyMode ────────────────────────────────────────────────────────────────

  it('infers raw bodyMode from application/json Content-Type', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' -H 'Content-Type: application/json' -d '{}'")
    expect(r.bodyMode).toBe('raw')
  })

  it('infers form bodyMode from application/x-www-form-urlencoded Content-Type', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' -H 'Content-Type: application/x-www-form-urlencoded' -d 'key=value'")
    expect(r.bodyMode).toBe('form')
  })

  it('defaults to raw bodyMode when Content-Type is absent', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' -d '{}'")
    expect(r.bodyMode).toBe('raw')
  })

  it('sets form bodyMode and body from --form flag', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' --form 'key=value'")
    expect(r.bodyMode).toBe('form')
    expect(r.body).toBe('key=value')
  })

  it('joins multiple -F flags into URL-encoded body', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' -F 'a=1' -F 'b=2'")
    expect(r.bodyMode).toBe('form')
    expect(r.body).toBe('a=1&b=2')
  })

  // ── -v / --verbose ignored ──────────────────────────────────────────────────

  it('silently ignores -v flag', () => {
    const r = parseCurl("curl -v 'https://api.example.com'")
    expect(r.url).toBe('https://api.example.com')
    expect(r.method).toBe('GET')
  })

  it('silently ignores --verbose flag', () => {
    const r = parseCurl("curl --verbose 'https://api.example.com'")
    expect(r.url).toBe('https://api.example.com')
  })

  // ── Bare {token} path-parameter round-trip (P0-3 regression) ─────────────────
  // Neither parseCurl nor buildCurl model braces specially — the URL is opaque
  // string data to both — so a `{id}`-style path must survive a full round-trip
  // unchanged, regardless of any URL-bar-only visual flagging added for P0-3.

  it('round-trips a bare {token} path parameter through buildCurl → parseCurl unchanged', () => {
    const built = buildCurl({
      method: 'GET',
      url: 'https://api.example.com/tasks/{id}',
      headers: {},
      body: null,
    })

    const reparsed = parseCurl(built)

    expect(reparsed.url).toBe('https://api.example.com/tasks/{id}')
  })

  it('round-trips a URL mixing {{var}} and a bare {token} unchanged', () => {
    const built = buildCurl({
      method: 'GET',
      url: '{{baseUrl}}/projects/{projectId}/tasks/{id}',
      headers: {},
      body: null,
    })

    const reparsed = parseCurl(built)

    expect(reparsed.url).toBe('{{baseUrl}}/projects/{projectId}/tasks/{id}')
  })
})
