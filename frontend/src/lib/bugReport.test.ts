import { describe, expect, it } from 'vitest'
import { BUG_REPORT_BODY_LINES, buildBugReport } from './bugReport'
import type { ExecutionResponse } from '@/types/execution'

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

  it('keeps a body holding a code fence inside its own block', () => {
    const report = buildBugReport({
      request: { method: 'GET', url: 'https://api.test/md', headers: {}, body: null },
      response: response({ body: '```js\nx\n```' }),
    })
    expect(report).toContain('````\n```js\nx\n```\n````')
  })
})
