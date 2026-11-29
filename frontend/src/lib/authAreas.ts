import { DEFAULT_OAUTH2_TOKEN_VARIABLE } from '@/lib/oauth2'
import type { AuthConfig } from '@/lib/authInjector'
import type { AuthArea, AuthLogin, AuthLoginAuthType } from '@/types/authArea'
import type { Endpoint, EndpointAuthType } from '@/types/endpoint'
import type { Folder } from '@/types/folder'

export const AUTH_LOGIN_TYPE_LABELS: Record<AuthLoginAuthType, string> = {
  none: 'No Auth',
  bearer: 'Bearer Token',
  basic: 'Basic Auth',
  api_key: 'API Key',
  oauth2: 'OAuth 2.0',
}

/** Which area each folder and endpoint is a target of; each is a target of at most one area (ADR 039 §1). */
export interface AuthAreaTargetIndex {
  byFolder: Map<string, string>
  byEndpoint: Map<string, string>
  defaultAreaId: string | null
}

export function buildTargetIndex(areas: AuthArea[]): AuthAreaTargetIndex {
  const byFolder = new Map<string, string>()
  const byEndpoint = new Map<string, string>()
  for (const area of areas) {
    for (const id of area.folder_ids) byFolder.set(id, area.id)
    for (const id of area.endpoint_ids) byEndpoint.set(id, area.id)
  }
  return { byFolder, byEndpoint, defaultAreaId: areas.find((a) => a.is_default)?.id ?? null }
}

/** The area that governs an endpoint (ADR 039 §1): the endpoint's own target, else the nearest
 *  folder target walking up its folder ancestors, else the default area. */
export function governingAreaId(
  endpoint: Pick<Endpoint, 'id' | 'folder_id'>,
  index: AuthAreaTargetIndex,
  foldersById: Map<string, Folder>,
): string | null {
  const own = index.byEndpoint.get(endpoint.id)
  if (own) return own
  const seen = new Set<string>()
  let folderId = endpoint.folder_id
  while (folderId && !seen.has(folderId)) {
    seen.add(folderId)
    const area = index.byFolder.get(folderId)
    if (area) return area
    folderId = foldersById.get(folderId)?.parent_id ?? null
  }
  return index.defaultAreaId
}

/** The viewer's active login in an area (ADR 039 §3): their selection, else the area's first login. */
export function activeLoginOf(area: AuthArea): AuthLogin | null {
  return area.logins.find((login) => login.id === area.active_login_id) ?? area.logins[0] ?? null
}

/** The project's *Default* login: the default area's first login, which the migration built from
 *  the old Default Auth (ADR 039 §10). */
export function defaultLoginOf(areas: AuthArea[]): AuthLogin | null {
  return areas.find((area) => area.is_default)?.logins[0] ?? null
}

/** The stored name a project's default area starts with (`AuthArea::DEFAULT_NAME`). */
const DEFAULT_AREA_STORED_NAME = 'Everything else'

/** The name the login menu shows for an area: the default area that still carries its stock name
 *  reads **All endpoints**; a name its owner chose, and every other area's, is shown as stored. */
export function areaMenuLabel(area: Pick<AuthArea, 'name' | 'is_default'>): string {
  return area.is_default && area.name === DEFAULT_AREA_STORED_NAME ? 'All endpoints' : area.name
}

/**
 * What a login sends, ready for `buildAuthHeaders`. A login's token comes from its own token
 * variable, never another login's (ADR 039 §4): an empty Bearer token reads `{{token_variable_key}}`
 * (the Default login's is `token`, the old fallback), and an OAuth 2.0 login with no Token Variable
 * stores its token in the login's own variable. The Default login keeps `oauth2_access_token`
 * there, where its token was before logins existed.
 */
export function loginAuthConfig(login: AuthLogin, isDefaultLogin: boolean): AuthConfig | null {
  if (login.auth_type === 'none') return null
  const config: AuthConfig = { ...((login.auth_config ?? {}) as unknown as AuthConfig), type: login.auth_type }
  if (config.type === 'bearer' && !config.token && !config.tokenVariable) {
    config.token = `{{${login.token_variable_key}}}`
  }
  if (config.type === 'oauth2' && !config.token_variable?.trim()) {
    config.token_variable = isDefaultLogin ? DEFAULT_OAUTH2_TOKEN_VARIABLE : login.token_variable_key
  }
  return config
}

/** What `inherit` resolves to for one request (ADR 039 §1): the viewer's active login in the area
 *  that governs the endpoint. */
export interface InheritedAuth {
  /** `undefined` while neither the areas nor the project have loaded. */
  authType: EndpointAuthType | null | undefined
  authConfig: AuthConfig | null | undefined
  /** `null` until the areas load; the project's Default login is sent meanwhile. */
  login: AuthLogin | null
  area: AuthArea | null
  /** `Tenant API · Seller`, once the project has more than one login; `null` with one, so a
   *  project that added nothing reads as it did before areas. */
  label: string | null
}

