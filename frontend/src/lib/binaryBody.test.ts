import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { useUIStore } from '@/lib/store'
import { buildExecutionRequest } from '@/lib/buildExecutionRequest'
import { dispatch } from '@/lib/requestDispatcher'
import { openingBodyMode } from '@/lib/serializeBody'
import {
  binaryRowOf, missingFileMessage, newBinaryRow, parseBinaryBody, recordedBinaryBody, serializeBinaryBody,
} from '@/lib/multipartBody'
import { clearPickedFiles, getPickedFile, setPickedFile } from '@/lib/multipartFiles'

/** The default header every new project is seeded with. */
const SEEDED_DEFAULT = { id: 'd1', project_id: 'p1', key: 'Content-Type', value: 'application/json', order: 0, created_at: '', updated_at: '' }

function build(row = newBinaryRow(), headers: Array<{ key: string; value: string }> = [], projectDefaultHeaders = [SEEDED_DEFAULT]) {
  return buildExecutionRequest({
    method: 'POST', url: 'http://localhost:9999/upload', rawBody: null, binaryRow: row, explicitHeaders: headers,
    projectDefaultHeaders, scopes: [], baseUrl: '',
  }).request
}

function picked(type = 'image/png') {
  const row = newBinaryRow('face.png')
  setPickedFile(row.id, new File(['abc'], 'face.png', { type }))
  return row
}

describe('Binary body', () => {
  const electron = window.electronAPI
  beforeEach(() => clearPickedFiles())
  afterEach(() => {
    clearPickedFiles()
    window.electronAPI = electron
    vi.restoreAllMocks()
  })

  it('saves only the file name and opens as Binary again', () => {
    const body = serializeBinaryBody([newBinaryRow('face.png')])
    expect(body).toBe('{"file_name":"face.png"}')
    expect(parseBinaryBody(body).fileName).toBe('face.png')
    expect(parseBinaryBody('not json').fileName).toBe('')
    expect(serializeBinaryBody([newBinaryRow()])).toBe('')
    expect(openingBodyMode('binary', body)).toBe('binary')
  })

  it("takes the Content-Type from the file over the project default, unless a request header sets one", () => {
    const request = build(picked())
    expect(request.headers).toEqual({ 'Content-Type': 'image/png' })
    expect(request.body).toBeNull()
    expect(request.binary).toMatchObject({ fileName: 'face.png', size: 3 })
    expect(build(picked(''))!.headers['Content-Type']).toBe('application/octet-stream')
    expect(build(picked(), [{ key: 'content-type', value: 'application/x-custom' }]).headers)
      .toEqual({ 'content-type': 'application/x-custom' })
    expect(recordedBinaryBody(request.binary!)).toBe('{"type":"file","file_name":"face.png","size":3}')
  })

  it('refuses to send without a file picked in this session, saying what to choose', async () => {
    expect(missingFileMessage(build())).toBe('Choose a file for the Binary body before sending')
    const request = build(newBinaryRow('face.png'))
    const result = await dispatch(request)
    expect(result.response).toMatchObject({ status: 0, statusText: 'Choose the file again before sending: face.png' })
  })

  // jsdom's File loses its bytes and name inside Node's fetch, so both send tests read what fetch is handed.
  it('sends the file itself as the body of a direct send', async () => {
    const row = picked()
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('ok'))
    await dispatch(build(row))
    const [, init] = fetchSpy.mock.calls[0]
    expect(init?.body).toBe(getPickedFile(row.id))
    expect(init?.headers).toEqual({ 'Content-Type': 'image/png' })
  })

  it('uploads the file as `binary` through the proxy', async () => {
    delete window.electronAPI
    const answer = { status: 200, statusText: 'OK', headers: {}, body: 'ok', durationMs: 1 }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(answer), { status: 200 }))
    await dispatch({ ...build(picked()), url: 'https://api.example.com/upload' })
    const sent = fetchSpy.mock.calls[0][1]?.body as FormData
    expect((sent.get('binary') as File).name).toBe('face.png')
    expect((sent.get('binary') as File).size).toBe(3)
    expect(sent.get('body')).toBeNull()
    expect(JSON.parse(sent.get('headers') as string)).toEqual({ 'Content-Type': 'image/png' })
  })

  it('keeps the Binary file and the Form-data rows apart across mode switches', () => {
    const { setBodyMode } = useUIStore.getState()
    setBodyMode('t1', 'binary')
    const row = binaryRowOf(useUIStore.getState().multipartRows.t1)!
    useUIStore.getState().updateMultipartRow('t1', row.id, { fileName: 'face.png' })
    setBodyMode('t1', 'multipart', [{ name: 'title', default_value: 'x' } as never])
    setBodyMode('t1', 'binary')
    const rows = useUIStore.getState().multipartRows.t1
    expect(rows.map((r) => r.kind)).toEqual(['text', 'binary'])
    expect(serializeBinaryBody(rows)).toBe('{"file_name":"face.png"}')
  })
})
