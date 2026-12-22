import { describe, expect, it } from 'vitest'
import { describeViolations, folderCheckOutcome, skipReason, buildFolderCheckRequest, folderCheckTargets, holdsBackBody, type ResponseContract, type FolderCheckRequestContext } from './folderCheck'
import type { ExecutionResponse } from '@/types/execution'
import type { Field } from '@/types/field'
import type { Endpoint } from '@/types/endpoint'
import type { Folder } from '@/types/folder'

const context: FolderCheckRequestContext = {
  scopes: [{ term: 'shoes' }],
  baseUrl: 'https://api.example.test',
  inherited: { authType: 'none', authConfig: null, login: null, area: null, label: null },
  projectDefaultHeaders: [],
  disabledProjectHeaderIds: [],
}

function endpoint(over: Partial<Endpoint> = {}): Endpoint {
  return {
    id: 'endpoint-1',
    project_id: 'project-1',
    folder_id: null,
    order: 0,
    resource_id: null,
    response_shape: 'single',
    response_wrapped: false,
    request_schema_id: null,
    method: 'GET',
    path: '/search',
    name: null,
    description: null,
    auth_type: 'none',
    auth_config: null,
    query_params: null,
    headers: null,
    path_params: null,
    body: null,
    body_mode: null,
    source: null,
    is_local: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

const response = (status: number, body = '{}'): ExecutionResponse => ({ status, statusText: '', headers: {}, body, durationMs: 1 })
const contract: ResponseContract = {
  rootFields: [{ name: 'id', type: 'string', required: true, nullable: false } as Field],
  fieldsByResourceId: new Map(),
}

describe('folderCheckOutcome', () => {
  it('counts a reply that is not 2xx, or no reply, as failed', () => {
    expect(folderCheckOutcome(response(302), contract)).toEqual({ kind: 'failed', status: 302 })
    expect(folderCheckOutcome(response(0), null)).toEqual({ kind: 'failed', status: 0 })
  })

  it('does not call a reply passed when there is no contract or no JSON to check', () => {
    expect(folderCheckOutcome(response(200), null)).toEqual({ kind: 'unchecked' })
    expect(folderCheckOutcome(response(200, '<html>'), contract)).toEqual({ kind: 'unchecked' })
  })

  it('checks a 2xx reply against the contract', () => {
    expect(folderCheckOutcome(response(201, '{"id":"1"}'), contract)).toEqual({ kind: 'passed' })
    expect(folderCheckOutcome(response(200, '{"id":5}'), contract)).toEqual({ kind: 'drift', detail: 'wrong type: id' })
  })
})

describe('describeViolations', () => {
  it('names each field once, however many list items break it, and never a value', () => {
    expect(describeViolations([
      { key: 'data[0].currency', type: 'missing_required' },
      { key: 'data[1].currency', type: 'missing_required' },
      { key: 'status', type: 'enum_breach', expected: 'a | b', actual: 'secret' },
    ])).toBe('missing: data[].currency · unknown value: status')
  })
})

describe('skipReason', () => {
  const built = (url: string, unresolvedKeys: string[] = []) =>
    ({ request: { method: 'GET', url, headers: {} }, unresolvedKeys }) as unknown as Parameters<typeof skipReason>[0]

  it('names what has no value, including a variable left in the Base URL', () => {
    expect(skipReason(built('https://a.test/x', [':id', 'token']))).toBe('no value for id, token')
    expect(skipReason(built('{{host}}/x'))).toBe('no value for host')
  })

  it('skips an address with no host, and sends a complete one', () => {
    expect(skipReason(built('/x'))).toBe('no Base URL')
    expect(skipReason(built('https://a.test/x'))).toBeNull()
  })

  it('names a body variable that has no value', () => {
    const built = buildFolderCheckRequest(endpoint({ body: '{"q":"{{missing}}"}', body_mode: 'raw' }), context)
    expect(skipReason(built, false)).toBe('no value for missing')
  })
})

describe('buildFolderCheckRequest', () => {
  it('builds a saved JSON body as the endpoint tab sends it', () => {
    const form = buildFolderCheckRequest(endpoint({ body: '{\n "q": "{{term}}" }', body_mode: 'form' }), context)
    expect(form.request.body).toBe('{"q":"shoes"}')
    expect(form.request.headers['Content-Type']).toBe('application/json')

    const rawEmpty = buildFolderCheckRequest(endpoint({ body: '{}', body_mode: 'raw' }), context)
    expect(rawEmpty.request.body).toBe('{}')

    const rawArray = buildFolderCheckRequest(endpoint({ body: '[1]', body_mode: 'raw' }), context)
    expect(rawArray.request.body).toBe('[1]')
  })

  it('builds a urlencoded body', () => {
    const built = buildFolderCheckRequest(endpoint({ body: 'a=1&b={{term}}', body_mode: 'urlencoded' }), context)
    expect(built.request.body).toBe('a=1&b=shoes')
    expect(built.request.headers['Content-Type']).toBe('application/x-www-form-urlencoded')
  })
})

describe('holdsBackBody', () => {
  const localContext: FolderCheckRequestContext = {
    ...context,
    baseUrl: 'http://localhost:3000',
  }

  it('holds back a body it cannot send', () => {
    // Form-data and Binary bodies hold files, which are never kept.
    expect(holdsBackBody(endpoint({ body: 'x=1', body_mode: 'multipart' }), buildFolderCheckRequest(endpoint({ body: 'x=1', body_mode: 'multipart' }), context), false)).toBe(true)
    // No stored body type: anything but `{}` stays skipped.
    expect(holdsBackBody(endpoint({ body: '{"a":1}', body_mode: null }), buildFolderCheckRequest(endpoint({ body: '{"a":1}', body_mode: null }), context), false)).toBe(true)
    // A raw body on a private host without the desktop sender.
    expect(holdsBackBody(endpoint({ body: '{"q":"shoes"}', body_mode: 'raw' }), buildFolderCheckRequest(endpoint({ body: '{"q":"shoes"}', body_mode: 'raw' }), localContext), false)).toBe(true)
    // With the desktop sender, on a public host, and for a null-mode `{}` (built body is null).
    expect(holdsBackBody(endpoint({ body: '{"q":"shoes"}', body_mode: 'raw' }), buildFolderCheckRequest(endpoint({ body: '{"q":"shoes"}', body_mode: 'raw' }), localContext), true)).toBe(false)
    expect(holdsBackBody(endpoint({ body: '{"q":"shoes"}', body_mode: 'raw' }), buildFolderCheckRequest(endpoint({ body: '{"q":"shoes"}', body_mode: 'raw' }), context), false)).toBe(false)
    expect(holdsBackBody(endpoint({ body: '{}', body_mode: null }), buildFolderCheckRequest(endpoint({ body: '{}', body_mode: null }), context), false)).toBe(false)
  })
})

describe('folderCheckTargets', () => {
  const folders: Folder[] = [
    { id: 'folder-b', project_id: 'project-1', parent_id: null, name: 'B', order: 2, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
    { id: 'folder-a', project_id: 'project-1', parent_id: null, name: 'A', order: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
    { id: 'folder-sub', project_id: 'project-1', parent_id: 'folder-a', name: 'Sub', order: 0, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  ]
  const endpoints: Endpoint[] = [
    { ...endpoint(), id: 'ep-root-post', folder_id: null, method: 'POST', path: '/root-post', order: 0 },
    // Root GETs: array order is not the sort order — `order` then `created_at` decides.
    { ...endpoint(), id: 'ep-root-get-late', folder_id: null, method: 'GET', path: '/root-late', order: 5 },
    { ...endpoint(), id: 'ep-root-get-early', folder_id: null, method: 'GET', path: '/root-early', order: 1 },
    { ...endpoint(), id: 'ep-root-get-eq-a', folder_id: null, method: 'GET', path: '/root-eq-a', order: 0, created_at: '2026-01-03T00:00:00Z' },
    { ...endpoint(), id: 'ep-root-get-eq-b', folder_id: null, method: 'GET', path: '/root-eq-b', order: 0, created_at: '2026-01-01T00:00:00Z' },
    { ...endpoint(), id: 'ep-a-get', folder_id: 'folder-a', method: 'GET', path: '/a', order: 0 },
    { ...endpoint(), id: 'ep-sub-get', folder_id: 'folder-sub', method: 'GET', path: '/sub', order: 0 },
    { ...endpoint(), id: 'ep-b-get', folder_id: 'folder-b', method: 'GET', path: '/b', order: 0 },
  ]

  it('checks the whole project for a null folder', () => {
    const got = folderCheckTargets(null, folders, endpoints).map((e) => e.id)
    expect(got).toEqual([
      'ep-sub-get', 'ep-a-get', 'ep-b-get',
      'ep-root-get-eq-b', 'ep-root-get-eq-a', 'ep-root-get-early', 'ep-root-get-late',
    ])
  })
})
