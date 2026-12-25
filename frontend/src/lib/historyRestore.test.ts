import { describe, expect, it } from 'vitest'
import { buildHistoryRestore, matchPathTemplate, type HistoryRestoreInput } from './historyRestore'
import { interpolate } from './interpolation'
import { serializeBinaryBody } from './multipartBody'
import { changeLineText, describeRequestChanges } from './requestChanges'
import type { JournalEntry } from '@/types/execution'

const variables = { baseUrl: 'https://api.example.com/v1', token: 's3cret', page: '2', userId: '42' }
const resolve = (template: string) => interpolate(template, [variables])

function makeEntry(request: Partial<JournalEntry['request']> = {}): JournalEntry {
  return {
    id: 'h1',
    endpointName: null,
    endpointId: '01EP',
    method: 'POST',
    url: 'https://api.example.com/v1/users/42?page=2',
    status: 200,
    durationMs: 10,
    timestamp: '2026-09-25T10:00:00Z',
    request: {
      method: 'POST',
      url: 'https://api.example.com/v1/users/42?page=2',
      headers: {},
      body: null,
      ...request,
    },
    response: { status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 10 },
  }
}

function makeInput(overrides: Partial<HistoryRestoreInput> = {}, current: Partial<HistoryRestoreInput['current']> = {}): HistoryRestoreInput {
  return {
    entry: makeEntry(),
    pathTemplates: ['/users/:id', '/users/:id'],
    current: {
      headers: [],
      queryParams: [],
      pathParams: { id: '' },
      body: '',
      bodyMode: 'raw',
      formRows: [],
      urlencodedRows: [],
      ...current,
    },
    injectedHeaderKeys: [],
    injectedQueryKeys: [],
    resolve,
    ...overrides,
  }
}

describe('matchPathTemplate', () => {
  it('matches the end of an absolute recorded URL and extracts :name values', () => {
    expect(matchPathTemplate('/users/:id/posts/:postId', 'https://h/api/users/42/posts/7', resolve)).toEqual({ id: '42', postId: '7' })
  })

  it('resolves {{vars}} in the template before matching', () => {
    expect(matchPathTemplate('/users/{{userId}}', 'https://h/users/42', resolve)).toEqual({})
  })

  it('lets an unresolved {{var}} in the template (an imported {{baseUrl}} prefix) match anything', () => {
    expect(matchPathTemplate('{{missingBase}}/auth/register', 'http://localhost:8000/api/auth/register', resolve)).toEqual({})
    expect(matchPathTemplate('{{missingBase}}/users/:id', 'https://h/api/users/42', resolve)).toEqual({ id: '42' })
    expect(matchPathTemplate('{{missingBase}}/users/:id', 'https://h/api/accounts/42', resolve)).toBeNull()
  })

  it('keeps captured values exactly as sent (no decoding) and ignores trailing slashes', () => {
    expect(matchPathTemplate('/files/:name/', 'https://h/files/a%2Fb', resolve)).toEqual({ name: 'a%2Fb' })
  })

  it('with anyVariable, lets a {{var}} whose value has changed match anything', () => {
    // baseUrl resolves to https://api.example.com/v1 now; this was sent to staging.
    expect(matchPathTemplate('{{baseUrl}}/users/:id', 'https://staging.example.com/api/users/42', resolve)).toBeNull()
    expect(matchPathTemplate('{{baseUrl}}/users/:id', 'https://staging.example.com/api/users/42', resolve, { anyVariable: true })).toEqual({ id: '42' })
  })

  it('does not match a path whose last segment only ends with the same text', () => {
    expect(matchPathTemplate('/users', 'https://h/api/superusers', resolve)).toBeNull()
  })

  it('returns null when the recorded path differs', () => {
    expect(matchPathTemplate('/users/:id', 'https://h/accounts/42', resolve)).toBeNull()
  })
})

