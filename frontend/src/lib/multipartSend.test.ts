import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dispatch } from '@/lib/requestDispatcher'
import { buildExecutionRequest } from '@/lib/buildExecutionRequest'
import { clearPickedFiles, setPickedFile } from '@/lib/multipartFiles'
import {
  chooseFileMessage,
  filesToChooseAgain,
  parseMultipartRows,
  recordedMultipartBody,
  serializeMultipartRows,
} from '@/lib/multipartBody'
import { openingBodyMode } from '@/lib/serializeBody'
import { useUIStore } from '@/lib/store'
import type { MultipartRow } from '@/types/request'
import type { ExecutionRequest } from '@/types/execution'

const URL = 'https://api.example.com/avatars'

function textRow(key: string, value: string, enabled = true): MultipartRow {
  return { id: `t-${key}`, key, value, enabled, kind: 'text' }
}
function fileRow(key: string, fileName?: string, id = `f-${key}`): MultipartRow {
  return { id, key, value: '', enabled: true, kind: 'file', fileName }
}

beforeEach(() => clearPickedFiles())
afterEach(() => {
  vi.restoreAllMocks()
  delete (window as { electronAPI?: unknown }).electronAPI
  clearPickedFiles()
})

describe('saved Form-data body', () => {
  it('saves a File row as its key and file name, never the file', () => {
    setPickedFile('f-avatar', new File(['secret bytes'], 'face.png', { type: 'image/png' }))
    const saved = serializeMultipartRows([textRow('title', 'Holiday'), fileRow('avatar', 'face.png')])

    expect(JSON.parse(saved)).toEqual([
      { key: 'title', type: 'text', value: 'Holiday', enabled: true },
      { key: 'avatar', type: 'file', file_name: 'face.png', enabled: true },
    ])
    expect(saved).not.toContain('secret bytes')
  })

  it('leaves out rows without a key and saves nothing when none has one', () => {
    expect(serializeMultipartRows([textRow('', 'orphan')])).toBe('')
    expect(JSON.parse(serializeMultipartRows([textRow('', 'x'), textRow('a', '1', false)]))).toEqual([
      { key: 'a', type: 'text', value: '1', enabled: false },
    ])
  })

  it('reads a saved body back as rows: a File row with its file name and no file to send', () => {
    const rows = parseMultipartRows(serializeMultipartRows([textRow('title', 'Holiday'), fileRow('avatar', 'face.png')]))

    expect(rows?.map(({ key, kind, value, fileName }) => ({ key, kind, value, fileName }))).toEqual([
      { key: 'title', kind: 'text', value: 'Holiday', fileName: undefined },
      { key: 'avatar', kind: 'file', value: '', fileName: 'face.png' },
    ])
    expect(filesToChooseAgain(rows ?? [])).toEqual(['avatar'])
  })

  it('does not read a body that is not a Form-data list', () => {
    expect(parseMultipartRows('')).toBeNull()
    expect(parseMultipartRows('{"a":1}')).toBeNull()
    expect(parseMultipartRows('not json')).toBeNull()
  })

  it('opens a saved Form-data body in Form-data, even when its rows hold no file', () => {
    expect(openingBodyMode('multipart', '[{"key":"a","type":"text","value":"1","enabled":true}]')).toBe('multipart')
  })
})

describe('recorded Form-data send', () => {
  it('records Text values and files by name and size, masking a credential-named Text value', () => {
    const recorded = recordedMultipartBody([
      { name: 'title', kind: 'text', value: 'Holiday' },
      { name: 'api_token', kind: 'text', value: 'abc123' },
      { name: 'face', kind: 'file', fileId: 'f1', fileName: 'face.png', size: 5 },
    ])

    expect(JSON.parse(recorded ?? '')).toEqual([
      { key: 'title', type: 'text', value: 'Holiday' },
      { key: 'api_token', type: 'text', value: '[redacted]' },
      { key: 'face', type: 'file', file_name: 'face.png', size: 5 },
    ])
    expect(recordedMultipartBody([])).toBeNull()
  })
})

