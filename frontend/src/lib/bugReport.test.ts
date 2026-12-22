import { describe, expect, it } from 'vitest'
import { BUG_REPORT_BODY_LINES, buildBugReport, buildStepBugReport } from './bugReport'
import type { ExecutionResponse } from '@/types/execution'
import type { ScenarioStepRun, ScenarioThreadResult } from '@/types/scenario'

function stepWith(thread: Partial<ScenarioThreadResult>, url = 'https://api.test/redeem'): ScenarioStepRun {
  return {
    stepId: 'step-1',
    label: 'Redeem',
    blocking: true,
    loginName: 'Buyer',
    request: { method: 'POST', url },
    threads: [{ threadIndex: 0, status: 'error', responseStatus: 409, durationMs: 12, responseBody: null, firedAtMs: 1, ...thread }],
    assertionResults: { perThread: [[{ pass: false, label: 'status is 200' }]], batch: [{ pass: false, label: 'exactly one succeeds' }] },
  }
}

describe('buildStepBugReport', () => {
  const report = (step: ScenarioStepRun) => buildStepBugReport({ workflowName: 'Checkout', step, threadIndex: 0, environmentName: null })

  it('hides a URL token and its echo in the body, and lists the failed rules', () => {
    const text = report(stepWith({ responseBody: '{"echo":"abc123secret"}' }, 'https://api.test/redeem?access_token=abc123secret'))

    expect(text).not.toContain('abc123secret')
    expect(text).toContain('## POST /redeem: 409')
    expect(text).toContain('**Login:** Buyer')
    expect(text).toContain('**Environment:** none')
    expect(text).toContain('- status is 200\n- exactly one succeeds')
    expect(text).toContain('Headers not recorded')
  })

  it('hides the values of a form-encoded token reply', () => {
    for (const tail of ['', '\n', '&']) {
      expect(report(stepWith({ responseBody: `access_token=abc123secret&token_type=bearer${tail}` }))).not.toContain('abc123secret')
    }
  })

  it('says No response with the reason for a status-0 thread', () => {
    const text = report(stepWith({ responseStatus: 0, statusText: 'Request cancelled', responseBody: '' }))

    expect(text).toContain('**Status:** No response: Request cancelled')
    expect(text).toContain('No response arrived.')
  })

  it('cuts a long body', () => {
    const body = Array.from({ length: BUG_REPORT_BODY_LINES + 5 }, (_, i) => `line ${i}`).join('\n')

    expect(report(stepWith({ responseBody: body }))).toContain('5 more not shown')
  })
})

const response = (over: Partial<ExecutionResponse> = {}): ExecutionResponse => ({
  status: 500,
  statusText: 'Internal Server Error',
  headers: { 'content-type': 'application/json' },
  body: '{"message":"boom"}',
  durationMs: 123,
  ...over,
})

function expectNone(report: string, values: string[]) {
  for (const value of values) {
    expect(report).not.toContain(value)
    expect(report).not.toContain(encodeURIComponent(value))
  }
}