describe('buildHistoryRestore — URL', () => {
  it("keeps the endpoint's path template instead of the recorded absolute URL", () => {
    const restore = buildHistoryRestore(makeInput())
    expect(restore.url).toBe('/users/:id?page=2')
    expect(restore.pathParams).toEqual({ id: '42' })
    expect(restore.pathMatched).toBe(true)
  })

  it('keeps a path-param or query {{template}} that still resolves to the recorded value', () => {
    const restore = buildHistoryRestore(makeInput({}, {
      pathParams: { id: '{{userId}}' },
      queryParams: [{ key: 'page', value: '{{page}}', enabled: true }],
    }))
    expect(restore.pathParams).toEqual({ id: '{{userId}}' })
    expect(restore.queryParams).toEqual([{ key: 'page', value: '{{page}}', enabled: true }])
    expect(restore.url).toBe('/users/:id?page={{page}}')
  })

  it('uses the recorded literal when the template now resolves to something else', () => {
    const restore = buildHistoryRestore(makeInput({}, { queryParams: [{ key: 'page', value: '9', enabled: true }] }))
    expect(restore.queryParams).toEqual([{ key: 'page', value: '2', enabled: true }])
  })

  it('drops an auth-injected API-key query param and keeps disabled rows as they were', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ url: 'https://api.example.com/v1/users/42?page=2&api_key=s3cret' }),
      injectedQueryKeys: ['api_key'],
    }, { queryParams: [{ key: 'debug', value: '1', enabled: false }] }))
    expect(restore.queryParams).toEqual([
      { key: 'page', value: '2', enabled: true },
      { key: 'debug', value: '1', enabled: false },
    ])
  })

  it('falls back to the second template, then keeps the current path and reports no match', () => {
    const second = buildHistoryRestore(makeInput({ pathTemplates: ['/accounts/:id', '/users/:id'] }))
    expect(second.url).toBe('/users/:id?page=2')
    expect(second.pathMatched).toBe(true)

    const none = buildHistoryRestore(makeInput({ pathTemplates: ['/accounts/:id', '/accounts/:id'] }, { pathParams: { id: '7' } }))
    expect(none.pathMatched).toBe(false)
    expect(none.url).toBe('/accounts/:id?page=2')
    expect(none.pathParams).toEqual({ id: '7' })
  })

  it('keeps encoded query values as sent, so a restore never changes the wire request', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ url: 'https://api.example.com/v1/users/42?email=a%2Bb@x.com&q=a%26b' }) }))
    expect(restore.url).toBe('/users/:id?email=a%2Bb@x.com&q=a%26b')
    expect(restore.queryParams.map((p) => p.value)).toEqual(['a%2Bb@x.com', 'a%26b'])
  })

  it('still matches the endpoint path after an environment switch changed a {{var}} in it', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ url: 'https://staging.example.com/api/users/42' }),
      pathTemplates: ['{{baseUrl}}/users/:id', '{{baseUrl}}/users/:id'],
    }))
    expect(restore.pathMatched).toBe(true)
    expect(restore.pathVariablesChanged).toBe(true)
    expect(restore.pathParams).toEqual({ id: '42' })
    expect(restore.url).toBe('{{baseUrl}}/users/:id')
    expect(buildHistoryRestore(makeInput()).pathVariablesChanged).toBe(false)
  })

  it("never restores a masked [redacted] query value, keeping the user's own row if there is one", () => {
    const entry = makeEntry({ url: 'https://api.example.com/v1/users/42?key=[redacted]&page=2' })
    expect(buildHistoryRestore(makeInput({ entry })).queryParams).toEqual([{ key: 'page', value: '2', enabled: true }])
    const own = { key: 'key', value: '{{apiKey}}', enabled: true }
    expect(buildHistoryRestore(makeInput({ entry }, { queryParams: [own] })).queryParams).toEqual([own, { key: 'page', value: '2', enabled: true }])
  })

  it("keeps the user's own enabled query row even when auth also uses that param name", () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ url: 'https://api.example.com/v1/users/42?api_key=mine' }),
      injectedQueryKeys: ['api_key'],
    }, { queryParams: [{ key: 'api_key', value: 'mine', enabled: true }] }))
    expect(restore.queryParams).toEqual([{ key: 'api_key', value: 'mine', enabled: true }])
  })

  it('restores the recorded method', () => {
    expect(buildHistoryRestore(makeInput({ entry: makeEntry({ method: 'patch' }) })).method).toBe('PATCH')
  })
})