describe('building the Form-data request', () => {
  const base = {
    method: 'POST',
    url: URL,
    rawBody: null,
    explicitHeaders: [{ key: 'Content-Type', value: 'multipart/form-data' }, { key: 'X-Trace', value: '{{trace}}' }],
    scopes: [{ trace: 'abc', who: 'Ada' }],
    projectDefaultHeaders: [],
    baseUrl: '',
  }

  it('sends the rows as parts, Text values filled in, and no body or Content-Type of its own', () => {
    const file = new File(['12345'], 'face.png', { type: 'image/png' })
    setPickedFile('f-avatar', file)

    const { request, unresolvedKeys } = buildExecutionRequest({
      ...base,
      multipartRows: [textRow('title', 'Hi {{who}}'), fileRow('avatar'), textRow('off', 'x', false)],
    })

    expect(request.body).toBeNull()
    expect(request.multipart).toEqual([
      { name: 'title', kind: 'text', value: 'Hi Ada' },
      { name: 'avatar', kind: 'file', fileId: 'f-avatar', fileName: 'face.png', size: 5 },
    ])
    // The sender writes the boundary, so the typed Content-Type is dropped; other headers stay.
    expect(request.headers).toEqual({ 'X-Trace': 'abc' })
    expect(unresolvedKeys).toEqual([])
  })

  it('reports an unresolved variable in a Text value', () => {
    const { unresolvedKeys } = buildExecutionRequest({ ...base, multipartRows: [textRow('title', '{{missing}}')] })
    expect(unresolvedKeys).toContain('missing')
  })

  it('holds nothing of the file in the request, so History cannot keep its bytes', () => {
    setPickedFile('f-avatar', new File(['secret bytes'], 'face.png'))
    const { request } = buildExecutionRequest({ ...base, multipartRows: [fileRow('avatar')] })
    expect(JSON.stringify(request)).not.toContain('secret bytes')
  })
})

describe('sending Form-data', () => {
  const request: ExecutionRequest = {
    method: 'POST',
    url: URL,
    headers: { 'X-Trace': 'abc', 'Content-Type': 'multipart/form-data' },
    body: null,
    multipart: [
      { name: 'title', kind: 'text', value: 'Holiday' },
      { name: 'avatar', kind: 'file', fileId: 'f-avatar', fileName: 'face.png', size: 5 },
    ],
  }

  it('direct: sends a FormData with the text and the file, and leaves the boundary to fetch', async () => {
    window.electronAPI = {
      versions: { node: '20', chrome: '120', electron: '30' },
      isDesktop: true,
      onCertificateError: vi.fn(),
      acceptCertificate: vi.fn(),
      oauth2Authorize: vi.fn(),
    }
    const file = new File(['12345'], 'face.png', { type: 'image/png' })
    setPickedFile('f-avatar', file)
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"stored":true}', { status: 201 }))

    const result = await dispatch({ ...request, headers: { 'X-Trace': 'abc' } })

    expect(result.response.status).toBe(201)
    const [, init] = fetchSpy.mock.calls[0]
    expect(init?.body).toBeInstanceOf(FormData)
    const form = init?.body as FormData
    expect(form.get('title')).toBe('Holiday')
    expect((form.get('avatar') as File).name).toBe('face.png')
    expect((form.get('avatar') as File).size).toBe(5)
    expect(init?.headers).toEqual({ 'X-Trace': 'abc' })
  })

  it('through the proxy: posts the parts as multipart form-data, headers as one JSON text', async () => {
    // Tests default `window.electronAPI` to a stub, which sends direct; the proxy branch needs it gone.
    delete (window as { electronAPI?: unknown }).electronAPI
    const file = new File(['12345'], 'face.png', { type: 'image/png' })
    setPickedFile('f-avatar', file)
    const answer = { status: 201, statusText: 'Created', headers: {}, body: '', durationMs: 4 }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(answer), { status: 200 }))

    const result = await dispatch(request, { credentialHeaders: ['X-Pat'] })

    expect(result.response.status).toBe(201)
    const [path, init] = fetchSpy.mock.calls[0]
    expect(String(path)).toContain('/proxy/dispatch')
    expect((init?.body as FormData).getAll('credential_headers[]')).toEqual(['X-Pat'])
    const form = init?.body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect(form.get('method')).toBe('POST')
    expect(form.get('url')).toBe(URL)
    expect(JSON.parse(form.get('headers') as string)).toMatchObject({ 'X-Trace': 'abc' })
    expect(form.get('parts[0][name]')).toBe('title')
    expect(form.get('parts[0][value]')).toBe('Holiday')
    expect(form.get('parts[1][name]')).toBe('avatar')
    expect((form.get('parts[1][file]') as File).name).toBe('face.png')
    // fetch must write the Content-Type with the boundary: none is set as JSON.
    expect((init?.headers as Record<string, string>)['Content-Type']).toBeUndefined()
  })

  it('through the proxy: a file over 10 MB is refused in plain words before anything is sent', async () => {
    delete (window as { electronAPI?: unknown }).electronAPI
    setPickedFile('f-avatar', new File(['1'], 'face.png', { type: 'image/png' }))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const big = { ...request, multipart: [{ name: 'avatar', kind: 'file' as const, fileId: 'f-avatar', fileName: 'face.png', size: 11 * 1024 * 1024 }] }

    const result = await dispatch(big)

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toMatch(/^File over 10 MB/)
  })

  it('through the proxy: files over 20 MB in all are refused before anything is sent', async () => {
    delete (window as { electronAPI?: unknown }).electronAPI
    setPickedFile('f-a', new File(['1'], 'a.bin'))
    setPickedFile('f-b', new File(['1'], 'b.bin'))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const size = 9 * 1024 * 1024
    const many = {
      ...request,
      multipart: [
        { name: 'a', kind: 'file' as const, fileId: 'f-a', fileName: 'a.bin', size },
        { name: 'b', kind: 'file' as const, fileId: 'f-b', fileName: 'b.bin', size },
        { name: 'c', kind: 'file' as const, fileId: 'f-a', fileName: 'a.bin', size },
      ],
    }

    const result = await dispatch(many)

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(result.response.statusText).toMatch(/^Files over 20 MB/)
  })

  it('does not send while a File row has no file, and says which to choose again', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const result = await dispatch(request)

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toBe(chooseFileMessage(['avatar']))
  })
})

