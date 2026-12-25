import type { FormBodyRow, MultipartRow } from '@/types/request'
import type { ExecutionFile, ExecutionPart, ExecutionRequest } from '@/types/execution'
import { REDACTED_HEADER_VALUE, normalizeHeaderKey } from '@/lib/headerDedupe'
import { isRequestCredentialField } from '@/lib/scenarioRunRedaction'
import { getPickedFile } from '@/lib/multipartFiles'
import { formRowText } from '@/lib/serializeBody'

/** What a Form-data body is saved as: one JSON list of its keyed rows. A File row keeps its key and the
 * name of the file last picked, never the file (`lib/multipartFiles.ts`). */
interface SavedPart {
  key: string
  type: 'text' | 'file'
  value?: string
  file_name?: string
  enabled: boolean
}

/** A new, empty row of the given kind. */
export function newMultipartRow(kind: 'text' | 'file'): MultipartRow {
  return { id: crypto.randomUUID(), key: '', value: '', enabled: true, kind }
}

/** The keyed Fields rows as Form-data Text rows (a typed value as its text), so switching to Form-data
 * keeps the fields. */
export function textRowsFromFormRows(rows: FormBodyRow[]): MultipartRow[] {
  return rows
    .filter((r) => r.key.trim())
    .map((r) => ({ id: crypto.randomUUID(), key: r.key, value: formRowText(r), enabled: r.enabled, kind: 'text' as const }))
}

/** The name a File row shows for a path from another tool: the part after the last slash or backslash. */
export function fileBaseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? ''
}

/** A pasted Form-data body's rows written over a tab's: a File row whose key and file name match one the
 * tab already has keeps its id, so the file picked for it stays picked. The Binary row stays beside them. */
export function replaceMultipartRows(current: MultipartRow[], next: MultipartRow[]): MultipartRow[] {
  const spare = current.filter((r) => r.kind === 'file')
  const rows = next.map((row) => {
    if (row.kind !== 'file') return row
    const at = spare.findIndex((r) => r.key === row.key && (r.fileName ?? '') === (row.fileName ?? ''))
    if (at === -1) return row
    const [kept] = spare.splice(at, 1)
    return { ...row, id: kept.id, fileSize: kept.fileSize }
  })
  return [...rows, ...current.filter((r) => r.kind === 'binary')]
}

/** Rows as the parts of a send that interpolates nothing (cURL import's Run Only). */
export function multipartParts(rows: MultipartRow[]): ExecutionPart[] {
  return sentMultipartRows(rows).map((r): ExecutionPart => {
    if (r.kind !== 'file') return { name: r.key, kind: 'text', value: r.value }
    const file = getPickedFile(r.id)
    return { name: r.key, kind: 'file', fileId: r.id, fileName: file?.name ?? r.fileName ?? '', size: file?.size ?? r.fileSize ?? 0 }
  })
}

/** A recorded send's parts as Form-data rows: Text rows with their values, File rows with the file name and
 * no file ("Choose the file again"); a file still picked this session is found by its id. */
export function partsToMultipartRows(parts: ExecutionPart[]): MultipartRow[] {
  return parts.map((p): MultipartRow => (p.kind === 'file'
    ? { id: p.fileId, key: p.name, value: '', enabled: true, kind: 'file', fileName: p.fileName, fileSize: p.size }
    : { id: crypto.randomUUID(), key: p.name, value: p.value, enabled: true, kind: 'text' }))
}

/** The rows a Send uses: enabled and keyed. */
export function sentMultipartRows(rows: MultipartRow[]): MultipartRow[] {
  return rows.filter((r) => r.enabled && r.key.trim())
}

/** The saved body of a Form-data request: JSON of its keyed rows, or `''` when none has a key. */
export function serializeMultipartRows(rows: MultipartRow[]): string {
  const keyed = rows.filter((r) => r.key.trim())
  if (keyed.length === 0) return ''
  const parts: SavedPart[] = keyed.map((r) => (r.kind === 'file'
    ? { key: r.key, type: 'file', file_name: r.fileName ?? '', enabled: r.enabled }
    : { key: r.key, type: 'text', value: r.value, enabled: r.enabled }))
  return JSON.stringify(parts)
}

/** A Form-data tab's Text rows as Urlencoded rows: the same key, value and on/off state. A File row is
 * left out (a file cannot travel in an urlencoded body), and so is a row with no key. */
export function textRowsAsUrlencodedRows(rows: MultipartRow[]): FormBodyRow[] {
  return rows
    .filter((r) => r.kind === 'text' && r.key.trim())
    .map((r) => ({ id: crypto.randomUUID(), key: r.key, value: r.value, enabled: r.enabled }))
}

/** What History records of a Form-data send: a JSON list of its parts. A Text part keeps its value (a
 * credential-named part's is masked here, the rest goes through `redactSharedRequestBody`); a File part
 * keeps its name and size, never the bytes. `null` when the send had no parts. */
export function recordedMultipartBody(parts: ExecutionPart[] | undefined): string | null {
  if (!parts || parts.length === 0) return null
  return JSON.stringify(parts.map((p) => (p.kind === 'file'
    ? { key: p.name, type: 'file', file_name: p.fileName, size: p.size }
    : { key: p.name, type: 'text', value: p.value && isRequestCredentialField(p.name) ? REDACTED_HEADER_VALUE : p.value })))
}

/** The parts of a recorded Form-data body (`recordedMultipartBody`), or `null` when the text isn't one: a
 * non-empty JSON list whose every item has a string key and the type `text` or `file` (a file also a string
 * `file_name` and a numeric `size`). A file part gets a fresh `fileId`, as the file is long gone. */