describe('buildHistoryRestore — headers', () => {
  it('leaves out a [redacted] Authorization the auth adds, instead of restoring it as a header', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ headers: { Authorization: '[redacted]', Accept: 'text/plain' } }),
      injectedHeaderKeys: ['Authorization'],
    }))
    expect(restore.headers.map((h) => [h.key, h.value])).toEqual([['Accept', 'text/plain']])
  })

  it('keeps [redacted] for a masked Cookie or credential-named header with no row and no auth, so Send names it (UX-request-header-masking-gap)', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ headers: { Cookie: '[redacted]', 'X-Session-Key': '[redacted]', Accept: 'text/plain' } }),
    }))
    expect(restore.headers.map((h) => [h.key, h.value, h.enabled])).toEqual([
      ['Cookie', '[redacted]', true],
      ['X-Session-Key', '[redacted]', true],
      ['Accept', 'text/plain', true],
    ])
  })

  it("puts the tab's own Cookie row back where the recorded Cookie was masked", () => {
    const own = { id: 'h1', key: 'Cookie', value: 'sid={{sid}}', enabled: true }
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ headers: { Cookie: '[redacted]' } }) }, { headers: [own] }))
    expect(restore.headers).toEqual([own])
  })

  it("keeps the user's own Authorization row when the recorded value was redacted", () => {
    const own = { id: 'h1', key: 'Authorization', value: 'Bearer {{token}}', enabled: true }
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ headers: { authorization: '[redacted]' } }) }, { headers: [own] }))
    expect(restore.headers).toEqual([own])
  })

  it('drops project default and auth-injected headers the user never authored', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ headers: { 'X-Team': 'core', 'X-API-Key': 's3cret', 'X-Trace': 'abc' } }),
      injectedHeaderKeys: ['x-team', 'X-API-Key'],
    }))
    expect(restore.headers.map((h) => h.key)).toEqual(['X-Trace'])
  })

  it('drops the default Content-Type but keeps a custom one', () => {
    const json = buildHistoryRestore(makeInput({ entry: makeEntry({ headers: { 'Content-Type': 'application/json' } }) }))
    expect(json.headers).toEqual([])
    const xml = buildHistoryRestore(makeInput({ entry: makeEntry({ headers: { 'Content-Type': 'text/xml' } }) }))
    expect(xml.headers.map((h) => [h.key, h.value])).toEqual([['Content-Type', 'text/xml']])
  })

  it('keeps a disabled header row exactly as it was, even when auth or a project default sent that header', () => {
    const disabledAuth = { id: 'h1', key: 'Authorization', value: 'Bearer old', enabled: false }
    const disabledAccept = { id: 'h2', key: 'Accept', value: 'text/csv', enabled: false }
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ headers: { Authorization: '[redacted]', Accept: 'application/json' } }),
      injectedHeaderKeys: ['Authorization', 'Accept'],
    }, { headers: [disabledAuth, disabledAccept] }))
    expect(restore.headers).toEqual([disabledAuth, disabledAccept])
  })

  it('keeps a header row\'s {{template}} when it still resolves to the recorded value', () => {
    const row = { id: 'h1', key: 'X-Token', value: '{{token}}', enabled: true }
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ headers: { 'x-token': 's3cret' } }) }, { headers: [row] }))
    expect(restore.headers).toEqual([row])
  })
})

