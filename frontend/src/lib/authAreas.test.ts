import { describe, expect, it } from 'vitest'
import { areaMenuLabel, buildTargetIndex, governingAreaId, loginAuthConfig, ownerLabels, resolveInheritedAuth, runAsAppliesTo, runAsGroups, targetsFromSelection } from './authAreas'
import { makeAuthArea, makeAuthLogin } from '@/test/handlers'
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

describe('resolveInheritedAuth (ADR 039 §1, §3)', () => {
  const defaultLogin = makeAuthLogin('p', { auth_type: 'bearer', auth_config: { type: 'bearer', token: '{{token}}' } })
  const tenant = makeAuthLogin('p', { id: 'login-tenant', auth_area_id: 'tenant', name: 'Tenant', auth_type: 'bearer', auth_config: null, token_variable_key: 'token_tenant' })
  const seller = makeAuthLogin('p', { id: 'login-seller', auth_area_id: 'landlord', name: 'Seller', auth_type: 'basic', auth_config: { type: 'basic', username: 'u' } })
  const buyer = makeAuthLogin('p', { id: 'login-buyer', auth_area_id: 'landlord', name: 'Buyer', position: 1, auth_type: 'api_key', auth_config: { type: 'api_key', keyVariable: '{{buyer_key}}' } })
  const areas = [
    makeAuthArea('p', { id: 'default', logins: [defaultLogin] }),
    makeAuthArea('p', { id: 'tenant', name: 'Tenant API', is_default: false, folder_ids: ['api'], logins: [tenant] }),
    makeAuthArea('p', { id: 'landlord', name: 'Landlord API', is_default: false, folder_ids: ['v2'], logins: [seller, buyer], active_login_id: 'login-buyer' }),
  ]
  const sources = { areas, folders, endpoints, projectDefault: { authType: 'oauth2' as const, authConfig: null } }

  it("sends the viewer's active login of the area that governs the endpoint", () => {
    const inherited = resolveInheritedAuth(sources, 'e3')
    expect(inherited.login?.id).toBe('login-buyer')
    expect(inherited.authType).toBe('api_key')
    expect(inherited.label).toBe('Landlord API · Buyer')
  })

  it("falls back to the area's first login with no selection, and to the default area outside every area", () => {
    expect(resolveInheritedAuth(sources, 'e1').login?.id).toBe('login-tenant')
    expect(resolveInheritedAuth(sources, 'e4').login?.id).toBe(defaultLogin.id)
    expect(resolveInheritedAuth(sources, null).login?.id).toBe(defaultLogin.id)
  })

  it("points a login's empty Bearer token at its own token variable, never another login's", () => {
    expect(resolveInheritedAuth(sources, 'e1').authConfig).toEqual({ type: 'bearer', token: '{{token_tenant}}' })
  })

  it('uses the project default until the areas load, and names nothing with only one login', () => {
    expect(resolveInheritedAuth({ ...sources, areas: undefined }, 'e3')).toMatchObject({ authType: 'oauth2', login: null })
    expect(resolveInheritedAuth({ ...sources, areas: [areas[0]] }, 'e3').label).toBeNull()
  })

  it("sends the login a step runs as, over the area's active one, in any area", () => {
    const pinned = resolveInheritedAuth(sources, 'e3', 'login-seller')
    expect(pinned.login?.id).toBe('login-seller')
    expect(pinned.authType).toBe('basic')
    expect(pinned.label).toBe('Landlord API · Seller')
    // A login of another area than the endpoint's.
    expect(resolveInheritedAuth(sources, 'e1', 'login-buyer').login?.id).toBe('login-buyer')
    expect(resolveInheritedAuth(sources, null, 'login-tenant').area?.id).toBe('tenant')
  })

  it('ignores a run-as login that no area holds, and follows the active login', () => {
    expect(resolveInheritedAuth(sources, 'e3', 'login-deleted').login?.id).toBe('login-buyer')
    expect(resolveInheritedAuth(sources, 'e3', null).login?.id).toBe('login-buyer')
  })

  it("sends the default area's login on an area with no login yet", () => {
    const empty = makeAuthArea('p', { id: 'tenant', name: 'Tenant API', is_default: false, folder_ids: ['api'], logins: [] })
    const resolved = resolveInheritedAuth({ ...sources, areas: [areas[0], empty] }, 'e1')
    expect(resolved.area?.id).toBe(areas[0].id)
    expect(resolved.login?.id).toBe(areas[0].logins[0].id)
  })
})

describe('runAsAppliesTo (UX-workflow-run-as-one-run-per-area)', () => {
  const seller = makeAuthLogin('p', { id: 'login-seller', name: 'Seller', auth_type: 'bearer', auth_config: { type: 'bearer', token: 'seller-token' } })
  const buyer = makeAuthLogin('p', { id: 'login-buyer', name: 'Buyer', position: 1, auth_type: 'bearer', auth_config: { type: 'bearer', token: 'buyer-token' } })
  const landlord = makeAuthLogin('p', { id: 'login-landlord', name: 'Landlord', auth_type: 'bearer', auth_config: { type: 'bearer', token: 'landlord-token' } })
  const areas = [
    makeAuthArea('p', { id: 'default', logins: [seller, buyer] }),
    makeAuthArea('p', { id: 'landlord', name: 'Landlord API', is_default: false, position: 1, endpoint_ids: ['e-landlord'], logins: [landlord] }),
  ]
  const sources = {
    areas,
    folders: [],
    endpoints: [{ id: 'e-landlord', folder_id: null }],
    projectDefault: { authType: null, authConfig: null },
  }

  it('is true when the resolved area holds the picked login', () => {
    expect(runAsAppliesTo(resolveInheritedAuth(sources, null), 'login-buyer')).toBe(true)
  })

  it('is false when the pick belongs to another area', () => {
    expect(runAsAppliesTo(resolveInheritedAuth(sources, 'e-landlord'), 'login-buyer')).toBe(false)
  })

  it('is false with no pick or no area', () => {
    expect(runAsAppliesTo(resolveInheritedAuth(sources, null), null)).toBe(false)
    expect(runAsAppliesTo(resolveInheritedAuth({ ...sources, areas: undefined }, null), 'login-buyer')).toBe(false)
  })
})

