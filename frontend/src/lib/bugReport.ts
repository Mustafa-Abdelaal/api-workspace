import { buildCurl } from '@/lib/buildCurl'
import {
  REDACTED_HEADER_VALUE,
  normalizeHeaderKey,
  redactSharedRequest,
  redactSharedRequestHeaders,
  redactSharedResponseHeaders,
} from '@/lib/headerDedupe'
import { recordedMultipartBody } from '@/lib/multipartBody'
import { parseResponseCookies } from '@/lib/parseSetCookie'
import {
  credentialFieldValues,
  isRequestCredentialField,
  maskEchoedValues,
  maskRetypedBodyFields,
  maskRetypedUrlSegments,
  redactSharedRequestBody,
  redactSharedResponseBody,
  redactSharedUrl,
  sentCredentialValues,
} from '@/lib/scenarioRunRedaction'
import type { CredentialKeys } from '@/stores/executionStore'
import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'
import type { ScenarioStepRun } from '@/types/scenario'

/** A body longer than this is cut in the report, with a note saying how much is missing. */
export const BUG_REPORT_BODY_LINES = 200

/** A body longer than this is cut by characters too, so a single minified line can't flood the report. */
export const BUG_REPORT_BODY_CHARS = 10_000

export interface BugReportInput {
  /** The request as it was dispatched: masked here, never by the caller. */
  request: ExecutionRequest
  /** `null` when no response arrived (a network failure). */
  response: ExecutionResponse | null
  /** Why there is no response. */
  failure?: string | null
  /** The environment it was sent with; `null` for none, `undefined` when it isn't known (a History recording). */
  environmentName?: string | null
  sentAt?: string | null
  /** The header and query names the Send's auth injected. */
  credentialKeys?: CredentialKeys | null
  /** The values of the Secret variables the Send used. */
  secretValues?: string[]
  /** A History tab's recording: what it held as `[redacted]` is masked again in what the tab sent since. */
  recording?: ExecutionRequest | null
}