describe('buildHistoryRestore — body', () => {
  it('keeps a Form tab in Form mode, restoring rows and their templates', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: '{"email":"a@b.com","token":"s3cret"}' }) }, {
      bodyMode: 'form',
      formRows: [{ id: 'r1', key: 'token', value: '{{token}}', enabled: true }],
    }))
    expect(restore.bodyMode).toBe('form')
    expect(restore.formRows.map((r) => [r.key, r.value])).toEqual([['email', 'a@b.com'], ['token', '{{token}}']])
    expect(restore.body).toBe('{\n  "email": "a@b.com",\n  "token": "{{token}}"\n}')
  })

  it('keeps a Form tab in Form when the recorded body has numbers, true/false or lists', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: '{"qty":2,"on":true,"tags":["a"],"note":"x"}' }) }, { bodyMode: 'form' }))
    expect(restore.bodyMode).toBe('form')
    expect(restore.formRows.map((r) => [r.key, r.value, r.literal ?? false])).toEqual([
      ['qty', '2', true], ['on', 'true', true], ['tags', '["a"]', true], ['note', 'x', false],
    ])
    expect(restore.body).toBe('{\n  "qty": 2,\n  "on": true,\n  "tags": [\n    "a"\n  ],\n  "note": "x"\n}')
  })

  it('switches a Form tab to Raw when the recorded body is a list', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: '[1,2]' }) }, { bodyMode: 'form' }))
    expect(restore.bodyMode).toBe('raw')
    expect(restore.body).toBe('[1,2]')
  })

  it('switches a Form tab to Raw when the recorded body is an empty object, so it is sent again', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: '{}' }) }, { bodyMode: 'form' }))
    expect(restore.bodyMode).toBe('raw')
    expect(restore.body).toBe('{}')
  })

  it('keeps an Urlencoded tab in Urlencoded mode', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: 'email=a%40b.com&note=' }) }, { bodyMode: 'urlencoded' }))
    expect(restore.bodyMode).toBe('urlencoded')
    expect(restore.urlencodedRows.map((r) => [r.key, r.value])).toEqual([['email', 'a@b.com'], ['note', '']])
  })

  it('gives two recorded fields with one name two separate rows', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: 'tags=red&tags=blue' }) }, {
      bodyMode: 'urlencoded',
      urlencodedRows: [
        { id: 'A', key: 'tags', value: 'red', enabled: true },
        { id: 'B', key: 'tags', value: 'blue', enabled: true },
      ],
    }))
    expect(restore.urlencodedRows.map((r) => r.id)).toEqual(['A', 'B'])
    expect(restore.urlencodedRows.map((r) => [r.key, r.value])).toEqual([['tags', 'red'], ['tags', 'blue']])
  })

  it('keeps each own row for a masked repeated field', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ body: 'token=[redacted]&token=[redacted]' }),
    }, {
      bodyMode: 'urlencoded',
      urlencodedRows: [
        { id: 'A', key: 'token', value: '{{t1}}', enabled: true },
        { id: 'B', key: 'token', value: '{{t2}}', enabled: true },
      ],
    }))
    expect(restore.urlencodedRows.map((r) => r.id)).toEqual(['A', 'B'])
    expect(restore.kept).toEqual([
      { location: 'body', name: 'token', keptBy: 'own-value' },
      { location: 'body', name: 'token', keptBy: 'own-value' },
    ])
  })

  it("keeps a Raw body's {{template}} when it still resolves to the recorded body", () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: '{"t":"s3cret"}' }) }, { body: '{"t":"{{token}}"}' }))
    expect(restore.body).toBe('{"t":"{{token}}"}')
  })

  it('keeps disabled Form and Urlencoded rows, which were never sent', () => {
    const disabled = { id: 'd', key: 'debug', value: 'true', enabled: false }
    const form = buildHistoryRestore(makeInput({ entry: makeEntry({ body: '{"a":"1"}' }) }, {
      bodyMode: 'form',
      formRows: [{ id: 'a', key: 'a', value: '1', enabled: true }, disabled],
    }))
    expect(form.formRows.map((r) => [r.key, r.enabled])).toEqual([['a', true], ['debug', false]])
    const urlencoded = buildHistoryRestore(makeInput({ entry: makeEntry({ body: 'a=1' }) }, { bodyMode: 'urlencoded', urlencodedRows: [disabled] }))
    expect(urlencoded.urlencodedRows.map((r) => [r.key, r.enabled])).toEqual([['a', true], ['debug', false]])
    const bodyless = buildHistoryRestore(makeInput({}, { bodyMode: 'form', formRows: [disabled] }))
    expect(bodyless.formRows).toEqual([disabled])
  })

  it('restores an entry with no body as an empty body in the current mode', () => {
    const restore = buildHistoryRestore(makeInput({}, { bodyMode: 'form', formRows: [{ id: 'r', key: 'a', value: 'b', enabled: true }] }))
    expect(restore.bodyMode).toBe('form')
    expect(restore.body).toBe('')
    expect(restore.formRows).toEqual([])
  })
})

