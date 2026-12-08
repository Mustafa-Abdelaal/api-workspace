// The masking rules exist twice: here, applied before a shared copy is saved, and in the backend's
// `SharedCopyRedactor`, which masked the rows saved before the rules shipped (HIST-MASK B). Both
// suites run the same fixture, so a rule changed on one side fails the other until it matches.
import fixtureText from '../../../backend/tests/Fixtures/shared-copy-redaction.json?raw'
import { authInjectionKeys, type AuthConfig } from '@/lib/authInjector'
import { looksSecretLike, redactSharedRequest, redactSharedResponseHeaders } from '@/lib/headerDedupe'
import type { ImportPlanExample } from '@/lib/importPostman'
import { maskedExamplePayload } from '@/lib/maskImportedExample'
import { redactRunForHistory, redactSharedRequestBody, redactSharedResponseBody } from '@/lib/scenarioRunRedaction'
import type { EndpointAuthType } from '@/types/endpoint'
import type { ScenarioStepRun } from '@/types/scenario'

/** An example under its stored column names, the two JSON bodies as text, as the backend holds one. */
interface StoredExample {
  request_url: string | null
  request_headers: Record<string, string> | null
  request_query_params: Record<string, string> | null
  request_body: string | null
  response_headers: Record<string, string> | null
  response_body: string | null
  response_body_text: string | null
}

const parseBody = (body: string | null) => (body === null ? null : (JSON.parse(body) as Record<string, unknown>))

interface Fixture {
  maskedExamplePayload: { name: string; example: StoredExample; expected: StoredExample }[]
  looksSecretLike: { input: string; expected: boolean }[]
  redactSharedResponseBody: { name: string; body: string; sentValues: string[]; expected: string }[]
  redactSharedRequestBody: { name: string; body: string | null; secretValues: string[]; expected: string | null }[]
  redactSharedResponseHeaders: {
    name: string
    headers: Record<string, string>
    credentialHeaders: string[]
    expected: Record<string, string>
  }[]
  authInjectionKeys: {
    name: string
    authType: EndpointAuthType | null
    authConfig: AuthConfig | null
    projectDefaultAuthType: EndpointAuthType | null
    projectDefaultAuthConfig: AuthConfig | null
    expected: { headers: string[]; query: string[] }
  }[]
  redactSharedRequest: {
    name: string
    request: { url: string; headers: Record<string, string> }
    credentialKeys: { headers: string[]; query: string[] }
    expected: { url: string; headers: Record<string, string> }
  }[]
  redactRunForHistory: {
    name: string
    steps: ScenarioStepRun[]
    threadVariables: Record<string, string>
    secretKeys: string[]
    sentValues: string[]
    expected: { steps: ScenarioStepRun[]; threadVariables: Record<string, string> }
  }[]
}

const fixture = JSON.parse(fixtureText) as Fixture

describe('shared-copy masking matches the backend fixture', () => {
  it.each(fixture.looksSecretLike)('looksSecretLike($input)', ({ input, expected }) => {
    expect(looksSecretLike(input)).toBe(expected)
  })

  it.each(fixture.redactSharedResponseBody)('redactSharedResponseBody: $name', ({ body, sentValues, expected }) => {
    expect(redactSharedResponseBody(body, sentValues)).toBe(expected)
  })

  it.each(fixture.redactSharedRequestBody)('redactSharedRequestBody: $name', ({ body, secretValues, expected }) => {
    expect(redactSharedRequestBody(body, secretValues)).toBe(expected)
  })

  it.each(fixture.redactSharedResponseHeaders)('redactSharedResponseHeaders: $name', ({ headers, credentialHeaders, expected }) => {
    expect(redactSharedResponseHeaders(headers, credentialHeaders)).toEqual(expected)
  })

  it.each(fixture.authInjectionKeys)('authInjectionKeys: $name', ({ authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig, expected }) => {
    expect(authInjectionKeys(authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig)).toEqual(expected)
  })

  it.each(fixture.redactSharedRequest)('redactSharedRequest: $name', ({ request, credentialKeys, expected }) => {
    expect(redactSharedRequest(request, credentialKeys)).toEqual(expected)
  })

  it.each(fixture.maskedExamplePayload)('maskedExamplePayload: $name', ({ example, expected }) => {
    const masked = maskedExamplePayload({
      name: 'Saved',
      statusCode: 200,
      requestMethod: 'GET',
      requestUrl: example.request_url,
      requestHeaders: example.request_headers,
      requestQueryParams: example.request_query_params,
      requestBody: parseBody(example.request_body),
      responseHeaders: example.response_headers,
      responseBody: parseBody(example.response_body),
      responseBodyText: example.response_body_text,
    } as ImportPlanExample)
    expect(masked).toMatchObject({
      ...expected,
      request_body: parseBody(expected.request_body),
      response_body: parseBody(expected.response_body),
    })
  })

  it.each(fixture.redactRunForHistory)('redactRunForHistory: $name', ({ steps, threadVariables, secretKeys, sentValues, expected }) => {
    expect(redactRunForHistory(steps, threadVariables, new Set(secretKeys), sentValues)).toEqual(expected)
  })
})