describe('Form-data mode in the tab', () => {
  beforeEach(() => {
    useUIStore.setState({
      requestDrafts: { t1: { method: 'POST', url: URL, headers: [], body: '' } },
      bodyModes: { t1: 'form' },
      formRows: { t1: [{ id: 'r1', key: 'name', value: 'Ada', enabled: true }, { id: 'r2', key: 'age', value: '36', enabled: true, literal: true }] },
      multipartRows: {},
    })
  })

  it('opens with the Fields rows as Text rows', () => {
    useUIStore.getState().setBodyMode('t1', 'multipart')

    const state = useUIStore.getState()
    expect(state.bodyModes.t1).toBe('multipart')
    expect(state.multipartRows.t1.map(({ key, value, kind }) => ({ key, value, kind }))).toEqual([
      { key: 'name', value: 'Ada', kind: 'text' },
      { key: 'age', value: '36', kind: 'text' },
    ])
  })

  it('keeps the draft body when switching from Form-data to Raw', () => {
    useUIStore.setState({
      requestDrafts: { t1: { method: 'POST', url: URL, headers: [], body: '{"earlier":1}' } },
      bodyModes: { t1: 'multipart' },
      multipartRows: { t1: [textRow('a', '1')] },
    })

    useUIStore.getState().setBodyMode('t1', 'raw')

    const state = useUIStore.getState()
    expect(state.bodyModes.t1).toBe('raw')
    expect(state.requestDrafts.t1.body).toBe('{"earlier":1}')
  })

  it('adds and removes File and Text rows', () => {
    const { addMultipartRow, updateMultipartRow, removeMultipartRow } = useUIStore.getState()
    addMultipartRow('t1', 'file')
    addMultipartRow('t1', 'text')
    const [file, text] = useUIStore.getState().multipartRows.t1
    expect([file.kind, text.kind]).toEqual(['file', 'text'])

    updateMultipartRow('t1', file.id, { key: 'avatar', fileName: 'face.png' })
    removeMultipartRow('t1', text.id)

    expect(useUIStore.getState().multipartRows.t1).toEqual([{ ...file, key: 'avatar', fileName: 'face.png' }])
  })
})