describe('buildHistoryRestore — kept hidden values', () => {
  it("drops a masked Authorization the auth adds and records it as `auth`", () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ headers: { Authorization: '[redacted]' } }),
      injectedHeaderKeys: ['Authorization'],
      authHeaderKeys: ['Authorization'],
    }))
    expect(restore.headers).toEqual([])
    expect(restore.kept).toEqual([{ location: 'header', name: 'Authorization', keptBy: 'auth' }])
  })

  it('records a masked query param the auth adds (no row of the user\'s own) as `auth`', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ url: 'https://api.example.com/v1/users/42?api_key=[redacted]' }),
      injectedQueryKeys: ['api_key'],
    }))
    expect(restore.queryParams).toEqual([])
    expect(restore.kept).toEqual([{ location: 'query', name: 'api_key', keptBy: 'auth' }])
  })

  it("keeps a masked header's own row and records `own-value`", () => {
    const own = { id: 'h1', key: 'Cookie', value: 'sid={{sid}}', enabled: true }
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ headers: { Cookie: '[redacted]' } }) }, { headers: [own] }))
    expect(restore.headers).toEqual([own])
    expect(restore.kept).toEqual([{ location: 'header', name: 'Cookie', keptBy: 'own-value' }])
  })

  it('records a masked project-default header as `default-header`', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ headers: { 'X-Team': '[redacted]' } }),
      injectedHeaderKeys: ['X-Team'],
      authHeaderKeys: [],
    }))
    expect(restore.headers).toEqual([])
    expect(restore.kept).toEqual([{ location: 'header', name: 'X-Team', keptBy: 'default-header' }])
  })

  it('records a masked query with no row as `left-out`', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ url: 'https://api.example.com/v1/users/42?key=[redacted]' }) }))
    expect(restore.queryParams).toEqual([])
    expect(restore.kept).toEqual([{ location: 'query', name: 'key', keptBy: 'left-out' }])
  })

  it("keeps a masked form field's own row and records body `own-value`", () => {
    const passwordRow = { id: 'r2', key: 'password', value: '{{password}}', enabled: true }
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: '{"email":"x","password":"[redacted]"}' }) }, {
      bodyMode: 'form',
      formRows: [{ id: 'r1', key: 'email', value: 'x', enabled: true }, passwordRow],
    }))
    expect(restore.formRows.map((r) => [r.key, r.value])).toEqual([['email', 'x'], ['password', '{{password}}']])
    expect(restore.kept).toEqual([{ location: 'body', name: 'password', keptBy: 'own-value' }])
  })

  it('records nothing kept for an unmasked recording', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ headers: { 'X-Trace': 'abc' }, body: '{"a":"1"}' }),
    }, {
      bodyMode: 'form',
      formRows: [{ id: 'r1', key: 'a', value: '1', enabled: true }],
    }))
    expect(restore.kept).toEqual([])
  })
})

describe('buildHistoryRestore — masked body credentials (HIST-MASK-REQ)', () => {
  const loginVars = { email: 'ada@example.com', password: 'hunter22' }
  const loginResolve = (template: string) => interpolate(template, [loginVars])

  it("puts a Form row's {{password}} back where the recorded body holds [redacted]", () => {
    const passwordRow = { id: 'r2', key: 'password', value: '{{password}}', enabled: true }
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ body: '{"email":"ada@example.com","password":"[redacted]"}' }),
      resolve: loginResolve,
    }, {
      bodyMode: 'form',
      formRows: [{ id: 'r1', key: 'email', value: '{{email}}', enabled: true }, passwordRow],
    }))
    expect(restore.formRows.map((r) => [r.key, r.value])).toEqual([['email', '{{email}}'], ['password', '{{password}}']])
    expect(restore.body).toBe('{\n  "email": "{{email}}",\n  "password": "{{password}}"\n}')
  })

  it('keeps [redacted] when the tab has no row of that name to take the value from', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: '{"password":"[redacted]"}' }) }, { bodyMode: 'form' }))
    expect(restore.formRows.map((r) => [r.key, r.value])).toEqual([['password', '[redacted]']])
  })

  it('puts an urlencoded row back the same way', () => {
    const row = { id: 'u1', key: 'password', value: '{{password}}', enabled: true }
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ body: 'email=ada%40example.com&password=[redacted]' }),
      resolve: loginResolve,
    }, { bodyMode: 'urlencoded', urlencodedRows: [row] }))
    expect(restore.urlencodedRows.map((r) => [r.key, r.value])).toEqual([['email', 'ada@example.com'], ['password', '{{password}}']])
  })

  it("keeps a Raw body's template when only its credentials were masked, and the recorded body when it changed", () => {
    const template = '{"email":"{{email}}","password":"{{password}}","note":"pw is {{password}}"}'
    const recorded = '{"email":"ada@example.com","password":"[redacted]","note":"pw is [redacted]"}'
    const kept = buildHistoryRestore(makeInput({ entry: makeEntry({ body: recorded }), resolve: loginResolve }, { body: template }))
    expect(kept.body).toBe(template)
    const changed = buildHistoryRestore(makeInput({ entry: makeEntry({ body: recorded }), resolve: loginResolve }, { body: '{"email":"{{email}}"}' }))
    expect(changed.body).toBe(recorded)
  })
})

