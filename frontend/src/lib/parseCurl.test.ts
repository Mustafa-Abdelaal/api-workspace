import { describe, it, expect } from 'vitest'
import { parseCurl, parseFormBody } from './parseCurl'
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

  it('rawUrl keeps the query as written', () => {
    const r = parseCurl("curl 'https://x.test/a?page=2&q={{term}}'")
    expect(r.rawUrl).toBe('https://x.test/a?page=2&q={{term}}')
    expect(r.url).toBe('https://x.test/a')
  })

  it('rawUrl includes -G data-urlencode pairs', () => {
    const r = parseCurl("curl -G https://x.test/a --data-urlencode 'q=a b'")
    expect(r.rawUrl).toBe('https://x.test/a?q=a%20b')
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

  // ── -F/--form: text parts become an urlencoded body, file parts are skipped ──

  it('makes a body with a -F file Form-data, every part a row in order', () => {
    const r = parseCurl(
      "curl --location 'https://api.example.com/books' --form 'cover=@\"/home/priya/dune.png\"' --form 'caption=\"First edition\"'",
    )
    expect(r.bodyMode).toBe('multipart')
    expect(r.method).toBe('POST')
    expect(r.skippedFiles).toEqual([])
    expect(JSON.parse(r.body!)).toEqual([
      { key: 'cover', type: 'file', file_name: 'dune.png', enabled: true },
      { key: 'caption', type: 'text', value: 'First edition', enabled: true },
    ])
  })

  it('names a file by its base name or ;filename=, without ;type= or quotes', () => {
    const r = parseCurl(
      "curl 'https://api.example.com/u' -F 'a=@/tmp/a.png;type=image/png' -F 'b=@/tmp/x;filename=\"b;1.txt\"' -F 'c=@\"/tmp/c, d.txt\";type=text/plain'",
    )
    expect(r.multipart?.map((p) => p.fileName)).toEqual(['a.png', 'b;1.txt', 'c, d.txt'])
  })

  it('takes --form-string literally and skips a name=<path part', () => {
    const r = parseCurl("curl 'https://api.example.com/u' --form-string 'handle=@priya;type=x' -F 'notes=<notes.txt'")
    expect(r.multipart).toMatchObject([{ key: 'handle', kind: 'text', value: '@priya;type=x' }])
    expect(r.skippedFiles).toEqual(['notes'])
  })

  it('keeps a quoted -F value that starts with @ as text, urlencoded', () => {
    const r = parseCurl("curl 'https://api.example.com/u' -F 'handle=\"@priya\"'")
    expect(r.bodyMode).toBe('form')
    expect(r.body).toBe('handle=%40priya')
  })

  it('gets the same Form-data parts back from Copy as cURL', () => {
    const r = parseCurl(buildCurl({
      method: 'POST',
      url: 'https://api.example.com/u',
      headers: { 'Content-Type': 'multipart/form-data' },
      body: null,
      multipart: [
        { name: 'doc', kind: 'file', fileId: 'f1', fileName: 'a "b";c.pdf', size: 1 },
        { name: 'note', kind: 'text', value: "<it's> @home; ok" },
      ],
    }))
    expect(r.multipart).toMatchObject([
      { key: 'doc', kind: 'file', fileName: 'a "b";c.pdf' },
      { key: 'note', kind: 'text', value: "<it's> @home; ok" },
    ])
    expect(r.headers).toEqual({})
  })

  it('imports --data-binary @file as a Binary body naming the file', () => {
    const r = parseCurl("curl 'https://api.example.com/upload' --data-binary @books.csv")
    expect(r.bodyMode).toBe('binary')
    expect(r.method).toBe('POST')
    expect(r.binary).toMatchObject({ kind: 'binary', fileName: 'books.csv' })
    expect(r.body).toBe('{"file_name":"books.csv"}')
    expect(r.multipart).toBeNull()
  })

  it('names a --data-binary path by its base name, quoted or not', () => {
    expect(parseCurl("curl 'https://api.example.com/u' --data-binary @/path/to/file.csv").binary?.fileName).toBe('file.csv')
    expect(parseCurl("curl 'https://api.example.com/u' --data-binary '@/my docs/read me.csv'").binary?.fileName).toBe('read me.csv')
  })

  it('keeps --data-binary text, stdin, -d @file and --data-raw @x as a Raw body', () => {
    const text = parseCurl("curl 'https://api.example.com/u' --data-binary 'hello'")
    expect(text).toMatchObject({ bodyMode: 'raw', body: 'hello', binary: null })
    expect(parseCurl("curl 'https://api.example.com/u' --data-binary @-")).toMatchObject({ bodyMode: 'raw', body: '@-', binary: null })
    expect(parseCurl("curl 'https://api.example.com/u' -d @books.csv")).toMatchObject({ bodyMode: 'raw', body: '@books.csv', binary: null })
    expect(parseCurl("curl 'https://api.example.com/u' --data-raw @x")).toMatchObject({ bodyMode: 'raw', body: '@x', binary: null })
  })

  it('makes no Binary body for --data-binary @file with -G, since curl puts it in the URL', () => {
    const r = parseCurl("curl -G 'https://api.example.com/u' --data-binary @q.txt")
    expect(r.binary).toBeNull()
    expect(r.method).toBe('GET')
  })

  it('names the --data-binary file as skipped when -G or --data-urlencode leaves it out of the body', () => {
    expect(parseCurl("curl -G 'https://api.example.com/u' --data-binary @q.txt").skippedFiles).toEqual(['q.txt'])
    const withData = parseCurl("curl 'https://api.example.com/u' --data-binary @q.txt --data-urlencode 'a=1'")
    expect(withData).toMatchObject({ body: 'a=1', binary: null, skippedFiles: ['q.txt'] })
    const replaced = parseCurl("curl 'https://api.example.com/u' --data-binary @q.txt -d 'a=1'")
    expect(replaced).toMatchObject({ body: 'a=1', binary: null, skippedFiles: ['q.txt'] })
    expect(parseCurl("curl 'https://api.example.com/u' --data-binary @q.txt").skippedFiles).toEqual([])
  })

  it('keeps a pasted Content-Type as a header and an explicit method beside a Binary body', () => {
    const r = parseCurl("curl -X PUT 'https://api.example.com/u' -H 'Content-Type: text/csv' --data-binary @a.csv")
    expect(r.method).toBe('PUT')
    expect(r.headers).toEqual({ 'Content-Type': 'text/csv' })
    expect(r.bodyMode).toBe('binary')
  })

  it('gets the same Binary file back from Copy as cURL', () => {
    const r = parseCurl(buildCurl({
      method: 'POST',
      url: 'https://api.example.com/upload',
      headers: {},
      body: null,
      binary: { fileId: 'f1', fileName: 'books.csv', size: 3 },
    }))
    expect(r.binary).toMatchObject({ kind: 'binary', fileName: 'books.csv' })
    expect(r.bodyMode).toBe('binary')
  })

  it('encodes -F values with reserved characters and round-trips through parseFormBody', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' -F 'q=a&b=c'")
    expect(r.body).toBe('q=a%26b%3Dc')
    expect(parseFormBody(r.body!)).toEqual([{ key: 'q', value: 'a&b=c' }])
  })

  it('strips a ;type= suffix from a text -F value', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' -F 'n=v;type=text/plain'")
    expect(r.body).toBe('n=v')
  })

  it('records a <file stdin part as a skipped file', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com/upload' -F 'notes=<notes.txt'")
    expect(r.body).toBeNull()
    expect(r.skippedFiles).toEqual(['notes'])
  })

  // ── --data-urlencode without -G becomes the body; with -G it stays params ──

  it('sends --data-urlencode without -G as the urlencoded body', () => {
    const r = parseCurl("curl 'https://api.example.com/search' --data-urlencode 'q=hello world' --data-urlencode 'tag=a&b'")
    expect(r.params).toEqual([])
    expect(r.body).toBe('q=hello%20world&tag=a%26b')
    expect(r.bodyMode).toBe('form')
    expect(r.method).toBe('POST')
  })

  it('encodes bare content in --data-urlencode as the body', () => {
    const r = parseCurl("curl 'https://api.example.com/search' --data-urlencode '=raw text'")
    expect(r.body).toBe('raw%20text')
  })

  it('appends --data-urlencode pieces after a -d body', () => {
    const r = parseCurl("curl -X POST 'https://api.example.com' -d 'a=1' --data-urlencode 'b=2'")
    expect(r.body).toBe('a=1&b=2')
  })

  it('skips --data-urlencode file parts', () => {
    const r = parseCurl("curl 'https://api.example.com' --data-urlencode 'doc@file.txt'")
    expect(r.skippedFiles).toEqual(['doc'])
  })

  it('keeps an @ inside --data-urlencode content as data, not a file', () => {
    const r = parseCurl("curl 'https://api.example.com' --data-urlencode 'email=a@b.com'")
    expect(r.body).toBe('email=a%40b.com')
    expect(r.skippedFiles).toEqual([])
  })

  it('treats a --data-urlencode without -G whose parts are all files as a POST form body', () => {
    const r = parseCurl("curl 'https://api.example.com/hook' --data-urlencode 'doc@file.txt'")
    expect(r.method).toBe('POST')
    expect(r.body).toBeNull()
    expect(r.bodyMode).toBe('form')
  })

  it('strips ;type= after a quoted -F text value and unquotes it', () => {
    const r = parseCurl("curl 'https://api.example.com' -F 'caption=\"First edition\";type=text/plain'")
    expect(r.body).toBe('caption=First%20edition')
  })

  it('has no skipped files for a plain GET', () => {
    const r = parseCurl("curl 'https://api.example.com/users'")
    expect(r.skippedFiles).toEqual([])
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

  it('skips the value of common value-taking flags instead of taking it as the URL', () => {
    expect(parseCurl('curl --max-time 10 https://x.test/a').url).toBe('https://x.test/a')
    expect(parseCurl('curl -o out.json https://x.test/a').url).toBe('https://x.test/a')
    expect(parseCurl('curl --connect-timeout 5 -w "%{http_code}" https://x.test/a').url).toBe('https://x.test/a')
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