/** The `name=value` pairs after a URL's path, in its query or its fragment. */
function urlPairs(url: string): Array<{ name: string; value: string }> {
  const start = url.search(/[?#]/)
  if (start === -1) return []
  const decode = (text: string) => {
    try { return decodeURIComponent(text.replace(/\+/g, ' ')) } catch { return text }
  }
  return [...url.slice(start).matchAll(/[?&#]([^=&?#]+)=([^&#]*)/g)].map((m) => ({ name: decode(m[1]), value: decode(m[2]) }))
}

/** A query parameter that holds a credential by its name, typed into the URL rather than set by the Auth tab. */
function isCredentialParam(name: string): boolean {
  return isRequestCredentialField(name) || /^(key|auth|sig)$|signature$/i.test(name)
}

const USERINFO_RE = /^([a-z][a-z0-9+.-]*:\/\/)([^/?#]*)@/i

/** A URL with its `user:password@` and its credential-named parameters hidden, and the values they held. */
function maskUrlCredentials(url: string, extraQueryNames: string[] = []): { url: string; values: string[] } {
  const pairs = urlPairs(url).filter((p) => isCredentialParam(p.name) || extraQueryNames.includes(p.name))
  const values = pairs.map((p) => p.value)
  const userinfo = url.match(USERINFO_RE)?.[2]
  if (userinfo) values.push(userinfo, userinfo.slice(userinfo.indexOf(':') + 1))
  const masked = redactSharedRequest({ url, headers: {} }, { headers: [], query: [...extraQueryNames, ...pairs.map((p) => p.name)] }).url
  return { url: masked.replace(USERINFO_RE, `$1${REDACTED_HEADER_VALUE}@`), values }
}

/** The credential values a request body carries, whatever its encoding. */
function requestBodyCredentials(request: ExecutionRequest): string[] {
  const parts = (request.multipart ?? []).flatMap((p) => (p.kind === 'text' && isRequestCredentialField(p.name) ? [p.value] : []))
  const body = request.body ?? ''
  const form = /^\s*[[{]/.test(body)
    ? []
    : [...new URLSearchParams(body)].flatMap(([name, value]) => (isRequestCredentialField(name) ? [value] : []))
  return [...parts, ...form, ...credentialFieldValues(body, isRequestCredentialField)]
}

/** Each cookie's own value, so a session id echoed without its `name=` is masked too. */
function cookieValues(headers: Record<string, string>): string[] {
  const sent = Object.entries(headers)
    .filter(([name]) => normalizeHeaderKey(name) === 'cookie')
    .flatMap(([, value]) => value.split(';').map((pair) => pair.slice(pair.indexOf('=') + 1).trim()))
  return [...sent, ...parseResponseCookies(headers).map((cookie) => cookie.value)]
}

/** Indents valid JSON without parsing its values, so long ids, `1.0` and repeated keys stay as they came. */
function indentJson(text: string): string {
  try { JSON.parse(text) } catch { return text }
  let out = ''
  let depth = 0
  const newline = () => `\n${'  '.repeat(depth)}`
  for (const [token] of text.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"|\{\s*\}|\[\s*\]|[{}[\],:]|[^\s{}[\],:"]+/g)) {
    if (token === '{' || token === '[') { depth++; out += token + newline() }
    else if (token === '}' || token === ']') { depth--; out += newline() + token }
    else if (token === ',') out += token + newline()
    else if (token === ':') out += ': '
    else out += token
  }
  return out
}

/** The shown text and the note saying what was cut: the line cap first, then the character cap on what is left. */
function cut(text: string): { text: string; note: string } {
  const lines = text.split('\n')
  const lineHidden = Math.max(0, lines.length - BUG_REPORT_BODY_LINES)
  const shown = lineHidden ? lines.slice(0, BUG_REPORT_BODY_LINES).join('\n') : text
  if (shown.length <= BUG_REPORT_BODY_CHARS) {
    return {
      text: shown,
      note: lineHidden ? `_Body cut after ${BUG_REPORT_BODY_LINES} lines: ${lineHidden} more not shown._` : '',
    }
  }
  // Never end on half an emoji: a high surrogate at the cut is dropped with its partner.
  const cutText = shown.slice(0, BUG_REPORT_BODY_CHARS).replace(/[\uD800-\uDBFF]$/, '')
  return {
    text: cutText,
    note: `_Body cut after ${BUG_REPORT_BODY_CHARS} characters: ${text.length - cutText.length} more not shown._`,
  }
}

/** A code block whose fence is longer than any run of backticks inside it. */
function fenced(text: string, language = ''): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  const fence = '`'.repeat(longest + 1)
  return `${fence}${language}\n${text}\n${fence}`
}

function headerBlock(headers: Record<string, string>): string {
  const lines = Object.entries(headers).map(([name, value]) => `${name}: ${value}`)
  return lines.length ? `Headers:\n\n${fenced(lines.join('\n'))}` : 'Headers: none'
}

function bodyBlock(body: string | null): string {
  if (!body) return 'Body: none'
  const indented = indentJson(body)
  const shown = cut(indented)
  const note = shown.note ? `\n\n${shown.note}` : ''
  return `Body:\n\n${fenced(shown.text, indented !== body || /^\s*[[{]/.test(body) ? 'json' : '')}${note}`
}

/** URL-valued headers (`Location`, `Referer`) get the URL rule too. */
function maskUrlHeaders(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).map(([name, value]) => [
    name,
    /^(location|content-location|referer)$/.test(normalizeHeaderKey(name)) ? maskUrlCredentials(value).url : value,
  ]))
}

function urlPath(url: string): string {
  return url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '').split(/[?#]/)[0] || '/'
}

/** A reply that is `name=value&…` pairs: a step keeps no response headers to say it is form-encoded. */
const FORM_REPLY_RE = /^[\w.%+-]+=[^\s&]*(&[\w.%+-]+=[^\s&]*)*&?$/

export interface StepBugReportInput {
  workflowName: string
  /** The masked copy of the step, never the revealed one: this text leaves Postboy. */
  step: ScenarioStepRun
  threadIndex: number
  /** `null` for none, `undefined` when the run didn't record it. */
  environmentName?: string | null
}

/**
 * One Workflow thread as a bug report (UX-workflow-step-bug-report). A run keeps the request's method
 * and URL and the response body, never headers. On top of the run's own masking, credential-named URL
 * parameters and their echoes are hidden, as in `buildBugReport`.
 */
export function buildStepBugReport({ workflowName, step, threadIndex, environmentName }: StepBugReportInput): string {
  const thread = step.threads.find((t) => t.threadIndex === threadIndex)
  const url = step.request ? maskUrlCredentials(step.request.url) : null
  const rawBody = thread?.responseBody ?? ''
  const secrets = [...(url?.values ?? []), ...credentialFieldValues(rawBody, isRequestCredentialField)]

  let body = redactSharedResponseBody(maskEchoedValues(rawBody, secrets), secrets)
  if (FORM_REPLY_RE.test(body.trim())) body = redactSharedRequestBody(body, secrets) ?? ''

  const noResponse = thread?.responseStatus === 0
  const status = noResponse
    ? ['No response', thread.statusText].filter(Boolean).join(': ')
    : String(thread?.responseStatus ?? 'not recorded')
  const failed = [
    ...(step.assertionResults?.perThread[threadIndex] ?? []),
    ...(step.assertionResults?.batch ?? []),
  ].filter((result) => !result.pass)

  const facts = [
    `- **Workflow:** ${workflowName}`,
    `- **Step:** ${step.label}`,
    `- **Thread:** ${threadIndex + 1} of ${step.threads.length}`,
    `- **Status:** ${status}`,
    `- **Environment:** ${environmentName === undefined ? 'not recorded' : environmentName ?? 'none'}`,
    ...(step.loginName ? [`- **Login:** ${step.loginName}`] : []),
    ...(thread?.firedAtEpochMs ? [`- **Sent at:** ${new Date(thread.firedAtEpochMs).toISOString()}`] : []),
    ...(thread?.durationMs != null ? [`- **Response time:** ${thread.durationMs} ms`] : []),
    `- **Method:** ${step.request?.method ?? 'not recorded'}`,
    `- **URL:** ${url?.url ?? 'not recorded'}`,
  ]

  // The last pass: nothing known to be a credential survives anywhere in the text.
  return redactSharedUrl([
    `## ${step.request && url ? `${step.request.method} ${urlPath(url.url)}` : step.label}: ${status}`,
    facts.join('\n'),
    ...(failed.length ? ['### Failed rules', failed.map((result) => `- ${result.label}`).join('\n')] : []),
    '### Request',
    'Headers not recorded. Body not recorded.',
    '### Response',
    ...(noResponse ? ['No response arrived.'] : ['Headers not recorded.', bodyBlock(body)]),
    `_Credentials show as ${REDACTED_HEADER_VALUE}._`,
  ].join('\n\n'), secrets) + '\n'
}

/**
 * The Markdown a member pastes into a chat or a ticket (UX-copy-bug-report): method and path, status,
 * environment, time, URL, request, response and a cURL command. Credentials are hidden as the shared
 * History hides them; because this text leaves Postboy, credential-named URL parameters and every echo
 * of a credential are hidden too. Other data in the bodies stays.
 */
export function buildBugReport(input: BugReportInput): string {
  const { request, response, recording } = input
  const keys = input.credentialKeys ?? { headers: [], query: [] }

  const recordedText = recording?.multipart ? recordedMultipartBody(recording.multipart) : recording?.body ?? null
  const sentText = request.multipart ? recordedMultipartBody(request.multipart) : request.body
  const retyped = maskRetypedBodyFields(recordedText, sentText)

  const url = maskUrlCredentials(request.url, keys.query)
  // Everything known to be a credential: masked wherever the report would otherwise repeat it.
  const secrets = [
    ...(input.secretValues ?? []),
    ...retyped.replaced,
    ...sentCredentialValues(request, keys),
    ...url.values,
    ...requestBodyCredentials(request),
    ...cookieValues(request.headers),
    ...(response ? cookieValues(response.headers) : []),
  ]
  const mask = (text: string) => redactSharedUrl(text, secrets)

  const sentUrl = mask(maskRetypedUrlSegments(recording?.url ?? null, url.url))
  const headers = maskUrlHeaders(redactSharedRequestHeaders(request.headers, keys.headers))
  const safeHeaders = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, mask(value)]))
  const redactedBody = redactSharedRequestBody(request.multipart ? null : retyped.body, secrets)
  const body = redactedBody === null ? null : mask(redactedBody)
  const multipart = request.multipart?.map((part) => (part.kind === 'file'
    ? part
    : { ...part, value: part.value && isRequestCredentialField(part.name) ? REDACTED_HEADER_VALUE : mask(part.value) }))
  const safeRequest: ExecutionRequest = {
    method: request.method,
    url: sentUrl,
    headers: safeHeaders,
    body,
    ...(multipart ? { multipart } : {}),
    ...(request.binary ? { binary: request.binary } : {}),
  }

  // File and Binary bodies are named, never read.
  const requestBody = multipart
    ? bodyBlock(multipart.map((p) => (p.kind === 'file' ? `${p.name}: (file) ${p.fileName}` : `${p.name}: ${p.value}`)).join('\n'))
    : request.binary
      ? `Body: file ${request.binary.fileName}`
      : bodyBlock(body)

  const path = urlPath(sentUrl)
  const status = response
    ? `${response.status} ${response.statusText}`.trim()
    : 'No response'

  let responseSection = `No response arrived${input.failure ? `: ${mask(input.failure.split(request.url).join(sentUrl))}` : '.'}`
  if (response) {
    const responseHeaders = maskUrlHeaders(redactSharedResponseHeaders(response.headers, keys.headers))
    let responseBody = redactSharedResponseBody(maskEchoedValues(response.body, secrets), secrets)
    // A form-encoded token reply has no JSON fields for the rule above to find.
    const formEncoded = Object.entries(response.headers).some(
      ([name, value]) => normalizeHeaderKey(name) === 'content-type' && value.includes('x-www-form-urlencoded'),
    )
    if (formEncoded) responseBody = redactSharedRequestBody(responseBody, secrets) ?? ''
    responseSection = `${headerBlock(responseHeaders)}\n\n${bodyBlock(mask(responseBody))}`
  }

  // The cURL command carries the cut body and cut Form-data text values, never the whole command:
  // cutting the command itself would break its quoting.
  const curlBody = safeRequest.body ? cut(safeRequest.body) : null
  let curlCut = Boolean(curlBody?.note)
  const curlMultipart = safeRequest.multipart?.map((part) => {
    if (part.kind === 'file') return part
    const value = cut(part.value)
    if (value.note) curlCut = true
    return { ...part, value: value.text }
  })
  const curl = buildCurl({
    ...safeRequest,
    ...(curlBody ? { body: curlBody.text } : {}),
    ...(curlMultipart ? { multipart: curlMultipart } : {}),
  })
  const curlNote = curlCut ? '\n\n_The body in this command is cut too._' : ''

  const environment = input.environmentName === undefined ? 'not recorded' : input.environmentName ?? 'none'
  const facts = [
    `- **Status:** ${status}`,
    `- **Environment:** ${environment}`,
    ...(input.sentAt ? [`- **Sent at:** ${input.sentAt}`] : []),
    ...(response ? [`- **Response time:** ${response.durationMs} ms`] : []),
    `- **URL:** ${sentUrl}`,
  ]

  // The last pass: nothing known to be a credential survives anywhere in the text.
  return mask([
    `## ${request.method} ${path}: ${status}`,
    facts.join('\n'),
    '### Request',
    headerBlock(safeHeaders),
    requestBody,
    '### Response',
    responseSection,
    '### cURL',
    `${fenced(curl, 'bash')}${curlNote}`,
    `_Credentials show as ${REDACTED_HEADER_VALUE}._`,
  ].join('\n\n')) + '\n'
}