describe('buildHistoryRestore — masked URL secrets (HIST-MASK-URL-SECRETS)', () => {
  const urlVars = { baseUrl: 'https://api.example.com/v1', apiKey: 'live-api-key-9', page: '2' }
  const urlResolve = (template: string) => interpolate(template, [urlVars])

  it('keeps a {{secret}} path param whose value History stored as [redacted], without saying the path changed', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ url: 'https://api.example.com/v1/users/[redacted]?page=2' }),
      pathTemplates: ['{{baseUrl}}/users/:id', '{{baseUrl}}/users/:id'],
      resolve: urlResolve,
    }, { pathParams: { id: '{{apiKey}}' } }))
    expect(restore.pathParams).toEqual({ id: '{{apiKey}}' })
    expect(restore.pathMatched).toBe(true)
    expect(restore.pathVariablesChanged).toBe(false)
  })

  it('matches a path template holding a {{secret}} inline, and keeps a query row whose value was partly masked', () => {
    const restore = buildHistoryRestore(makeInput({
      entry: makeEntry({ url: 'https://api.example.com/v1/keys/[redacted]/usage?sig=v1-[redacted]&page=2' }),
      pathTemplates: ['{{baseUrl}}/keys/{{apiKey}}/usage', '{{baseUrl}}/keys/{{apiKey}}/usage'],
      resolve: urlResolve,
    }, {
      pathParams: {},
      queryParams: [{ key: 'sig', value: 'v1-{{apiKey}}', enabled: true }, { key: 'page', value: '{{page}}', enabled: true }],
    }))
    expect(restore.pathMatched).toBe(true)
    expect(restore.pathVariablesChanged).toBe(false)
    expect(restore.url).toBe('{{baseUrl}}/keys/{{apiKey}}/usage?sig=v1-{{apiKey}}&page={{page}}')
  })
})

describe('buildHistoryRestore — a Form-data recording', () => {
  const parts: NonNullable<JournalEntry['request']['multipart']> = [
    { name: 'title', kind: 'text', value: 'Hello' },
    { name: 'avatar', kind: 'file', fileId: 'f1', fileName: 'me.png', size: 12 },
  ]

  it('restores as Form-data rows (files to choose again), with no body text', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: null, multipart: parts }) }))
    expect(restore.bodyMode).toBe('multipart')
    expect(restore.body).toBe('')
    expect(restore.multipartRows?.map((r) => [r.key, r.kind, r.kind === 'file' ? r.fileName : r.value])).toEqual([['title', 'text', 'Hello'], ['avatar', 'file', 'me.png']])
  })

  it('adds no Content-Type row for the recorded multipart header', () => {
    const entry = makeEntry({ body: null, multipart: parts, headers: { 'Content-Type': 'multipart/form-data; boundary=xyz', 'X-Trace': 'a' } })
    const restore = buildHistoryRestore(makeInput({ entry }))
    expect(restore.headers.map((h) => h.key)).toEqual(['X-Trace'])
  })

  it("keeps the tab's own value where the recording holds a masked one, and its picked file", () => {
    const own = [
      { id: 'own-pw', key: 'password', value: '{{token}}', enabled: true, kind: 'text' as const },
      { id: 'own-file', key: 'avatar', value: '', enabled: true, kind: 'file' as const, fileName: 'me.png', fileSize: 12 },
    ]
    const entry = makeEntry({
      body: null,
      multipart: [{ name: 'password', kind: 'text', value: '[redacted]' }, parts[1]],
    })
    const restore = buildHistoryRestore(makeInput({ entry }, { multipartRows: own }))
    expect(restore.multipartRows?.map((r) => r.id)).toEqual(['own-pw', 'own-file'])
    expect(restore.kept).toEqual([{ location: 'body', name: 'password', keptBy: 'own-value' }])
  })

  it('gives two recorded fields with one name two separate rows, each matching one own row', () => {
    const own = [
      { id: 'A', key: 'tags', value: 'red', enabled: true, kind: 'text' as const },
      { id: 'B', key: 'tags', value: 'blue', enabled: true, kind: 'text' as const },
    ]
    const entry = makeEntry({
      body: null,
      multipart: [{ name: 'tags', kind: 'text', value: 'red' }, { name: 'tags', kind: 'text', value: 'blue' }],
    })
    const restore = buildHistoryRestore(makeInput({ entry }, { multipartRows: own }))
    expect(restore.multipartRows?.map((r) => r.id)).toEqual(['A', 'B'])
  })

  it('leaves multipartRows unset for any other body', () => {
    const restore = buildHistoryRestore(makeInput({ entry: makeEntry({ body: 'plain text' }) }))
    expect(restore.multipartRows).toBeUndefined()
  })
})