interface InheritedAuthSources {
  areas: AuthArea[] | undefined
  folders: Folder[] | undefined
  endpoints: Pick<Endpoint, 'id' | 'folder_id'>[] | undefined
  /** The project's default-auth fields, served from the Default login: used until the areas load. */
  projectDefault: { authType: EndpointAuthType | null | undefined; authConfig: AuthConfig | null | undefined }
}

/** Resolves `inherit` for the endpoint `endpointId` (`null`: a request with no endpoint, such as a
 *  custom-URL Workflow step, which the default area governs). `runAsLoginId` is a Workflow step's
 *  **Run as** (ADR 039 §7): that login is sent instead of the active one; an id no area holds any
 *  more (deleted, or the areas not loaded yet) is ignored. */
export function resolveInheritedAuth(
  sources: InheritedAuthSources,
  endpointId: string | null | undefined,
  runAsLoginId?: string | null,
): InheritedAuth {
  const { areas } = sources
  if (!areas || areas.length === 0) {
    return { ...sources.projectDefault, login: null, area: null, label: null }
  }
  for (const candidate of runAsLoginId ? areas : []) {
    const pinned = candidate.logins.find((l) => l.id === runAsLoginId)
    if (pinned) return inheritedFromLogin(areas, candidate, pinned)
  }
  const index = buildTargetIndex(areas)
  const foldersById = new Map((sources.folders ?? []).map((folder) => [folder.id, folder]))
  const folderId = endpointId ? (sources.endpoints?.find((e) => e.id === endpointId)?.folder_id ?? null) : null
  const areaId = endpointId ? governingAreaId({ id: endpointId, folder_id: folderId }, index, foldersById) : index.defaultAreaId
  const defaultArea = areas.find((a) => a.is_default) ?? null
  const governing = areas.find((a) => a.id === areaId) ?? defaultArea
  // An area with no login yet sends the default area's login, what its endpoints sent before it
  // existed, so setting an area up step by step never breaks a teammate's requests.
  const area = governing && governing.logins.length > 0 ? governing : defaultArea
  const login = area ? activeLoginOf(area) : null
  if (!area || !login) return { authType: 'none', authConfig: null, login: null, area, label: null }
  return inheritedFromLogin(areas, area, login)
}

/** Whether a Workflow run's one-off **Run as** pick applies to a step
 *  (`UX-workflow-run-as-one-run-per-area`): only when the area the step resolves to without a pick
 *  holds that login, so steps in another area keep that area's active login. */
export function runAsAppliesTo(inherited: InheritedAuth, runAsLoginId: string | null | undefined): boolean {
  return !!runAsLoginId && (inherited.area?.logins.some((login) => login.id === runAsLoginId) ?? false)
}

function inheritedFromLogin(areas: AuthArea[], area: AuthArea, login: AuthLogin): InheritedAuth {
  const loginCount = areas.reduce((n, a) => n + a.logins.length, 0)
  return {
    authType: login.auth_type,
    authConfig: loginAuthConfig(login, defaultLoginOf(areas)?.id === login.id),
    login,
    area,
    label: loginCount > 1 ? `${areaMenuLabel(area)} · ${login.name}` : null,
  }
}

/** The logins a step's **Run as** offers (ADR 039 §7): the logins of the step endpoint's area first,
 *  then every other area's; a custom-URL step (`governing` null) lists them all, in area order. */
export function runAsGroups(areas: AuthArea[], governing: AuthArea | null): AuthArea[] {
  const withLogins = areas.filter((area) => area.logins.length > 0)
  if (!governing) return withLogins
  return [...withLogins.filter((a) => a.id === governing.id), ...withLogins.filter((a) => a.id !== governing.id)]
}

/** The area the top-bar switcher shows (ADR 039 §6): the one governing the active tab's endpoint,
 *  else the first area with more than one login, else the default area. */
export function switcherArea(areas: AuthArea[], governing: AuthArea | null): AuthArea | null {
  if (governing && governing.logins.length > 0) return governing
  return areas.find((area) => area.logins.length > 1) ?? areas.find((area) => area.is_default) ?? null
}

/** Whether a login logs in by itself (ADR 016's automation): a login endpoint and a token path. */
export function hasLoginAutomation(login: AuthLogin | null | undefined): login is AuthLogin {
  return !!(login?.login_endpoint_id && login.token_path?.trim())
}

/**
 * The picker's owner labels (`UX-area-picker-owner-labels`): for each folder or endpoint that
 * another area covers today, that area's name, so ticking it can't quietly move it out of another
 * area. Labels sit where ownership changes: a row whose parent already shows the same owner, or has
 * the same one, gets none, so a folder of the default area doesn't label every endpoint inside it.
 */