export function parseRecordedMultipart(body: string | null | undefined): ExecutionPart[] | null {
  if (!body?.trim()) return null
  let parsed: unknown
  try { parsed = JSON.parse(body) } catch { return null }
  if (!Array.isArray(parsed) || parsed.length === 0) return null
  const parts: ExecutionPart[] = []
  for (const item of parsed as unknown[]) {
    if (item === null || typeof item !== 'object') return null
    const { key, type, value, file_name: fileName, size } = item as Record<string, unknown>
    if (typeof key !== 'string') return null
    if (type === 'text') parts.push({ name: key, kind: 'text', value: typeof value === 'string' ? value : '' })
    else if (type === 'file' && typeof fileName === 'string' && typeof size === 'number') {
      parts.push({ name: key, kind: 'file', fileId: crypto.randomUUID(), fileName, size })
    } else return null
  }
  return parts
}

/** The rows of a saved Form-data body, or `null` when the text isn't one (empty, not JSON, not a list). */
export function parseMultipartRows(body: string | null | undefined): MultipartRow[] | null {
  if (!body?.trim()) return null
  try {
    const parsed: unknown = JSON.parse(body)
    if (!Array.isArray(parsed)) return null
    return parsed.flatMap((part): MultipartRow[] => {
      if (part === null || typeof part !== 'object' || typeof (part as SavedPart).key !== 'string') return []
      const { key, type, value, file_name: fileName, enabled } = part as SavedPart
      const row: MultipartRow = { id: crypto.randomUUID(), key, value: '', enabled: enabled !== false, kind: type === 'file' ? 'file' : 'text' }
      if (row.kind === 'file') row.fileName = fileName ?? ''
      else row.value = value ?? ''
      return [row]
    })
  } catch {
    return null
  }
}

/** The keys of the enabled File rows that have no file picked in this session. */
export function filesToChooseAgain(rows: MultipartRow[]): string[] {
  return sentMultipartRows(rows).filter((r) => r.kind === 'file' && !getPickedFile(r.id)).map((r) => r.key)
}

/** The message a Send is refused with while the Binary body has no file. */
export const CHOOSE_BINARY_FILE_MESSAGE = 'Choose a file for the Binary body before sending'

/** The message a Send is refused with while a File row has no file. */
export function chooseFileMessage(keys: string[]): string {
  return `Choose the file again before sending: ${keys.join(', ')}`
}

/** The Binary body's row among a tab's rows (it has no key, so the Form-data functions above skip it). */
export function binaryRowOf(rows: MultipartRow[]): MultipartRow | undefined {
  return rows.find((r) => r.kind === 'binary')
}

export function newBinaryRow(fileName = ''): MultipartRow {
  return { id: crypto.randomUUID(), key: '', value: '', enabled: true, kind: 'binary', fileName }
}

/** The saved body of a Binary request: the file's name only, or `''` before a file was chosen. */
export function serializeBinaryBody(rows: MultipartRow[]): string {
  const fileName = binaryRowOf(rows)?.fileName
  return fileName ? JSON.stringify({ file_name: fileName }) : ''
}

/** The row of a saved Binary body; a text that names no file gives an empty row. */
export function parseBinaryBody(body: string | null | undefined): MultipartRow {
  try {
    const name = (JSON.parse(body ?? '') as { file_name?: unknown } | null)?.file_name
    return newBinaryRow(typeof name === 'string' ? name : '')
  } catch {
    return newBinaryRow()
  }
}

/** The Content-Type a Binary send goes out with: the request's own enabled header (the last one wins, as on
 * the wire), else the picked file's type; `''` with neither. A project default Content-Type never counts. */
export function binaryContentType(file: File | null | undefined, requestHeaders: Array<{ key: string; value: string }>): string {
  const header = [...requestHeaders].reverse().find((h) => normalizeHeaderKey(h.key) === 'content-type')
  if (header) return header.value
  return file ? file.type || 'application/octet-stream' : ''
}

/** What History records of a Binary send: the file's name and size, never the bytes. */
export function recordedBinaryBody({ fileName, size }: ExecutionFile): string {
  return JSON.stringify({ type: 'file', file_name: fileName, size })
}

/** The file of a recorded Binary body (`recordedBinaryBody`), or `null` when the text isn't one: exactly the keys
 * `type` (`file`), `file_name` (a string) and `size` (a number). The file gets a fresh `fileId`, as it is long gone. */
export function parseRecordedBinary(body: string | null | undefined): ExecutionFile | null {
  if (!body?.trim()) return null
  let parsed: unknown
  try { parsed = JSON.parse(body) } catch { return null }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length !== 3 || !keys.includes('type') || !keys.includes('file_name') || !keys.includes('size')) return null
  if (record.type !== 'file' || typeof record.file_name !== 'string' || typeof record.size !== 'number') return null
  return { fileId: crypto.randomUUID(), fileName: record.file_name, size: record.size }
}

/** The files a request sends, Form-data or Binary. */
export function requestFiles(request: ExecutionRequest): Array<ExecutionFile & { label: string }> {
  if (request.binary) return [{ ...request.binary, label: request.binary.fileName }]
  return (request.multipart ?? []).flatMap((p) => (p.kind === 'file' ? [{ fileId: p.fileId, fileName: p.fileName, size: p.size, label: p.name }] : []))
}

/** Why a request can't be sent for want of a file picked in this session, or `null` when none is missing. */
export function missingFileMessage(request: ExecutionRequest): string | null {
  const missing = requestFiles(request).filter((f) => !getPickedFile(f.fileId))
  if (missing.length === 0) return null
  if (request.binary && !request.binary.fileName) return CHOOSE_BINARY_FILE_MESSAGE
  return chooseFileMessage(missing.map((f) => f.label))
}
