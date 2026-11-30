/**
 * Bytes vs text for a response body. The proxy applies the same rule on the server
 * (ProxyService::isBinaryBody): a body is bytes only when its content type is not a text
 * one and it does not read as clean UTF-8 (no invalid sequence, no NUL). Everything else
 * stays a string exactly as before.
 */

const TEXT_TYPES = new Set([
  'application/json',
  'application/xml',
  'application/javascript',
  'application/ecmascript',
  'application/x-www-form-urlencoded',
  'application/graphql',
  'application/x-ndjson',
  'application/yaml',
])

function isTextContentType(contentType: string | null): boolean {
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase()
  return type.startsWith('text/') || type.endsWith('+json') || type.endsWith('+xml') || TEXT_TYPES.has(type)
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  // Chunked so a multi-megabyte body does not overflow the argument limit of String.fromCharCode.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** The `body` string for a direct send, plus the bytes (base64) only when the body is not text. */
export function decodeDirectBody(bytes: Uint8Array, contentType: string | null): { body: string; bodyBase64?: string } {
  if (isTextContentType(contentType) || bytes.length === 0) {
    return { body: new TextDecoder().decode(bytes) }
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (!text.includes('\0')) return { body: text }
  } catch {
    // Not valid UTF-8: it is bytes.
  }
  return {
    body: `[Binary response, ${bytes.length} bytes]`,
    bodyBase64: bytesToBase64(bytes),
  }
}
