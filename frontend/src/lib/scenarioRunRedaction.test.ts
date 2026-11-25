import { buildSecretKeyTest } from '@/lib/secretVariables'
import { describe, expect, it } from 'vitest'
import {
  createRunRedactionCache,
  isSecretThreadVariable,
  maskEchoedValues,
  maskRetypedBodyFields,
  maskRetypedUrlSegments,
  redactRunForHistory,
  redactSharedRequestBody,
  redactSharedResponseBody,
  redactSharedUrl,
  restoreMaskedBodyFields,
  secretVariableValues,
  sentCredentialValues,
  workflowSecretVariableKeys,
} from '@/lib/scenarioRunRedaction'
import type { ScenarioStep, ScenarioStepRun } from '@/types/scenario'

function step(overrides: Partial<ScenarioStep>): ScenarioStep {
  return {
    id: 'step-1',
    scenario_suite_id: 'suite-1',
    endpoint_id: null,
    sort_order: 0,
    label: 'Step',
    method: 'GET',
    url: '/items',
    headers: null,
    path_params: null,
    body: null,
    assertions: null,
    extract: null,
    thread_count: null,
    delay_ms: null,
    auth_type: null,
    auth_config: null,
    blocking: true,
    enabled: true,
    auth_login_id: null,
    endpoint_private_to: null,
    detached_from: null,
    detached_dismissed_by_name: null,
    detached_dismissed_at: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

function runStep(responseBodies: Array<string | null>, overrides: Partial<ScenarioStepRun> = {}): ScenarioStepRun {
  return {
    stepId: 'step-1',
    label: 'Step',
    blocking: true,
    threads: responseBodies.map((responseBody, threadIndex) => ({
      threadIndex,
      status: 'success',
      responseStatus: 200,
      durationMs: 5,
      responseBody,
      firedAtMs: null,
    })),
    ...overrides,
  }
}

describe('workflowSecretVariableKeys', () => {
  it('finds the variables a step sends as Bearer, Basic password, API key and Authorization header', () => {
    const keys = workflowSecretVariableKeys(
      [
        step({ auth_type: 'bearer', auth_config: { type: 'bearer', token: '{{ session }}' } }),
        step({ auth_type: 'basic', auth_config: { type: 'basic', username: '{{user}}', password: '{{pw}}' } }),
        step({ auth_type: 'api_key', auth_config: { type: 'api_key', keyVariable: '{{partnerKey}}' } }),
        step({ headers: { authorization: 'Token {{sid}}', 'X-Trace': '{{traceId}}' } }),
      ],
      () => ({ authType: undefined, authConfig: undefined }),
    )
    expect([...keys].sort()).toEqual(['partnerKey', 'pw', 'session', 'sid'])
    expect(keys.has('user')).toBe(false)
    expect(keys.has('traceId')).toBe(false)
  })

  it("uses the step's inherited login for an inheriting step, and flags an extract from a credential path", () => {
    const keys = workflowSecretVariableKeys(
      [step({ auth_type: 'inherit', extract: [{ jsonPath: 'data.access_token', variableKey: 'at' }, { jsonPath: 'data.id', variableKey: 'cartId' }] })],
      () => ({ authType: 'bearer', authConfig: { type: 'bearer', token: '{{projectToken}}' } }),
    )
    expect(keys.has('projectToken')).toBe(true)
    expect(keys.has('at')).toBe(true)
    expect(keys.has('cartId')).toBe(false)
  })
})

describe('isSecretThreadVariable', () => {
  it('treats a credential-like name as secret even when no step sends it', () => {
    expect(isSecretThreadVariable('authToken', new Set())).toBe(true)
    expect(isSecretThreadVariable('cartId', new Set())).toBe(false)
    expect(isSecretThreadVariable('cartId', new Set(['cartId']))).toBe(true)
  })
})

describe('sentCredentialValues', () => {
  it("returns the Authorization value with and without its scheme, and an API key's query value", () => {
    expect(
      sentCredentialValues(
        { method: 'GET', url: 'https://api.test/items?api_key=k-123456&page=2', headers: { Authorization: 'Bearer abc.def.ghi' }, body: null },
        { headers: [], query: ['api_key'] },
      ),
    ).toEqual(['Bearer abc.def.ghi', 'abc.def.ghi', 'k-123456'])
  })

  it('also collects every header redactSharedRequestHeaders masks (Cookie, X-Session-Key…), skipping [redacted] and non-secret headers', () => {
    const values = sentCredentialValues(
      { method: 'POST', url: 'https://api.test/echo', headers: { Cookie: 'sid=abc123xyz', 'X-Session-Key': 'sk-9876543', Accept: 'application/json', 'X-Auth-Token': '[redacted]' }, body: null },
      { headers: [], query: [] },
    )
    expect(values).toEqual(['sid=abc123xyz', 'sk-9876543'])
    expect(values).not.toContain('application/json')
    expect(values).not.toContain('[redacted]')
  })

  it('masks a response body echoing a collected masked-header value', () => {
    const values = sentCredentialValues(
      { method: 'POST', url: 'https://api.test/echo', headers: { 'X-Session-Key': 'sk-9876543' }, body: null },
      { headers: [], query: [] },
    )
    expect(redactSharedResponseBody('{"echo":"sk-9876543","note":"hi"}', values)).toBe('{"echo":"[redacted]","note":"hi"}')
  })

  it('still applies the 6-character floor to a collected masked-header value', () => {
    const values = sentCredentialValues(
      { method: 'POST', url: 'https://api.test/echo', headers: { 'X-Session-Key': 'abcd' }, body: null },
      { headers: [], query: [] },
    )
    expect(values).toEqual(['abcd'])
    expect(redactSharedResponseBody('{"echo":"abcd"}', values)).toBe('{"echo":"abcd"}')
  })
})

describe('redactRunForHistory', () => {
  it('stores secret variables as [redacted] and masks their value in bodies, URLs and assertion messages', () => {
    const token = 'tok/with+slash=='
    const { steps, threadVariables } = redactRunForHistory(
      [
        runStep([`{"data":{"session":"${token.replaceAll('/', '\\/')}"}}`], {
          request: { method: 'GET', url: `https://api.test/me?t=${token}` },
          assertionResults: { perThread: [[{ pass: false, label: `Expected data.x to equal 1 — got ${token}` }]], batch: [] },
        }),
      ],
      { session: token, cartId: '01HCART000000' },
      new Set(['session']),
      [],
    )
    expect(threadVariables).toEqual({ session: '[redacted]', cartId: '01HCART000000' })
    expect(steps[0].threads[0].responseBody).toBe('{"data":{"session":"[redacted]"}}')
    expect(steps[0].request?.url).toBe('https://api.test/me?t=[redacted]')
    expect(steps[0].assertionResults?.perThread[0][0].label).toBe('Expected data.x to equal 1 — got [redacted]')
  })

  it('masks credential fields of a JSON response that no rule extracts', () => {
    const { steps } = redactRunForHistory(
      [runStep(['{"user":{"id":7},"access_token":"aaaaaaaaaa","Password":"hunter22"}', 'plain aaaaaaaaaa text'])],
      {},
      new Set(),
      [],
    )
    expect(steps[0].threads[0].responseBody).toBe('{"user":{"id":7},"access_token":"[redacted]","Password":"[redacted]"}')
    expect(steps[0].threads[1].responseBody).toBe('plain [redacted] text')
  })

  it('masks the credentials the steps sent, and leaves short values and bodies without secrets as they were', () => {
    const body = '{"id":12345678901234567890,"name":"x"}'
    const { steps, threadVariables } = redactRunForHistory(
      [runStep([body, null, '{"echo":"Bearer sent-key-123"}'])],
      { authCode: '42' },
      new Set(),
      ['Bearer sent-key-123', 'sent-key-123'],
    )
    // A secret shorter than 6 characters is redacted as a variable, never searched for in bodies.
    expect(threadVariables).toEqual({ authCode: '[redacted]' })
    expect(steps[0].threads[0].responseBody).toBe(body)
    expect(steps[0].threads[1].responseBody).toBeNull()
    expect(steps[0].threads[2].responseBody).toBe('{"echo":"[redacted]"}')
  })

  it("matches a secret however the server escaped it inside a JSON string, re-encoding only that string", () => {
    const { steps } = redactRunForHistory(
      // ASP.NET writes `+` as \u002b; the other literal keeps its own escaping untouched.
      [runStep(['{"refresh_token":"Ab\\u002bcd\\/ef==","note":"a\\/b"}', '{"echo":"x Ab\\u002bcd/ef== y"}'])],
      {},
      new Set(),
      [],
    )
    expect(steps[0].threads[0].responseBody).toBe('{"refresh_token":"[redacted]","note":"a\\/b"}')
    expect(steps[0].threads[1].responseBody).toBe('{"echo":"x [redacted] y"}')
  })

  it('masks camelCase and dashed credential field names too', () => {
    const { steps } = redactRunForHistory(
      [runStep(['{"accessToken":"at-value-1","refreshToken":"rt-value-1","clientSecret":"cs-value-1","Api-Key":"ak-value-1","sessionToken":"st-value-1"}'])],
      {},
      new Set(),
      [],
    )
    expect(steps[0].threads[0].responseBody).toBe(
      '{"accessToken":"[redacted]","refreshToken":"[redacted]","clientSecret":"[redacted]","Api-Key":"[redacted]","sessionToken":"[redacted]"}',
    )
  })

  it('never rewrites a bare JSON number, only string literals holding the secret', () => {
    const { steps } = redactRunForHistory(
      [runStep(['{"user_key":123456,"code":"123456","id":91234567}'])],
      { authPin: '123456' },
      new Set(),
      [],
    )
    expect(steps[0].threads[0].responseBody).toBe('{"user_key":123456,"code":"[redacted]","id":91234567}')
  })

  it("masks a secret's percent-encoded spelling in a request URL", () => {
    const { steps } = redactRunForHistory(
      [runStep([null], { request: { method: 'GET', url: 'https://api.test/me?sig=Ab%2Bcd%2Fef%3D%3D&page=2' } })],
      { authSig: 'Ab+cd/ef==' },
      new Set(),
      [],
    )
    expect(steps[0].request?.url).toBe('https://api.test/me?sig=[redacted]&page=2')
  })

  it('masks a multi-megabyte string literal without overflowing the stack', () => {
    const big = 'x'.repeat(4_000_000)
    const { steps } = redactRunForHistory(
      [runStep([`{"blob":"${big}","token":"tok-123456"}`])],
      {},
      new Set(),
      [],
    )
    expect(steps[0].threads[0].responseBody).toBe(`{"blob":"${big}","token":"[redacted]"}`)
  })

  it('masks credential fields in a body JSON.parse rejects (NDJSON, cut off at the size cap)', () => {
    const { steps } = redactRunForHistory(
      [runStep(['{"id":1,"refreshToken":"rt-line-one"}\n{"id":2,"note":"ok"}', '{"user":{"id":7},"access_token":"cut-at-cap-123","bio":"lorem ip'])],
      {},
      new Set(),
      [],
    )
    expect(steps[0].threads[0].responseBody).toBe('{"id":1,"refreshToken":"[redacted]"}\n{"id":2,"note":"ok"}')
    expect(steps[0].threads[1].responseBody).toBe('{"user":{"id":7},"access_token":"[redacted]","bio":"lorem ip')
  })

  it('reuses unchanged steps from a cache and re-masks them when the secrets change', () => {
    const cache = createRunRedactionCache()
    const first = runStep(['{"note":"sess-value-1"}'])
    const second = { ...runStep(['{"ok":true}']), stepId: 'step-2' }
    const a = redactRunForHistory([first, second], { session: 'sess-value-1' }, new Set(), [], cache)
    const b = redactRunForHistory([first, second], { session: 'sess-value-1' }, new Set(), [], cache)
    expect(b.steps[0]).toBe(a.steps[0])
    expect(a.steps[0].threads[0].responseBody).toBe('{"note":"sess-value-1"}')

    const c = redactRunForHistory([first, second], { session: 'sess-value-1', authToken: 'sess-value-1' }, new Set(), [], cache)
    expect(c.steps[0]).not.toBe(a.steps[0])
    expect(c.steps[0].threads[0].responseBody).toBe('{"note":"[redacted]"}')
  })
})

describe('redactSharedUrl (HIST-MASK-URL-SECRETS)', () => {
  it('masks a Secret value in the path and the query, typed or percent-encoded, longest first', () => {
    expect(redactSharedUrl('https://api.example.com/keys/live-api-key-9?sig=a%2Bb%20secret&q=live-api-key-9-extra', [
      'live-api-key-9',
      'a+b secret',
      'live-api-key-9-extra',
    ])).toBe('https://api.example.com/keys/[redacted]?sig=[redacted]&q=[redacted]')
  })

  it('leaves a value shorter than six characters visible, and a URL with no secrets unchanged', () => {
    expect(redactSharedUrl('https://api.example.com/users/pw1?page=2', ['pw1'])).toBe('https://api.example.com/users/pw1?page=2')
    expect(redactSharedUrl('https://api.example.com/users', [])).toBe('https://api.example.com/users')
  })
})

describe('maskRetypedUrlSegments (HIST-MASK-URL-SECRETS)', () => {
  it('masks by position what a Send put in place of a path segment the recording held as [redacted], however short', () => {
    expect(maskRetypedUrlSegments('https://api.example.com/keys/[redacted]/usage?page=2', 'https://api.example.com/keys/new-key-123/usage?page=3'))
      .toBe('https://api.example.com/keys/[redacted]/usage?page=3')
    expect(maskRetypedUrlSegments('https://api.example.com/pins/[redacted]#top', 'https://api.example.com/pins/1234#top'))
      .toBe('https://api.example.com/pins/[redacted]#top')
  })

  it('leaves the URL as sent for an unmasked recording, an unchanged segment or a path of another length', () => {
    expect(maskRetypedUrlSegments(null, 'https://api.example.com/keys/abc')).toBe('https://api.example.com/keys/abc')
    expect(maskRetypedUrlSegments('https://api.example.com/keys/abc', 'https://api.example.com/keys/def')).toBe('https://api.example.com/keys/def')
    expect(maskRetypedUrlSegments('https://api.example.com/keys/[redacted]', 'https://api.example.com/keys/[redacted]')).toBe('https://api.example.com/keys/[redacted]')
    expect(maskRetypedUrlSegments('https://api.example.com/keys/[redacted]', 'https://api.example.com/keys/new/more')).toBe('https://api.example.com/keys/new/more')
  })
})

describe('redactSharedResponseBody (HIST-MASK)', () => {
  it('masks credential fields and echoed sent credentials, and leaves everything else as received', () => {
    const body = '{"data":{"access_token":"eyJ-live-token","user":"ada"},"echo":"Bearer sent-secret-1","count":42}'
    const masked = redactSharedResponseBody(body, ['Bearer sent-secret-1', 'sent-secret-1'])
    expect(JSON.parse(masked)).toEqual({ data: { access_token: '[redacted]', user: 'ada' }, echo: '[redacted]', count: 42 })
  })

  it('masks a text body that echoes a sent credential, and returns a body with no secret unchanged', () => {
    expect(redactSharedResponseBody('key was abcdef123', ['abcdef123'])).toBe('key was [redacted]')
    expect(redactSharedResponseBody('{"name":"ada","id":7}', [])).toBe('{"name":"ada","id":7}')
  })
})

describe('redactSharedRequestBody (HIST-MASK-REQ)', () => {
  it("masks a JSON body's credential fields whatever their length, and a credential-named variable's value anywhere", () => {
    const body = '{"email":"ada@example.com","password":"pw1","profile":{"note":"key live-api-key-9"},"count":3}'
    const masked = redactSharedRequestBody(body, ['live-api-key-9'])
    expect(JSON.parse(masked!)).toEqual({
      email: 'ada@example.com',
      password: '[redacted]',
      profile: { note: 'key [redacted]' },
      count: 3,
    })
  })

  it('masks nested credential fields and keeps the JSON as sent otherwise', () => {
    const body = '{"auth": {"client_secret": "s3cr3t-value", "clientId": "app"}}'
    expect(redactSharedRequestBody(body, [])).toBe('{"auth": {"client_secret": "[redacted]", "clientId": "app"}}')
  })

  it('masks a form-encoded body by field name and by an encoded secret value', () => {
    const body = 'username=ada&password=pw%201&note=my%20key%20live%2Bkey-9'
    expect(redactSharedRequestBody(body, ['my key live+key-9'])).toBe('username=ada&password=[redacted]&note=[redacted]')
  })

  it("masks a change-password form's fields and other credential-shaped names", () => {
    const body = JSON.stringify({
      current_password: 'old-pw', new_password: 'new-pw', new_password_confirmation: 'new-pw',
      pwd: 'p1', private_key: 'pk', refresh_token: 'rt', authorId: 'u-7', keyword: 'aspirin',
    })
    expect(JSON.parse(redactSharedRequestBody(body, [])!)).toEqual({
      current_password: '[redacted]', new_password: '[redacted]', new_password_confirmation: '[redacted]',
      pwd: '[redacted]', private_key: '[redacted]', refresh_token: '[redacted]', authorId: 'u-7', keyword: 'aspirin',
    })
    expect(redactSharedRequestBody('old_password=a&passwordConfirmation=b&user=ada', [])).toBe('old_password=[redacted]&passwordConfirmation=[redacted]&user=ada')
  })

  it('masks a secret value but never a JSON key that equals it', () => {
    const body = '{"sort":"created_at","rows":[{"created_at":"2026-01-01"}]}'
    expect(redactSharedRequestBody(body, ['created_at'])).toBe('{"sort":"[redacted]","rows":[{"created_at":"2026-01-01"}]}')
  })

  it('returns an empty or null body, and one with nothing secret, unchanged', () => {
    expect(redactSharedRequestBody(null, ['abcdef'])).toBeNull()
    expect(redactSharedRequestBody('', [])).toBe('')
    expect(redactSharedRequestBody('{"name":"ada","password":""}', [])).toBe('{"name":"ada","password":""}')
    expect(redactSharedRequestBody('plain text body', [])).toBe('plain text body')
  })
})

describe('the Secret switch in masking (VAR-SECRET-FLAG)', () => {
  const isSecretKey = buildSecretKeyTest([
    { key: 'pin', is_secret: true },
    { key: 'authorId', is_secret: false },
  ])

  it('masks the value of a variable switched to Secret in a request body, and not one switched off', () => {
    const values: Record<string, string> = { pin: '482913', authorId: 'author-77', password: 'hunter22' }
    const lookup = (key: string) => values[key] ?? null
    expect(secretVariableValues(['{"pin":"{{pin}}","by":"{{authorId}}","password":"{{password}}"}'], lookup, isSecretKey))
      .toEqual(['482913', 'hunter22'])
  })

  it('treats a run variable as secret from the switch, keeps workflow credentials secret, and unmasks only on an explicit off', () => {
    expect(isSecretThreadVariable('pin', new Set(), isSecretKey)).toBe(true)
    expect(isSecretThreadVariable('authorId', new Set(), isSecretKey)).toBe(false)
    expect(isSecretThreadVariable('authorId', new Set(['authorId']), isSecretKey)).toBe(true)
    expect(isSecretThreadVariable('cartId', new Set(), isSecretKey)).toBe(false)
    expect(isSecretThreadVariable('apiToken', new Set(), isSecretKey)).toBe(true)
  })

  it('stores a Secret run variable as [redacted] in the History copy', () => {
    const shared = redactRunForHistory([], { pin: '482913', authorId: 'a-1' }, new Set(), [], undefined, isSecretKey)
    expect(shared.threadVariables).toEqual({ pin: '[redacted]', authorId: 'a-1' })
  })
})

describe('secretVariableValues (HIST-MASK-REQ)', () => {
  it("returns only credential-named variables' resolved values", () => {
    const values: Record<string, string> = { password: 'hunter22', email: 'ada@example.com', apiKey: 'k-123456', token: '' }
    const lookup = (key: string) => values[key] ?? null
    expect(secretVariableValues(['{"email":"{{email}}","password":"{{ password }}"}', 'k={{apiKey}}&t={{token}}&x={{missingSecret}}'], lookup))
      .toEqual(['hunter22', 'k-123456'])
  })
})

describe('restoreMaskedBodyFields (HIST-MASK-REQ)', () => {
  it("takes a masked field back from the endpoint's saved body and keeps the rest of the stored body", () => {
    const stored = { email: 'ada@example.com', password: '[redacted]', extra: { secret: '[redacted]' }, otp: '[redacted]' }
    const source = { email: '{{email}}', password: '{{password}}', extra: { secret: '{{clientSecret}}' } }
    expect(restoreMaskedBodyFields(stored, source)).toEqual({
      email: 'ada@example.com',
      password: '{{password}}',
      extra: { secret: '{{clientSecret}}' },
      otp: '[redacted]',
    })
  })

  it('replaces only the masked leaves of a nested object, keeping its stored siblings', () => {
    const stored = { auth: { user: 'ada', password: '[redacted]', meta: { otp: '[redacted]', device: 'phone' } } }
    const source = { auth: { user: '{{user}}', password: '{{password}}', meta: { otp: '{{otp}}', device: '{{device}}' } } }
    expect(restoreMaskedBodyFields(stored, source)).toEqual({
      auth: { user: 'ada', password: '{{password}}', meta: { otp: '{{otp}}', device: 'phone' } },
    })
  })

  it('returns the stored body itself when there is no saved body or nothing is masked', () => {
    const stored = { password: '[redacted]' }
    expect(restoreMaskedBodyFields(stored, null)).toBe(stored)
    const plain = { name: 'ada' }
    expect(restoreMaskedBodyFields(plain, { name: '{{name}}' })).toBe(plain)
  })
})

describe('maskRetypedBodyFields', () => {
  it('masks, along the same path, each JSON value the recording held as [redacted], keeping the rest', () => {
    expect(maskRetypedBodyFields('{"a":{"pin":"[redacted]"},"b":"x"}', '{"a":{"pin":"12"},"b":"y"}')).toEqual({
      body: '{"a":{"pin":"[redacted]"},"b":"y"}',
      replaced: ['12'],
    })
    expect(maskRetypedBodyFields('[{"pin":"[redacted]"}]', '[{"pin":1234}]')).toEqual({ body: '[{"pin":"[redacted]"}]', replaced: ['1234'] })
  })

  it('masks in place, so big numbers, decimals, duplicate keys and layout stay as sent', () => {
    const sent = '{\n    "pin": "4821",\n  "id": 12345678901234567890, "rate": 1.0, "id": 2\n}'
    expect(maskRetypedBodyFields('{"pin":"[redacted]","id":1,"rate":1}', sent).body).toBe(
      '{\n    "pin": "[redacted]",\n  "id": 12345678901234567890, "rate": 1.0, "id": 2\n}',
    )
  })

  it('masks a form-encoded field by name, and a text body by the text around the placeholder, returning the values typed', () => {
    expect(maskRetypedBodyFields('pin=[redacted]&n=1', 'n=2&pin=4821')).toEqual({ body: 'n=2&pin=[redacted]', replaced: ['4821'] })
    expect(maskRetypedBodyFields('PIN [redacted] end', 'PIN 4821 end')).toEqual({ body: 'PIN [redacted] end', replaced: ['4821'] })
    expect(maskRetypedBodyFields('a [redacted] b [redacted] c', 'a 1 b 2 b c')).toEqual({ body: 'a [redacted] b [redacted] c', replaced: ['1', '2 b'] })
  })

  it('leaves the body as sent when the recording masked nothing or the text no longer lines up', () => {
    expect(maskRetypedBodyFields('{"a":"x"}', '{"a":"4821"}')).toEqual({ body: '{"a":"4821"}', replaced: [] })
    expect(maskRetypedBodyFields('PIN [redacted] end', 'other 4821')).toEqual({ body: 'other 4821', replaced: [] })
    expect(maskRetypedBodyFields('ab[redacted]ab', 'ab')).toEqual({ body: 'ab', replaced: [] })
    expect(maskRetypedBodyFields(null, 'x')).toEqual({ body: 'x', replaced: [] })
  })

  it('never takes a typed null, true or false as a value to look for: a literal is not a secret', () => {
    expect(maskRetypedBodyFields('{"pin":"[redacted]","a":"[redacted]","b":"[redacted]"}', '{"pin":null,"a":true,"b":false}')).toEqual({
      body: '{"pin":"[redacted]","a":"[redacted]","b":"[redacted]"}',
      replaced: [],
    })
    expect(maskRetypedBodyFields('{"pin":"[redacted]"}', '{"pin":"null"}').replaced).toEqual(['null'])
  })

  it('matches a text body that does not fit its recording in linear time, however its pieces repeat', () => {
    const recorded = ['a b ', 'a b ', 'a b ', 'Z', 'a b '].join('[redacted]')
    const sent = 'a b '.repeat(5000)
    const started = performance.now()
    expect(maskRetypedBodyFields(recorded, sent).body).toBe(sent)
    expect(performance.now() - started).toBeLessThan(500)
  })
})

describe('maskEchoedValues', () => {
  it('masks a whole JSON string or number equal to a retyped value, from 3 characters on', () => {
    expect(maskEchoedValues('{"pin":"4821","n":4821,"note":"order 4821","id":48210,"x":"12"}', ['4821', '12'])).toBe(
      '{"pin":"[redacted]","n":"[redacted]","note":"order 4821","id":48210,"x":"12"}',
    )
  })

  it('never masks keys, and leaves a body that is not JSON as it is', () => {
    expect(maskEchoedValues('{"4821":"a"}', ['4821'])).toBe('{"4821":"a"}')
    expect(maskEchoedValues('pin 4821', ['4821'])).toBe('pin 4821')
  })

  it('leaves a whole null, true or false alone even when one is among the values', () => {
    expect(maskEchoedValues('{"a":null,"b":true,"c":false,"d":"null"}', ['null', 'true', 'false'])).toBe(
      '{"a":null,"b":true,"c":false,"d":"null"}',
    )
  })

  it('masks many echoed matches in a big body in one pass, not one copy of the body per match', () => {
    const body = JSON.stringify({ items: Array.from({ length: 20000 }, (_, i) => (i % 2 === 0 ? 'secret-pin-value' : `ordinary-text-value-${i}`)) })
    const started = performance.now()
    const masked = maskEchoedValues(body, ['secret-pin-value'])
    expect(performance.now() - started).toBeLessThan(500)
    expect(masked).not.toContain('secret-pin-value')
    expect(masked.split('[redacted]').length - 1).toBe(10000)
  })
})