describe('buildBugReport', () => {
  it('lays out method, path, status, environment, time, URL, request, response and cURL', () => {
    const report = buildBugReport({
      request: { method: 'POST', url: 'https://api.test/users/42?page=2', headers: { Accept: 'application/json' }, body: '{"name":"Ada"}' },
      response: response(),
      environmentName: 'Staging',
      sentAt: '2026-12-08T10:00:00.000Z',
    })

    expect(report).toContain('## POST /users/42: 500 Internal Server Error')
    expect(report).toContain('- **Environment:** Staging')
    expect(report).toContain('- **Sent at:** 2026-12-08T10:00:00.000Z')
    expect(report).toContain('- **Response time:** 123 ms')
    expect(report).toContain('- **URL:** https://api.test/users/42?page=2')
    expect(report).toContain('Accept: application/json')
    expect(report).toContain('"name": "Ada"')
    expect(report).toContain('"message": "boom"')
    expect(report).toContain("curl -X POST 'https://api.test/users/42?page=2'")
  })

  it('holds no credential value anywhere: headers, URL, bodies, echoes and the cURL command', () => {
    const secrets = [
      'bearer-token-1111', 'api-key-header-2222', 'session-cookie-3333', 'query-api-key-4444', 'typed-token-5555',
      'userinfo-pass-6666', 'body-password-7777', 'returned-access-8888', 'set-cookie-9999', 'header-secret-var-aaaa',
      'url-secret-var-bbbb', 'redirect-token-cccc', 'auth-query-key-dddd',
    ]
    const report = buildBugReport({
      request: {
        method: 'POST',
        url: 'https://ada:userinfo-pass-6666@api.test/t/url-secret-var-bbbb?api_key=query-api-key-4444&k=auth-query-key-dddd#access_token=typed-token-5555',
        headers: {
          Authorization: 'Bearer bearer-token-1111',
          'X-API-Key': 'api-key-header-2222',
          Cookie: 'sid=session-cookie-3333; theme=dark',
          'X-Tenant': 'header-secret-var-aaaa',
        },
        body: '{"email":"ada@test.dev","password":"body-password-7777"}',
      },
      response: response({
        headers: {
          'Set-Cookie': 'sid=set-cookie-9999; Path=/; HttpOnly',
          Location: 'https://api.test/cb?token=redirect-token-cccc',
        },
        body: JSON.stringify({
          access_token: 'returned-access-8888',
          echo: [
            'Bearer bearer-token-1111', 'api-key-header-2222', 'session-cookie-3333', 'query-api-key-4444', 'typed-token-5555',
            'userinfo-pass-6666', 'body-password-7777', 'set-cookie-9999', 'header-secret-var-aaaa', 'url-secret-var-bbbb',
            'auth-query-key-dddd',
          ],
        }),
      }),
      credentialKeys: { headers: [], query: ['k'] },
      secretValues: ['header-secret-var-aaaa', 'url-secret-var-bbbb'],
    })

    expectNone(report, secrets)
    expect(report).toContain('Authorization: [redacted]')
    expect(report).toContain('"email": "ada@test.dev"')
  })

  it('hides a short password where it stands and where the response repeats it', () => {
    const report = buildBugReport({
      request: { method: 'POST', url: 'https://api.test/login', headers: {}, body: 'user=ada&password=x7q2' },
      response: response({ headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'access_token=form-token-1234&ok=1' }),
    })
    expectNone(report, ['x7q2', 'form-token-1234'])
    expect(report).toContain('ok=1')
  })

  it('says there is no response after a network failure, with the URL in the reason masked', () => {
    const report = buildBugReport({
      request: { method: 'GET', url: 'https://api.test/a?token=lost-token-1234', headers: {}, body: null },
      response: null,
      failure: 'Could not connect to https://api.test/a?token=lost-token-1234',
      environmentName: null,
    })
    expect(report).toContain('## GET /a: No response')
    expect(report).toContain('- **Environment:** none')
    expect(report).toContain('No response arrived: Could not connect to https://api.test/a?token=[redacted]')
    expect(report).not.toContain('Response time')
    expectNone(report, ['lost-token-1234'])
  })

  it('names the files of Form-data and Binary bodies and hides a password part', () => {
    const form = buildBugReport({
      request: {
        method: 'POST',
        url: 'https://api.test/upload',
        headers: {},
        body: null,
        multipart: [
          { name: 'password', kind: 'text', value: 'part-secret-1234' },
          { name: 'avatar', kind: 'file', fileId: 'f1', fileName: 'photo.png', size: 10 },
        ],
      },
      response: response(),
    })
    expect(form).toContain('avatar: (file) photo.png')
    expect(form).toContain("-F 'avatar=@photo.png'")
    expectNone(form, ['part-secret-1234'])

    const binary = buildBugReport({
      request: { method: 'PUT', url: 'https://api.test/upload', headers: {}, body: null, binary: { fileId: 'f2', fileName: 'dump.bin', size: 5 } },
      response: response(),
    })
    expect(binary).toContain('Body: file dump.bin')
    expect(binary).toContain("--data-binary '@dump.bin'")
  })

  it('masks again what a History recording held as [redacted] and the user typed back', () => {
    const recording = { method: 'POST', url: 'https://api.test/k/[redacted]', headers: {}, body: '{"pin":"[redacted]"}' }
    const report = buildBugReport({
      request: { ...recording, url: 'https://api.test/k/typed-path-1234', body: '{"pin":"4821"}' },
      response: response({ body: '{"pin":"4821"}' }),
      recording,
    })
    expectNone(report, ['typed-path-1234', '4821'])
    expect(report).toContain('- **Environment:** not recorded')
  })

  it(`cuts a body after ${BUG_REPORT_BODY_LINES} lines with a note, and keeps long numbers exact`, () => {
    const items = Array.from({ length: 300 }, (_, i) => i)
    const report = buildBugReport({
      request: { method: 'GET', url: 'https://api.test/list', headers: {}, body: null },
      response: response({ body: `{"id":9007199254740993,"items":${JSON.stringify(items)}}` }),
    })
    expect(report).toContain('"id": 9007199254740993')
    expect(report).toContain('_Body cut after 200 lines: 105 more not shown._')
    expect(report).not.toContain('    299')
  })

  it('cuts a one-line body by characters', () => {
    const report = buildBugReport({
      request: { method: 'GET', url: 'https://api.test/blob', headers: {}, body: null },
      response: response({ body: 'x'.repeat(25_000) }),
    })
    expect(report).toContain('x'.repeat(10_000))
    expect(report).not.toContain('x'.repeat(10_001))
    expect(report).toContain('_Body cut after 10000 characters: 15000 more not shown._')
  })

  it('cuts a minified request body in the cURL command too', () => {
    const report = buildBugReport({
      request: { method: 'POST', url: 'https://api.test/blob', headers: {}, body: `{"blob":"${'y'.repeat(25_000)}"}` },
      response: response(),
    })
    expect(report).not.toContain('y'.repeat(10_001))
    expect(report).toContain('_The body in this command is cut too._')
  })

  it('cuts a long Form-data text value in the body and the cURL command', () => {
    const report = buildBugReport({
      request: {
        method: 'POST',
        url: 'https://api.test/upload',
        headers: {},
        body: null,
        multipart: [
          { name: 'note', kind: 'text', value: 'z'.repeat(25_000) },
          { name: 'avatar', kind: 'file', fileId: 'f1', fileName: 'photo.png', size: 10 },
        ],
      },
      response: response(),
    })
    expect(report).not.toContain('z'.repeat(10_001))
    expect(report).toContain('_The body in this command is cut too._')
    expect(report).toContain("-F 'avatar=@photo.png'")
  })

  it('keeps a body of exactly 10000 characters whole', () => {
    const body = 'q'.repeat(10_000)
    const report = buildBugReport({
      request: { method: 'GET', url: 'https://api.test/exact', headers: {}, body: null },
      response: response({ body }),
    })
    expect(report).toContain(body)
    expect(report).not.toContain('_Body cut after')

    const over = buildBugReport({
      request: { method: 'GET', url: 'https://api.test/over', headers: {}, body: null },
      response: response({ body: `${body}r` }),
    })
    expect(over).not.toContain(`${body}r`)
    expect(over).toContain('_Body cut after 10000 characters: 1 more not shown._')
  })

  it('leaks no part of a secret that straddles the character cap', () => {
    const report = buildBugReport({
      request: { method: 'GET', url: 'https://api.test/secret', headers: {}, body: null },
      response: response({ body: 'a'.repeat(9_995) + 'straddle-secret-1234' + 'b'.repeat(100) }),
      secretValues: ['straddle-secret-1234'],
    })
    expect(report).not.toContain('strad')
  })

  it('masks a percent-encoded credential before the character cut', () => {
    const secret = 'abcd%2Fefgh%2Bijkl'
    const echoed = buildBugReport({
      request: { method: 'GET', url: `https://api.test/a?api_key=${secret}`, headers: {}, body: null },
      response: response({ body: 'a'.repeat(9_985) + secret + 'b'.repeat(100) }),
    })
    expect(echoed).not.toContain('abcd')

    const sent = buildBugReport({
      request: { method: 'POST', url: `https://api.test/a?api_key=${secret}`, headers: {}, body: 'q'.repeat(9_985) + secret + 'r'.repeat(100) },
      response: response(),
    })
    expect(sent).not.toContain('abcd')
  })

  it('does not end a character cut on half an emoji', () => {
    const report = buildBugReport({
      request: { method: 'GET', url: 'https://api.test/emoji', headers: {}, body: null },
      response: response({ body: 'a'.repeat(9_999) + '😀' + 'b'.repeat(100) }),
    })
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(report)).toBe(false)
    expect(report).not.toContain('😀')
    expect(report).toContain('a'.repeat(9_999))
    expect(report).toContain('_Body cut after 10000 characters: 102 more not shown._')
  })

  it('keeps a body holding a code fence inside its own block', () => {
    const report = buildBugReport({
      request: { method: 'GET', url: 'https://api.test/md', headers: {}, body: null },
      response: response({ body: '```js\nx\n```' }),
    })
    expect(report).toContain('````\n```js\nx\n```\n````')
  })
})
