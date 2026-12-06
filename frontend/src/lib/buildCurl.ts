import type { ExecutionRequest } from '@/types/execution'

/** Build a cURL command string from a resolved ExecutionRequest. */
export function buildCurl(request: ExecutionRequest): string {
  const parts: string[] = ['curl']

  // curl turns a GET with a body flag (`--data-raw`, `--data-binary` or `-F`) into a POST unless told the method.
  if (request.method !== 'GET' || request.body || request.binary || (request.multipart?.length ?? 0) > 0) {
    parts.push(`-X ${request.method}`)
  }

  parts.push(shellQuote(request.url))

  // curl writes a Form-data request's Content-Type itself, with the boundary: one copied here would lack it.
  const headers = Object.entries(request.headers).filter(
    ([key, value]) => !(request.multipart && key.trim().toLowerCase() === 'content-type' && /multipart\//i.test(value)),
  )
  for (const [key, value] of headers) {
    parts.push(`-H ${shellQuote(`${key}: ${value}`)}`)
  }

  // A File part names the file, never a path or its bytes. `--form-string` keeps a Text value that starts
  // with `@` or `<`, or holds a `;`, from being read as curl's own syntax.
  for (const part of request.multipart ?? []) {
    parts.push(part.kind === 'file'
      ? `-F ${shellQuote(`${part.name}=@${formFileSpec(part.fileName)}`)}`
      : `--form-string ${shellQuote(`${part.name}=${part.value}`)}`)
  }

  if (request.body) {
    parts.push(`--data-raw ${shellQuote(request.body)}`)
  }

  // A Binary send names the file; curl reads the `@name` path literally, so the whole thing is quoted.
  if (request.binary?.fileName) {
    parts.push(`--data-binary ${shellQuote('@' + request.binary.fileName)}`)
  }

  const separator = headers.length >= 2 || (request.multipart?.length ?? 0) >= 2 ? ' \\\n  ' : ' '
  return parts.join(separator)
}

/** A file name as `-F name=@…` takes it: quoted when curl would otherwise split it at `;` or `,`. */
function formFileSpec(fileName: string): string {
  return /[;,]|^"/.test(fileName) ? `"${fileName.replace(/["\\]/g, '\\$&')}"` : fileName
}

/** Wrap a string in single quotes, escaping any single quotes inside. */
function shellQuote(s: string): string {
  return `'${s.replace(/'/g, "'\\''")}'`
}