describe('buildHistoryRestore — a Binary recording', () => {
  const binary = { fileId: 'f1', fileName: 'photo.png', size: 2048 }
  const description = '{"type":"file","file_name":"photo.png","size":2048}'
  const binaryEntry = (headers: Record<string, string> = {}) => makeEntry({ body: null, binary, headers })

  it('restores as the Binary body naming the file, never as the description text', () => {
    const restore = buildHistoryRestore(makeInput({ entry: binaryEntry() }, { bodyMode: 'form' }))
    expect(restore.bodyMode).toBe('binary')
    // The text a saved Binary body holds (the file's name only), so restoring a tab's own file is no Body change.
    expect(restore.body).toBe('{"file_name":"photo.png"}')
    expect(restore.body).not.toContain(description)
    const row = restore.multipartRows?.find((r) => r.kind === 'binary')
    expect(row).toMatchObject({ id: 'f1', fileName: 'photo.png', fileSize: 2048 })
  })

  it("gives no What changed lines for a Binary tab restored from its own file, and names the Binary mode when it switches", () => {
    const own = [{ id: 'own-bin', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'photo.png', fileSize: 2048 }]
    const same = buildHistoryRestore(makeInput({ entry: binaryEntry() }, { bodyMode: 'raw', multipartRows: own }))
    const before = {
      method: 'POST', url: same.url, pathParams: same.pathParams, queryParams: same.queryParams, headers: same.headers,
      bodyMode: 'binary' as const, body: serializeBinaryBody(own), formRows: [], urlencodedRows: [], multipartRows: [],
    }
    const after = { ...same, method: 'POST', multipartRows: [] }
    expect(describeRequestChanges(before, after, [])).toEqual([])
    // Another file is one Body line naming both files, not the JSON text.
    const other = buildHistoryRestore(makeInput({ entry: binaryEntry() }, { bodyMode: 'raw', multipartRows: [{ ...own[0], fileName: 'old.png' }] }))
    expect(describeRequestChanges({ ...before, body: '{"file_name":"old.png"}' }, { ...other, method: 'POST', multipartRows: [] }, []).map(changeLineText))
      .toEqual(['Body: changed from old.png to photo.png'])
    // From a Fields tab the note says Binary, not Raw.
    const fromForm = buildHistoryRestore(makeInput({ entry: binaryEntry() }, { bodyMode: 'form' }))
    const lines = describeRequestChanges({ ...before, bodyMode: 'form', body: '' }, { ...fromForm, method: 'POST', multipartRows: [] }, [])
    expect(lines.map(changeLineText)).toEqual(['Body mode: changed from Fields to Binary'])
  })

  it("keeps the tab's own Form-data rows and its Binary row's id when the file name matches", () => {
    const own = [
      { id: 'own-text', key: 'title', value: 'Hi', enabled: true, kind: 'text' as const },
      { id: 'own-bin', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'photo.png', fileSize: 2048 },
    ]
    const restore = buildHistoryRestore(makeInput({ entry: binaryEntry() }, { multipartRows: own }))
    expect(restore.multipartRows?.map((r) => r.id)).toEqual(['own-text', 'own-bin'])
  })

  it("replaces the tab's Binary row of another file by the recorded one", () => {
    const own = [{ id: 'own-bin', key: '', value: '', enabled: true, kind: 'binary' as const, fileName: 'other.png', fileSize: 5 }]
    const restore = buildHistoryRestore(makeInput({ entry: binaryEntry() }, { multipartRows: own }))
    expect(restore.multipartRows?.filter((r) => r.kind === 'binary').map((r) => [r.id, r.fileName])).toEqual([['f1', 'photo.png']])
  })

  it("drops the recorded Content-Type (the file's type is read again on Send) but keeps the tab's own", () => {
    const entry = binaryEntry({ 'Content-Type': 'image/png', 'X-Trace': 'a' })
    expect(buildHistoryRestore(makeInput({ entry })).headers.map((h) => h.key)).toEqual(['X-Trace'])
    const own = [{ id: 'h1', key: 'Content-Type', value: 'image/png', enabled: true }]
    expect(buildHistoryRestore(makeInput({ entry }, { headers: own })).headers.map((h) => h.id)).toEqual(['h1', expect.any(String)])
  })
})

