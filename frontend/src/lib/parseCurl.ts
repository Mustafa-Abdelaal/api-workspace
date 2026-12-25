import { fileBaseName, newBinaryRow, serializeBinaryBody, serializeMultipartRows } from '@/lib/multipartBody'
import type { MultipartRow } from '@/types/request'

export type ParsedCurlBodyMode = 'raw' | 'form' | 'multipart' | 'binary'
export type ParsedCurlAuthType = 'none' | 'bearer' | 'basic'

export interface ParsedCurlParam {
  key: string
  value: string
  enabled: boolean
}

export interface ParsedCurlAuthConfig {
  token?: string
  username?: string
  password?: string
}

export interface ParsedCurl {
  method: string
  url: string
  /** The URL token exactly as written, query string included (plus any `-G` data-urlencode pairs
   *  appended). `url` has the query cut off; a paste into the address bar keeps this one instead. */
  rawUrl: string
  headers: Record<string, string>
  body: string | null
  bodyMode: ParsedCurlBodyMode
  params: ParsedCurlParam[]
  authType: ParsedCurlAuthType
  authConfig: ParsedCurlAuthConfig | null
  /** The rows of a Form-data body (`bodyMode: 'multipart'`), a File row naming its file; `body` is
   *  then their saved form. `null` for any other body. */
  multipart: MultipartRow[] | null
  /** The Binary row of `--data-binary @file` (`bodyMode: 'binary'`), naming the file; `body` is then its
   *  saved form. `null` for any other body. */
  binary: MultipartRow | null
  /** Parts whose text is read from a file (`-F name=<path`, `--data-urlencode name@path`) — dropped
   *  from the body; the field names are kept so the preview can name what was skipped. A
   *  `--data-binary @file` that can't be the body (`-G`, other data beside it) is listed by file name. */
  skippedFiles: string[]
}

/**
 * Parse a cURL command string into a structured object.
 * Handles the most common flags used in browser DevTools, Postman exports,
 * and API documentation. Unknown flags are silently ignored.
 */
