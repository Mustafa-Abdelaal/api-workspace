/** A GET with a body sent by the desktop app's main process (electron/httpGet.js). */

export interface DesktopResponse {
  status: number
  statusText: string
  headers: Record<string, string>
  bytes: Uint8Array
}

/** A send the main process could not complete; `reason` says which kind of message it needs. */
export class DesktopSendError extends Error {
  readonly reason: 'connect' | 'certificate' | 'failed'

  constructor(reason: DesktopSendError['reason'], message: string) {
    super(message)
    this.reason = reason
  }
}

let nextId = 0

export async function desktopGet(
  url: string,
  headers: Record<string, string>,
  body: BodyInit,
  signal: AbortSignal,
): Promise<DesktopResponse> {
  const api = window.electronAPI
  if (!api?.sendGetWithBody) throw new DesktopSendError('failed', 'This desktop app cannot send a GET with a body')

  // The browser writes the bytes and the Content-Type (a Form-data boundary, a file's type)
  // exactly as fetch would; only the method differs, because Request refuses a GET body.
  const serialized = new Request('http://localhost', { method: 'POST', headers, body })
  const contentType = serialized.headers.get('content-type')
  const sent = Object.fromEntries(
    Object.entries(headers).filter(([name]) => name.toLowerCase() !== 'content-type'),
  )
  if (contentType) sent['Content-Type'] = contentType
  const bytes = new Uint8Array(await serialized.arrayBuffer())
  signal.throwIfAborted()

  const id = ++nextId
  const abort = () => api.abortGetWithBody?.(id)
  signal.addEventListener('abort', abort, { once: true })
  try {
    const result = await api.sendGetWithBody(id, { url, headers: sent, body: bytes })
    if ('error' in result) throw new DesktopSendError(result.error, result.message)
    return { status: result.status, statusText: result.statusText, headers: result.headers, bytes: result.body }
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
