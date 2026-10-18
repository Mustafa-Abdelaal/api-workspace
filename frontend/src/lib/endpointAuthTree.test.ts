import { describe, it, expect } from 'vitest'
import { toImportPlanFolders, toImportPlanEndpoints } from './endpointAuthTree'
import type { Folder } from '@/types/folder'
import type { Endpoint } from '@/types/endpoint'

function folder(overrides: Partial<Folder>): Folder {
  return {
    id: 'f1', project_id: 'p1', parent_id: null, name: 'Folder', order: 0,
    created_at: '', updated_at: '', ...overrides,
  }
}

function endpoint(overrides: Partial<Endpoint>): Endpoint {
  return {
    id: 'e1', project_id: 'p1', folder_id: null, order: 0, resource_id: null,
    response_shape: 'single', response_wrapped: true,
    request_schema_id: null, method: 'GET', path: '/x', name: null, description: null,
    auth_type: 'bearer', auth_config: null, query_params: null, headers: null,
    body: null, body_mode: null, path_params: null, is_local: false, source: null, created_at: '', updated_at: '',
    ...overrides,
  }
}

describe('endpointAuthTree', () => {
  it('computes folder depth by walking the parent chain', () => {
    const folders = [
      folder({ id: 'root', parent_id: null }),
      folder({ id: 'child', parent_id: 'root' }),
      folder({ id: 'grandchild', parent_id: 'child' }),
    ]
    const plan = toImportPlanFolders(folders)
    expect(plan.find((f) => f._id === 'root')?.depth).toBe(0)
    expect(plan.find((f) => f._id === 'child')?.depth).toBe(1)
    expect(plan.find((f) => f._id === 'grandchild')?.depth).toBe(2)
  })

  it('treats a folder whose parent is missing from the list as a root (depth 0)', () => {
    const folders = [folder({ id: 'orphan', parent_id: 'does-not-exist' })]
    const plan = toImportPlanFolders(folders)
    expect(plan[0].depth).toBe(0)
  })

  it('maps id/parent_id to the _id/parentId shape PostmanImportTree expects', () => {
    const folders = [folder({ id: 'f1', parent_id: null, name: 'Auth' })]
    expect(toImportPlanFolders(folders)).toEqual([{ _id: 'f1', name: 'Auth', parentId: null, depth: 0 }])
  })

  it('maps endpoint id/folder_id and falls back to path when name is null', () => {
    const endpoints = [endpoint({ id: 'e1', name: null, path: '/users', folder_id: 'f1', method: 'POST' })]
    const [plan] = toImportPlanEndpoints(endpoints)
    expect(plan._id).toBe('e1')
    expect(plan.name).toBe('/users')
    expect(plan.method).toBe('POST')
    expect(plan.path).toBe('/users')
    expect(plan.folderId).toBe('f1')
  })
})
