import { describe, expect, it } from 'vitest'
import { buildTargetIndex, governingAreaId, targetsFromSelection } from './authAreas'
import type { AuthArea } from '@/types/authArea'
import type { Folder } from '@/types/folder'

function area(id: string, folderIds: string[] = [], endpointIds: string[] = [], isDefault = false): AuthArea {
  return {
    id, project_id: 'p', name: id, position: 0, is_default: isDefault,
    folder_ids: folderIds, endpoint_ids: endpointIds, logins: [], active_login_id: null, created_at: '', updated_at: '',
  }
}

function folder(id: string, parentId: string | null = null): Folder {
  return { id, project_id: 'p', parent_id: parentId, name: id, order: 0, created_at: '', updated_at: '' }
}

// api/ > v2/ > admin/ ; api/ holds e1, v2/ holds e2, admin/ holds e3; e4 sits at the root.
const folders = [folder('api'), folder('v2', 'api'), folder('admin', 'v2'), folder('empty')]
const endpoints = [
  { id: 'e1', folder_id: 'api' },
  { id: 'e2', folder_id: 'v2' },
  { id: 'e3', folder_id: 'admin' },
  { id: 'e4', folder_id: null },
]
const foldersById = new Map(folders.map((f) => [f.id, f]))

describe('governingAreaId (ADR 039 §1)', () => {
  const index = buildTargetIndex([area('default', [], [], true), area('tenant', ['api'], ['e3']), area('landlord', ['v2'])])

  it('prefers the endpoint\'s own target', () => {
    expect(governingAreaId(endpoints[2], index, foldersById)).toBe('tenant')
  })

  it('walks up to the nearest folder target', () => {
    expect(governingAreaId(endpoints[1], index, foldersById)).toBe('landlord')
    expect(governingAreaId(endpoints[0], index, foldersById)).toBe('tenant')
  })

  it('falls back to the default area', () => {
    expect(governingAreaId(endpoints[3], index, foldersById)).toBe('default')
  })
})

describe('targetsFromSelection', () => {
  it('saves the topmost fully picked folder, not each endpoint in it', () => {
    const index = buildTargetIndex([area('default', [], [], true), area('tenant')])
    expect(targetsFromSelection('tenant', new Set(['e1', 'e2', 'e3', 'e4']), folders, endpoints, index))
      .toEqual({ folder_ids: ['api'], endpoint_ids: ['e4'] })
  })

  it('names endpoints one by one when their folder is only partly picked', () => {
    const index = buildTargetIndex([area('default', [], [], true), area('tenant')])
    expect(targetsFromSelection('tenant', new Set(['e1', 'e3']), folders, endpoints, index))
      .toEqual({ folder_ids: ['admin'], endpoint_ids: ['e1'] })
  })

  it('also names a nested folder or endpoint another area targets, so the nearer target moves here', () => {
    const index = buildTargetIndex([area('default', [], [], true), area('tenant'), area('landlord', ['v2'], ['e1'])])
    expect(targetsFromSelection('tenant', new Set(['e1', 'e2', 'e3']), folders, endpoints, index))
      .toEqual({ folder_ids: ['api', 'v2'], endpoint_ids: ['e1'] })
  })

  it('keeps the folder target on an unchanged save when another area holds a folder inside it', () => {
    // Tenant targets api/, Landlord targets api/v2/: the picker opens with only e1 ticked.
    const index = buildTargetIndex([area('default', [], [], true), area('tenant', ['api']), area('landlord', ['v2'])])
    const governed = new Set(endpoints.filter((e) => governingAreaId(e, index, foldersById) === 'tenant').map((e) => e.id))
    expect(governed).toEqual(new Set(['e1']))
    expect(targetsFromSelection('tenant', governed, folders, endpoints, index))
      .toEqual({ folder_ids: ['api'], endpoint_ids: [] })
  })

  it('keeps the folder target on an unchanged save when another area holds an endpoint inside it', () => {
    const index = buildTargetIndex([area('default', [], [], true), area('tenant', ['api']), area('landlord', [], ['e2'])])
    const governed = new Set(endpoints.filter((e) => governingAreaId(e, index, foldersById) === 'tenant').map((e) => e.id))
    expect(governed).toEqual(new Set(['e1', 'e3']))
    expect(targetsFromSelection('tenant', governed, folders, endpoints, index))
      .toEqual({ folder_ids: ['api'], endpoint_ids: [] })
  })

  it('keeps a folder target of this area that has no endpoints to pick', () => {
    const index = buildTargetIndex([area('default', [], [], true), area('tenant', ['empty'])])
    expect(targetsFromSelection('tenant', new Set(), folders, endpoints, index))
      .toEqual({ folder_ids: ['empty'], endpoint_ids: [] })
  })

  it('drops everything when nothing is picked', () => {
    const index = buildTargetIndex([area('default', [], [], true), area('tenant', ['api'], ['e4'])])
    expect(targetsFromSelection('tenant', new Set(), folders, endpoints, index))
      .toEqual({ folder_ids: [], endpoint_ids: [] })
  })
})
