import type { ExecutionRequest } from '@/types/execution'
import { buildCurl } from './buildCurl'

export type SnippetFormat = 'curl' | 'fetch' | 'python'

/** Build a code snippet (cURL, fetch or Python requests) from a resolved ExecutionRequest — the same
 * request Send would fire, so the copied snippet is what actually goes out. `'curl'` delegates to
 * `buildCurl`, where a Binary request's `--data-binary` comes from too. */
export function buildSnippet(request: ExecutionRequest, format: SnippetFormat): string {
  if (format === 'curl') return buildCurl(request)
  if (format === 'fetch') return buildFetch(request)
  return buildPython(request)
}

function buildFetch(request: ExecutionRequest): string {
  const hasMethod = request.method !== 'GET'
  const hasHeaders = Object.keys(request.headers).length > 0
  // fetch throws on GET/HEAD with a body, so a copied snippet must not send one.
  const hasBody = request.body != null && request.body !== '' && request.method !== 'GET' && request.method !== 'HEAD'

  // GET with no headers and no body: curl's default method needs no options object at all.
  if (!hasMethod && !hasHeaders && !hasBody) {
    return `fetch(${JSON.stringify(request.url)})`
  }

  const lines: string[] = [`fetch(${JSON.stringify(request.url)}, {`]
  if (hasMethod) {
    lines.push(`  method: ${JSON.stringify(request.method)},`)
  }
  if (hasHeaders) {
    lines.push('  headers: {')
    for (const [key, value] of Object.entries(request.headers)) {
      lines.push(`    ${JSON.stringify(key)}: ${JSON.stringify(value)},`)
    }
    lines.push('  },')
  }
  if (hasBody) {
    lines.push(`  body: ${JSON.stringify(request.body)},`)
  }
  lines.push('})')
  return lines.join('\n')
}

function buildPython(request: ExecutionRequest): string {
  const hasHeaders = Object.keys(request.headers).length > 0
  const hasBody = request.body != null && request.body !== ''
  const nonAsciiBody = hasBody && request.body!.split('').some((ch) => ch.charCodeAt(0) > 0x7f)

  const lines: string[] = [
    'import requests',
    '',
    `url = ${JSON.stringify(request.url)}`,
  ]
  if (hasHeaders) {
    lines.push('headers = {')
    for (const [key, value] of Object.entries(request.headers)) {
      lines.push(`    ${JSON.stringify(key)}: ${JSON.stringify(value)},`)
    }
    lines.push('}')
  }
  if (hasBody) {
    lines.push(`payload = ${JSON.stringify(request.body)}`)
  }
  lines.push('')

  const method = String(request.method).toUpperCase()
  const call = [`response = requests.request(${JSON.stringify(method)}, url`]
  if (hasHeaders) call.push(', headers=headers')
  if (hasBody) call.push(', ' + (nonAsciiBody ? 'data=payload.encode("utf-8")' : 'data=payload'))
  call.push(')')
  lines.push(call.join(''))
  lines.push('print(response.text)')
  return lines.join('\n')
}
