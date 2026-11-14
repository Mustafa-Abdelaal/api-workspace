/** `.json`, `.html`, `.xml`, `.txt` from the content type, `.bin` when it is anything else or missing. */
export function responseBodyExtension(contentType: string | null): string {
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase()
  if (type === 'application/json' || type.endsWith('+json')) return 'json'
  if (type === 'text/html' || type === 'application/xhtml+xml') return 'html'
  if (type === 'application/xml' || type === 'text/xml' || type.endsWith('+xml')) return 'xml'
  if (type.startsWith('text/')) return 'txt'
  return 'bin'
}

/** The endpoint's name made safe for a file name; `response` when there is none. */
export function responseBodyFileName(endpointName: string | null | undefined, contentType: string | null): string {
  const base = (endpointName ?? '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'response'
  return `${base}.${responseBodyExtension(contentType)}`
}

/** Saves the response body as a file. */
export function downloadResponseBody(body: string, fileName: string, contentType: string | null) {
  const blob = new Blob([body], { type: contentType?.split(';')[0].trim() || 'application/octet-stream' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Revoking synchronously cancels the download in some browsers; give it a second.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