export function ownerLabels(
  areaId: string,
  areas: AuthArea[],
  folders: Pick<Folder, 'id' | 'parent_id'>[],
  endpoints: Pick<Endpoint, 'id' | 'folder_id'>[],
): Map<string, string> {
  const index = buildTargetIndex(areas)
  const names = new Map(areas.map((a) => [a.id, areaMenuLabel(a)]))
  const foldersById = new Map(folders.map((f) => [f.id, f]))

  const folderOwner = (folderId: string | null): string | null => {
    const seen = new Set<string>()
    let id = folderId
    while (id && !seen.has(id)) {
      seen.add(id)
      const owner = index.byFolder.get(id)
      if (owner) return owner
      id = foldersById.get(id)?.parent_id ?? null
    }
    return index.defaultAreaId
  }

  const labels = new Map<string, string>()
  const label = (rowId: string, owner: string | null, parentOwner: string | null) => {
    const name = owner && owner !== areaId && owner !== parentOwner ? names.get(owner) : undefined
    if (name) labels.set(rowId, name)
  }
  for (const folder of folders) {
    label(folder.id, folderOwner(folder.id), folder.parent_id ? folderOwner(folder.parent_id) : null)
  }
  for (const endpoint of endpoints) {
    label(endpoint.id, governingAreaId(endpoint, index, foldersById as Map<string, Folder>), endpoint.folder_id ? folderOwner(endpoint.folder_id) : null)
  }
  return labels
}

/**
 * Turns a picked set of endpoints into an area's targets. A folder whose every endpoint is picked
 * becomes a folder target (the topmost such folder), so endpoints a sync push adds to it later are
 * covered too; any other picked endpoint becomes an endpoint target. Unpicked endpoints inside a
 * folder that another area holds through a nearer target (a subfolder or the endpoint itself) don't
 * count against the folder, so saving the picker unchanged keeps the folder target. A folder or endpoint inside a
 * picked folder that another area targets, and that is picked, is named as well, or that area's
 * nearer target would keep it. A folder target of this area with nothing else to pick (empty, only
 * local-only endpoints, or only endpoints another area holds) is kept.
 */
export function targetsFromSelection(
  areaId: string,
  selectedEndpointIds: Set<string>,
  folders: Folder[],
  endpoints: Pick<Endpoint, 'id' | 'folder_id'>[],
  index: AuthAreaTargetIndex,
): { folder_ids: string[]; endpoint_ids: string[] } {
  const foldersById = new Map(folders.map((f) => [f.id, f]))
  const ownedElsewhere = (map: Map<string, string>, id: string) => {
    const owner = map.get(id)
    return owner !== undefined && owner !== areaId
  }

  // Per folder: the endpoints under it that count towards "every endpoint picked": all of them except
  // those another area holds through a target strictly inside that folder and that aren't picked
  // (picking one moves it here).
  const countedIn = new Map<string, string[]>()
  for (const endpoint of endpoints) {
    // Walk up from the endpoint; once a target is passed, every folder above it is governed through
    // that target, so the endpoint counts there only if the target is this area's.
    let heldElsewhere = ownedElsewhere(index.byEndpoint, endpoint.id)
    let targetPassed = index.byEndpoint.has(endpoint.id)
    const seen = new Set<string>()
    let folderId = endpoint.folder_id
    while (folderId && !seen.has(folderId)) {
      seen.add(folderId)
      if (!heldElsewhere || selectedEndpointIds.has(endpoint.id)) countedIn.set(folderId, [...(countedIn.get(folderId) ?? []), endpoint.id])
      if (!targetPassed && index.byFolder.has(folderId)) {
        targetPassed = true
        heldElsewhere = ownedElsewhere(index.byFolder, folderId)
      }
      folderId = foldersById.get(folderId)?.parent_id ?? null
    }
  }

  const fullyPicked = new Set<string>()
  for (const folder of folders) {
    const ids = countedIn.get(folder.id) ?? []
    const allPicked = ids.every((id) => selectedEndpointIds.has(id))
    if (allPicked && (ids.length > 0 || index.byFolder.get(folder.id) === areaId)) fullyPicked.add(folder.id)
  }

  const folderIds: string[] = []
  for (const folder of folders) {
    if (!fullyPicked.has(folder.id)) continue
    const parentPicked = folder.parent_id !== null && fullyPicked.has(folder.parent_id)
    if (!parentPicked) {
      folderIds.push(folder.id)
    } else if (ownedElsewhere(index.byFolder, folder.id) && (countedIn.get(folder.id) ?? []).length > 0) {
      // A picked folder another area holds inside a picked folder: name it, so it moves here.
      folderIds.push(folder.id)
    }
  }

  const endpointIds: string[] = []
  for (const endpoint of endpoints) {
    if (!selectedEndpointIds.has(endpoint.id)) continue
    const inPickedFolder = endpoint.folder_id !== null && fullyPicked.has(endpoint.folder_id)
    if (!inPickedFolder || ownedElsewhere(index.byEndpoint, endpoint.id)) endpointIds.push(endpoint.id)
  }

  return { folder_ids: folderIds, endpoint_ids: endpointIds }
}
