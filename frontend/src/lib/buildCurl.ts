import type { ExecutionRequest } from '@/types/execution'

/** Build a cURL command string from a resolved ExecutionRequest. */
export function buildCurl(request: ExecutionRequest): string {
  const parts: string[] = ['curl']

  if (request.method !== 'GET') {
    parts.push(`-X ${request.method}`)
  }

  parts.push(shellQuote(request.url))

  for (const [key, value] of Object.entries(request.headers)) {
    parts.push(`-H ${shellQuote(`${key}: ${value}`)}`)
  }

  if (request.body) {
    parts.push(`--data-raw ${shellQuote(request.body)}`)
  }

  const separator = Object.keys(request.headers).length >= 2 ? ' \\\n  ' : ' '
  return parts.join(separator)
}

/** Wrap a string in single quotes, escaping any single quotes inside. */
function shellQuote(s: string): string {
  return `'${s.replace(/'/g, "'\\''")}'`
}