describe('buildHistoryRestore — built-in dynamic variables', () => {
  const sentId = '3f2c9a10-1b2c-4d3e-8f90-a1b2c3d4e5f6'

  it('keeps the template in the path, path param, query, header and body row', () => {
    const entry = makeEntry({
      url: `https://api.example.com/v1/orders/${sentId}/lines/${sentId}?trace=${sentId}`,
      headers: { 'X-Request-Id': sentId },
      body: JSON.stringify({ email: 'k8x2m4q9ab@example.com', ref: `order-${sentId}` }),
    })
    const restore = buildHistoryRestore(makeInput(
      { entry, pathTemplates: ['/orders/{{$guid}}/lines/:lineId'] },
      {
        pathParams: { lineId: '{{$guid}}' },
        queryParams: [{ key: 'trace', value: '{{$guid}}', enabled: true }],
        headers: [{ id: 'h1', key: 'X-Request-Id', value: '{{ $guid }}', enabled: true }],
        bodyMode: 'form',
        formRows: [
          { id: 'r1', key: 'email', value: '{{$randomEmail}}', enabled: true },
          { id: 'r2', key: 'ref', value: 'order-{{$guid}}', enabled: true },
        ],
      },
    ))

    expect(restore.pathMatched).toBe(true)
    expect(restore.pathVariablesChanged).toBe(false)
    expect(restore.url).toBe('/orders/{{$guid}}/lines/:lineId?trace={{$guid}}')
    expect(restore.pathParams).toEqual({ lineId: '{{$guid}}' })
    expect(restore.headers.map((h) => h.value)).toEqual(['{{ $guid }}'])
    expect(restore.formRows.map((r) => r.value)).toEqual(['{{$randomEmail}}', 'order-{{$guid}}'])
  })

  it('keeps a Raw body with a bare number built-in, also once its credential was masked', () => {
    const plain = '{"at": {{$timestamp}}, "n": {{$randomInt}}}'
    const plainEntry = makeEntry({ body: '{"at": 1794000000, "n": 7}' })
    expect(buildHistoryRestore(makeInput({ entry: plainEntry }, { body: plain })).body).toBe(plain)

    const login = '{"password": "{{token}}", "id": "{{$guid}}"}'
    const maskedEntry = makeEntry({ body: `{"password": "[redacted]", "id": "${sentId}"}` })
    expect(buildHistoryRestore(makeInput({ entry: maskedEntry }, { body: login })).body).toBe(login)
  })

  it('takes the recorded value when it is not one the built-in could have made', () => {
    const entry = makeEntry({ headers: { 'X-Request-Id': 'typed-by-hand' } })
    const headers = [{ id: 'h1', key: 'X-Request-Id', value: '{{$guid}}', enabled: true }]
    expect(buildHistoryRestore(makeInput({ entry }, { headers })).headers[0].value).toBe('typed-by-hand')
  })
})