export function parseCurl(input: string): ParsedCurl {
  const tokens = tokenize(normalizeSmartQuotes(input.trim()))

  let method = 'GET'
  let url = ''
  const headers: Record<string, string> = {}
  let body: string | null = null
  let binaryFileName: string | null = null
  let hasExplicitMethod = false
  let basicCredentials: string | null = null
  const urlEncodedParts: string[] = []
  const skippedFiles: string[] = []

  const formParts: Array<{ part: string; literal: boolean }> = []
  let hasGet = false

  let i = 0
  if (tokens[0]?.toLowerCase() === 'curl') i++

  while (i < tokens.length) {
    const tok = tokens[i]

    if (tok === '-X' || tok === '--request') {
      method = tokens[++i] ?? 'GET'
      hasExplicitMethod = true
    } else if (tok === '-H' || tok === '--header') {
      const raw = tokens[++i] ?? ''
      const colon = raw.indexOf(':')
      if (colon !== -1) {
        const key = raw.slice(0, colon).trim()
          headers[key] = raw.slice(colon + 1).trim()
      }
    } else if (
      tok === '-d' ||
      tok === '--data' ||
      tok === '--data-raw' ||
      tok === '--data-ascii' ||
      tok === '--data-binary'
    ) {
      // A later data flag replaces an earlier file body; name the file rather than drop it silently.
      if (binaryFileName !== null) skippedFiles.push(binaryFileName)
      body = tokens[++i] ?? null
      // Only `--data-binary @file` names a file (`@-` is stdin, so it stays text); `-d @file` stays text.
      const fileName = tok === '--data-binary' && body?.startsWith('@') && body !== '@-' ? fileBaseName(body.slice(1)) : ''
      binaryFileName = fileName || null
      if (binaryFileName !== null) body = null
    } else if (tok === '--form' || tok === '-F' || tok === '--form-string') {
      formParts.push({ part: tokens[++i] ?? '', literal: tok === '--form-string' })
    } else if (tok === '--url') {
      url = tokens[++i] ?? ''
    } else if (tok === '-b' || tok === '--cookie') {
      headers['Cookie'] = tokens[++i] ?? ''
    } else if (tok === '-u' || tok === '--user') {
      basicCredentials = tokens[++i] ?? null
    } else if (tok === '-G' || tok === '--get') {
      // -G sends --data as query params; method stays GET
      hasGet = true
      if (!hasExplicitMethod) method = 'GET'
    } else if (tok === '--data-urlencode') {
      urlEncodedParts.push(tokens[++i] ?? '')
    } else if (
      // Value-taking flags we don't use: skip their value so it isn't mistaken for the URL.
      tok === '-o' || tok === '-m' || tok === '--max-time' || tok === '--connect-timeout' ||
      tok === '-A' || tok === '-e' || tok === '-x' || tok === '-w'
    ) {
      i++
    } else if (
      tok === '--compressed' ||
      tok === '-s' || tok === '--silent' ||
      tok === '-L' || tok === '--location' ||
      tok === '-v' || tok === '--verbose'
    ) {
      // silently ignored
    } else if (!tok.startsWith('-') && !url) {
      url = tok
    }

    i++
  }

  // ── Form parts: with a file (`-F name=@path`) or a literal `--form-string` the body is Form-data, every
  // part a row in order; plain `-F` text parts alone become an urlencoded body ──
  const split = formParts.map(({ part, literal }) => (literal ? splitLiteralPart(part) : splitFormPart(part)))
  // `isFile` is read before unquoting, so a quoted `"@handle"` stays text.
  const isUpload = (p: FormPart) => p.isFile && p.value.startsWith('@')
  const isMultipart = split.some((p) => p.literal || isUpload(p))
  const multipartRows: MultipartRow[] = []
  const formBodyPieces: string[] = []
  for (const formPart of split) {
    const { name, value, isFile } = formPart
    if (isUpload(formPart)) {
      multipartRows.push({ id: crypto.randomUUID(), key: name, value: '', enabled: true, kind: 'file', fileName: formFileName(value) })
    } else if (isFile) {
      skippedFiles.push(name)
    } else if (isMultipart) {
      multipartRows.push({ id: crypto.randomUUID(), key: name, value, enabled: true, kind: 'text' })
    } else {
      formBodyPieces.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    }
  }
  if (formBodyPieces.length > 0) body = formBodyPieces.join('&')

  // ── --data-urlencode: body pieces unless -G turned them into query params ──
  let dataUrlencodedBody: string | null = null
  if (!hasGet) {
    const dataPieces: string[] = []
    for (const part of urlEncodedParts) {
      const { name, value, isFile } = splitDataUrlPart(part)
      if (isFile) {
        skippedFiles.push(name)
        continue
      }
      dataPieces.push(name === '' ? encodeURIComponent(value) : `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    }
    if (dataPieces.length > 0) dataUrlencodedBody = dataPieces.join('&')
  }
  if (dataUrlencodedBody) body = body ? `${body}&${dataUrlencodedBody}` : dataUrlencodedBody
  // curl refuses data flags beside form parts, so a Form-data body is the parts alone.
  if (isMultipart) body = serializeMultipartRows(multipartRows)

  // curl refuses a file body beside form parts; a later data flag replaced it (cleared above). With -G curl puts the file in the URL, not the body.
  const binary = binaryFileName !== null && body === null && !isMultipart && !hasGet ? newBinaryRow(binaryFileName) : null
  if (binary) body = serializeBinaryBody([binary])
  else if (binaryFileName !== null) skippedFiles.push(binaryFileName)

  const sentFormBody = formParts.length > 0 || (!hasGet && urlEncodedParts.length > 0)
  if ((sentFormBody || body) && !hasExplicitMethod) {
    method = 'POST'
  }

  // ── Extract params from URL query string ─────────────────────────────────────
  const params: ParsedCurlParam[] = []
  let cleanUrl = url
  // The URL as the user wrote it, query string and all — what a paste keeps.
  let rawUrl = url

  const qIdx = url.indexOf('?')
  if (qIdx !== -1) {
    cleanUrl = url.slice(0, qIdx)
    const qs = url.slice(qIdx + 1).replace(/#.*$/, '') // strip fragment
    for (const pair of qs.split('&')) {
      if (!pair) continue
      const eqIdx = pair.indexOf('=')
      try {
        params.push(
          eqIdx !== -1
            ? { key: decodeURIComponent(pair.slice(0, eqIdx)), value: decodeURIComponent(pair.slice(eqIdx + 1)), enabled: true }
            : { key: decodeURIComponent(pair), value: '', enabled: true },
        )
      } catch {
        params.push(eqIdx !== -1
          ? { key: pair.slice(0, eqIdx), value: pair.slice(eqIdx + 1), enabled: true }
          : { key: pair, value: '', enabled: true })
      }
    }
  }

  // -G --data-urlencode adds query params
  if (hasGet) {
    for (const part of urlEncodedParts) {
      const eqIdx = part.indexOf('=')
      params.push(
        eqIdx !== -1
          ? { key: part.slice(0, eqIdx), value: part.slice(eqIdx + 1), enabled: true }
          : { key: part, value: '', enabled: true },
      )
      // curl sends these in the query string, so the URL as written carries them too.
      const { name, value, isFile } = splitDataUrlPart(part)
      if (isFile) continue
      const pair = name === '' ? encodeURIComponent(value) : `${encodeURIComponent(name)}=${encodeURIComponent(value)}`
      const hash = rawUrl.indexOf('#')
      const head = hash === -1 ? rawUrl : rawUrl.slice(0, hash)
      rawUrl = `${head}${head.includes('?') ? '&' : '?'}${pair}${hash === -1 ? '' : rawUrl.slice(hash)}`
    }
  }

  // ── Derive auth from -u flag or Authorization header ─────────────────────────
  let authType: ParsedCurlAuthType = 'none'
  let authConfig: ParsedCurlAuthConfig | null = null

  if (basicCredentials) {
    const colonIdx = basicCredentials.indexOf(':')
    authType = 'basic'
    authConfig = {
      username: colonIdx !== -1 ? basicCredentials.slice(0, colonIdx) : basicCredentials,
      password: colonIdx !== -1 ? basicCredentials.slice(colonIdx + 1) : '',
    }
  } else {
    const authHeader = headers['Authorization'] ?? headers['authorization']
    if (authHeader) {
      if (authHeader.startsWith('Bearer ')) {
        authType = 'bearer'
        authConfig = { token: authHeader.slice(7) }
      } else if (authHeader.startsWith('Basic ')) {
        authType = 'basic'
        try {
          const decoded = atob(authHeader.slice(6))
          const colonIdx = decoded.indexOf(':')
          authConfig = {
            username: colonIdx !== -1 ? decoded.slice(0, colonIdx) : decoded,
            password: colonIdx !== -1 ? decoded.slice(colonIdx + 1) : '',
          }
        } catch {
          authConfig = {}
        }
      }
    }
  }

  // ── Infer bodyMode: --form flags / a urlencoded --data-urlencode body take precedence over Content-Type ──
  const contentType = (headers['Content-Type'] ?? headers['content-type'] ?? '').toLowerCase()
  const bodyMode: ParsedCurlBodyMode = binary ? 'binary' : isMultipart ? 'multipart'
    : sentFormBody || contentType.includes('application/x-www-form-urlencoded') ? 'form' : 'raw'

  return {
    method: method.toUpperCase(),
    url: cleanUrl,
    rawUrl,
    headers,
    body,
    bodyMode,
    params,
    authType,
    authConfig,
    multipart: isMultipart ? multipartRows : null,
    binary,
    skippedFiles,
  }
}

// Rich-text sources (Notes, Word, some chat clients) auto-convert straight quotes to
// curly ones as the user types/edits — curl itself never emits these, but pasting a
// curl command that was drafted in such an app silently breaks tokenize()'s quote
// tracking, since it only matches literal '/". Normalize before tokenizing.
function normalizeSmartQuotes(input: string): string {
  return input.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
}

/** Strip a text form value's trailing `;type=…` / `;filename=…` parameter (curl's own metadata,
 *  not data) — only for non-file values, which are what get encoded into the body. */
function stripFormValueSuffix(value: string): string {
  const semi = value.indexOf(';')
  if (semi === -1) return value
  const param = value.slice(semi)
  if (/^;type=/.test(param) || /^;filename=/.test(param)) return value.slice(0, semi)
  return value
}

/** Split a `-F`/`--form` part into `{ name, value, isFile }`: the first `=` splits the field name
 *  from its value, one pair of surrounding double quotes is stripped from the value
 *  (`"First edition"` → `First edition`), and a value starting with `@` or `<` is a file part. */
function splitFormPart(part: string): FormPart {
  const eqIdx = part.indexOf('=')
  const name = (eqIdx === -1 ? part : part.slice(0, eqIdx)).trim()
  let value = (eqIdx === -1 ? '' : part.slice(eqIdx + 1)).trim()
  const isFile = value.startsWith('@') || value.startsWith('<')
  if (isFile) return { name, value, isFile, literal: false }
  // A quoted value may be followed by curl's own `;type=…`/`;filename=…`: unquote the quoted part,
  // then strip that suffix from whatever is left.
  const closing = value.lastIndexOf('"')
  if (value.startsWith('"') && closing > 0 && (closing === value.length - 1 || value[closing + 1] === ';')) {
    value = value.slice(1, closing)
  } else {
    value = stripFormValueSuffix(value)
  }
  return { name, value, isFile, literal: false }
}

interface FormPart {
  name: string
  value: string
  /** The value names a file (`@path`, `<path`) rather than being the text sent. */
  isFile: boolean
  /** From `--form-string`: the value is sent exactly as written. */
  literal: boolean
}

function splitLiteralPart(part: string): FormPart {
  const eqIdx = part.indexOf('=')
  const name = (eqIdx === -1 ? part : part.slice(0, eqIdx)).trim()
  return { name, value: eqIdx === -1 ? '' : part.slice(eqIdx + 1), isFile: false, literal: true }
}

/** The file name a `name=@path` part sends: its `;filename=`, else the path's base name. Quotes around
 *  either are removed, and `;type=` is dropped. */
function formFileName(value: string): string {
  const spec = value.slice(1)
  const quoted = /^"((?:\\.|[^"\\])*)"/.exec(spec)
  const path = quoted ? unescapeQuoted(quoted[1]) : spec.split(';')[0]
  const named = /;\s*filename=(?:"((?:\\.|[^"\\])*)"|([^;]*))/.exec(spec.slice(quoted ? quoted[0].length : path.length))
  if (named) return named[1] === undefined ? named[2].trim() : unescapeQuoted(named[1])
  return fileBaseName(path)
}

function unescapeQuoted(text: string): string {
  return text.replace(/\\(["\\])/g, '$1')
}

/** Split a `--data-urlencode` part into `{ name, value, isFile }` — curl's `name=content`,
 *  `=content`, `content` and `name@file` / `@file` shapes. */
function splitDataUrlPart(part: string): { name: string; value: string; isFile: boolean } {
  // Like curl: a `=` makes it `name=content` (an `@` inside the content, e.g. an email, is data);
  // only a part without any `=` can be a file reference (`name@file` or `@file`).
  const eqIdx = part.indexOf('=')
  if (eqIdx !== -1) return { name: part.slice(0, eqIdx), value: part.slice(eqIdx + 1), isFile: false }
  const atIdx = part.indexOf('@')
  if (atIdx !== -1) return { name: atIdx > 0 ? part.slice(0, atIdx) : part.slice(1), value: part, isFile: true }
  return { name: '', value: part, isFile: false }
}

/** Decode a `key=value&key=value` string into pairs — same decoding as the URL query-string parsing above. */
export function parseFormBody(raw: string): { key: string; value: string }[] {
  const pairs: { key: string; value: string }[] = []
  for (const part of raw.split('&')) {
    if (!part) continue
    const eqIdx = part.indexOf('=')
    try {
      pairs.push(
        eqIdx !== -1
          ? { key: decodeURIComponent(part.slice(0, eqIdx)), value: decodeURIComponent(part.slice(eqIdx + 1)) }
          : { key: decodeURIComponent(part), value: '' },
      )
    } catch {
      pairs.push(eqIdx !== -1
        ? { key: part.slice(0, eqIdx), value: part.slice(eqIdx + 1) }
        : { key: part, value: '' })
    }
  }
  return pairs
}

/** Split a shell command string into tokens, respecting single/double quotes and backslash escapes. */
function tokenize(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let inSingle = false
  let inDouble = false
  let i = 0

  while (i < input.length) {
    const ch = input[i]

    if (ch === '\\' && !inSingle) {
      i++
      // Line continuation: backslash followed by newline → skip both
      if (input[i] === '\n' || input[i] === '\r') {
        i++
        continue
      }
      current += input[i] ?? ''
    } else if (ch === "'" && !inDouble) {
      inSingle = !inSingle
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble
    } else if ((ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') && !inSingle && !inDouble) {
      if (current) {
        tokens.push(current)
        current = ''
      }
    } else {
      current += ch
    }

    i++
  }

  if (current) tokens.push(current)
  return tokens
}