describe('loginAuthConfig', () => {
  it("stores an OAuth 2.0 login's token in its own variable, the Default login's where it always was", () => {
    const login = makeAuthLogin('p', { auth_type: 'oauth2', auth_config: null, token_variable_key: 'token_seller' })
    expect(loginAuthConfig(login, false)?.token_variable).toBe('token_seller')
    expect(loginAuthConfig(login, true)?.token_variable).toBe('oauth2_access_token')
    expect(loginAuthConfig({ ...login, auth_config: { type: 'oauth2', token_variable: 'mine' } }, false)?.token_variable).toBe('mine')
  })

  it('sends nothing for a No Auth login', () => {
    expect(loginAuthConfig(makeAuthLogin('p'), true)).toBeNull()
  })
})

describe('inheritedAuth label', () => {
  it('reads All endpoints for the stock default area and keeps a chosen name', () => {
    const login = makeAuthLogin('p', { id: 'l-1', name: 'Admin' })
    const other = makeAuthLogin('p', { id: 'l-2', name: 'Seller' })
    const stock = makeAuthArea('p', { id: 'default', logins: [login, other] })
    const renamed = makeAuthArea('p', { id: 'default', name: 'Main API', logins: [login, other] })
    const sources = (areas: AuthArea[]) => ({ areas, folders: [], endpoints: [], projectDefault: { authType: null, authConfig: null } })
    expect(resolveInheritedAuth(sources([stock]), null).label).toBe('All endpoints · Admin')
    expect(resolveInheritedAuth(sources([renamed]), null).label).toBe('Main API · Admin')
  })
})

describe('runAsGroups (ADR 039 §7)', () => {
  const areas = [
    makeAuthArea('p', { id: 'default', name: 'Everything else', logins: [makeAuthLogin('p', { id: 'l-default' })] }),
    makeAuthArea('p', { id: 'tenant', name: 'Tenant API', is_default: false, logins: [makeAuthLogin('p', { id: 'l-seller' }), makeAuthLogin('p', { id: 'l-buyer' })] }),
    makeAuthArea('p', { id: 'empty', name: 'Landlord API', is_default: false, logins: [] }),
  ]

  it("lists the step endpoint's area first, then the others, and leaves out an area with no login", () => {
    expect(runAsGroups(areas, areas[1]).map((a) => a.id)).toEqual(['tenant', 'default'])
  })

  it('lists every area, in order, for a custom-URL step', () => {
    expect(runAsGroups(areas, null).map((a) => a.id)).toEqual(['default', 'tenant'])
  })
})

describe('ownerLabels (UX-area-picker-owner-labels)', () => {
  // api/ > v2/ > admin/ ; tenant: api + e3, landlord: v2; default holds the rest.
  const areas = [area('default', [], [], true), area('tenant', ['api'], ['e3']), area('landlord', ['v2'])]

  it('names the other area on a folder it covers, and on an endpoint it targets on its own', () => {
    const labels = ownerLabels('landlord', areas, folders, endpoints)
    expect(labels.get('api')).toBe('tenant')
    expect(labels.get('e1')).toBeUndefined() // same owner as its folder
    expect(labels.get('e3')).toBe('tenant') // own target inside landlord's v2/admin
    expect(labels.get('admin')).toBeUndefined() // governed by this area
    expect(labels.get('v2')).toBeUndefined()
    expect(labels.get('e2')).toBeUndefined()
  })

  it('names the default area on root rows it covers, once per run, not on every endpoint inside', () => {
    const labels = ownerLabels('tenant', areas, folders, endpoints)
    expect(labels.get('empty')).toBe('default')
    expect(labels.get('e4')).toBe('default')
    expect(labels.get('v2')).toBe('landlord')
    expect(labels.get('e2')).toBeUndefined()
    expect(labels.get('api')).toBeUndefined()
  })

  it('labels a row the default area covers All endpoints while it keeps its stock name, and its own name once renamed', () => {
    const stock = [area('default', [], [], true), area('tenant', ['api'], ['e3'])]
    stock[0].name = 'Everything else'
    expect(ownerLabels('tenant', stock, folders, endpoints).get('empty')).toBe('All endpoints')

    const renamed = [area('default', [], [], true), area('tenant', ['api'], ['e3'])]
    renamed[0].name = 'Public API'
    expect(ownerLabels('tenant', renamed, folders, endpoints).get('empty')).toBe('Public API')
  })
})

describe('areaMenuLabel', () => {
  it('calls the default area with its stock name All endpoints, and keeps every other name', () => {
    expect(areaMenuLabel({ name: 'Everything else', is_default: true })).toBe('All endpoints')
    expect(areaMenuLabel({ name: 'Public API', is_default: true })).toBe('Public API')
    expect(areaMenuLabel({ name: 'Everything else', is_default: false })).toBe('Everything else')
  })
})
