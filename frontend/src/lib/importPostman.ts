import { createProject } from '@/features/projects/api'
import { createFolder } from '@/features/folders/api'
import { createEndpoint } from '@/features/endpoints/api'
import { createDTO } from '@/features/dtos/api'
import { createFieldForDTO } from '@/features/fields/api'
import { createExample } from '@/features/examples/api'
import {
  createEnvironment,
  createEnvironmentVariable,
} from '@/features/variables/api'
import { createProjectVariable } from '@/features/variables/api'
import type { HttpMethod } from '@/types/endpoint'
import type { FieldType } from '@/types/field'

// ── Postman raw shapes (parsed from unknown JSON) ─────────────────────────────

interface PostmanHeader {
  key: string
  value: string
  disabled?: boolean
}

interface PostmanUrlObj {
  raw?: string
  path?: string[]
}

interface PostmanBodyFormRow {
  key: string
  value?: string
  disabled?: boolean
}

interface PostmanBody {
  mode: string
  raw?: string
  formdata?: PostmanBodyFormRow[]
  urlencoded?: PostmanBodyFormRow[]
}

interface PostmanAuth {
  type: string
}

interface PostmanResponse {
  name?: string
  code?: number
  body?: string | null
  header?: PostmanHeader[]
}

interface PostmanRequest {
  method?: string
  header?: PostmanHeader[]
  url?: PostmanUrlObj | string
  body?: PostmanBody | null
  auth?: PostmanAuth | null
}

interface PostmanItem {
  name?: string
  item?: PostmanItem[]
  request?: PostmanRequest
  response?: PostmanResponse[]
}

interface PostmanCollectionVar {
  key: string
  value?: string
  disabled?: boolean
}

interface PostmanCollection {
  info: { name: string; schema: string }
  item: PostmanItem[]
  variable?: PostmanCollectionVar[]
}

interface PostmanEnvValue {
  key: string
  value?: string
  enabled?: boolean
}

interface PostmanEnvironment {
  name?: string
  values?: PostmanEnvValue[]
}

// ── ImportPlan intermediate representation ────────────────────────────────────

export interface ImportPlanFolder {
  _id: string
  name: string
  parentId: string | null
  depth: number
}

export interface ImportPlanField {
  name: string
  type: FieldType
}

export interface ImportPlanExample {
  name: string
  statusCode: number
  responseBody: Record<string, unknown> | null
}

export interface ImportPlanEndpoint {
  name: string
  method: HttpMethod
  path: string
  authType: 'bearer' | 'none'
  folderId: string | null
  dtoFields: ImportPlanField[]
  examples: ImportPlanExample[]
}

export interface ImportPlanVariable {
  key: string
  value: string | null
}

export interface ImportPlan {
  collectionName: string
  folders: ImportPlanFolder[]
  endpoints: ImportPlanEndpoint[]
  collectionVariables: ImportPlanVariable[]
  environmentName: string | null
  environmentVariables: ImportPlanVariable[]
}

export interface ImportResult {
  projectId: string
  folderCount: number
  endpointCount: number
  dtoCount: number
  exampleCount: number
  variableCount: number
}

export type ImportProgressCallback = (label: string, done: number, total: number) => void

export type ImportDestination =
  | { mode: 'new'; name: string }
  | { mode: 'existing'; projectId: string }

// ── File-type detection ───────────────────────────────────────────────────────

export function detectFileType(parsed: unknown): 'collection' | 'environment' | 'unknown' {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'unknown'
  const obj = parsed as Record<string, unknown>
  // Accept any object with an `info` field and an `item` array — the two invariants
  // present in every Postman collection export regardless of schema version.
  if (obj.info && Array.isArray(obj.item)) return 'collection'
  // Fallback: schema string alone (older detection path)
  if (obj.info && typeof (obj.info as Record<string, unknown>).schema === 'string') {
    return 'collection'
  }
  if (Array.isArray(obj.values)) return 'environment'
  return 'unknown'
}

// ── Plan building ─────────────────────────────────────────────────────────────

function normalizeMethod(raw: string | undefined): HttpMethod {
  const m = (raw ?? 'GET').toUpperCase()
  const valid: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  return valid.includes(m as HttpMethod) ? (m as HttpMethod) : 'GET'
}

function extractPath(url: PostmanUrlObj | string | undefined): string {
  if (!url) return '/'
  if (typeof url === 'string') return url
  return url.raw ?? (url.path ? '/' + url.path.join('/') : '/')
}

function inferFieldType(value: unknown): FieldType {
  if (Array.isArray(value)) return 'array'
  if (value === null || value === undefined) return 'string'
  switch (typeof value) {
    case 'number': return Number.isInteger(value) ? 'integer' : 'number'
    case 'boolean': return 'boolean'
    case 'object': return 'object'
    default: return 'string'
  }
}

function extractDTOFields(body: PostmanBody | null | undefined): ImportPlanField[] {
  if (!body) return []

  if (body.mode === 'raw' && body.raw) {
    try {
      const parsed = JSON.parse(body.raw) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return Object.entries(parsed as Record<string, unknown>).map(([name, value]) => ({
          name,
          type: inferFieldType(value),
        }))
      }
    } catch {
      return []
    }
  }

  const rows =
    body.mode === 'formdata' ? (body.formdata ?? []) :
    body.mode === 'urlencoded' ? (body.urlencoded ?? []) :
    []

  return rows
    .filter((r) => !r.disabled && r.key)
    .map((r) => ({ name: r.key, type: 'string' as FieldType }))
}

function extractExamples(responses: PostmanResponse[] | undefined): ImportPlanExample[] {
  if (!responses) return []
  return responses.map((r) => {
    let responseBody: Record<string, unknown> | null = null
    if (r.body) {
      try {
        const parsed = JSON.parse(r.body) as unknown
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          responseBody = parsed as Record<string, unknown>
        }
      } catch {
        // Non-JSON body — skip
      }
    }
    return {
      name: r.name ?? 'Example',
      statusCode: r.code ?? 200,
      responseBody,
    }
  })
}

// Backend folders support at most 2 levels (root, then one level of sub-folders —
// see FolderService::enforceMaxDepth). Anything nested deeper is flattened onto the
// deepest creatable folder, with the excess folder names prepended to descendant names.
const MAX_FOLDER_DEPTH = 2

function traverseItems(
  items: PostmanItem[],
  parentFolderId: string | null,
  depth: number,
  folders: ImportPlanFolder[],
  endpoints: ImportPlanEndpoint[],
  nextId: () => string,
  namePrefix: string[] = [],
): void {
  for (const item of items) {
    if (Array.isArray(item.item)) {
      // Folder — skip if name missing or no child requests at any depth
      if (!item.name || item.item.length === 0) continue
      if (depth < MAX_FOLDER_DEPTH) {
        const folderId = nextId()
        folders.push({ _id: folderId, name: item.name, parentId: parentFolderId, depth })
        traverseItems(item.item, folderId, depth + 1, folders, endpoints, nextId, [])
      } else {
        // Too deep to create as a real folder — flatten into the parent folder and
        // carry the folder name forward as a prefix for whatever it contains.
        traverseItems(item.item, parentFolderId, depth + 1, folders, endpoints, nextId, [
          ...namePrefix,
          item.name,
        ])
      }
    } else if (item.request) {
      const req = item.request
      const baseName = item.name ?? 'Untitled'
      const name = namePrefix.length > 0 ? `${namePrefix.join(' / ')} / ${baseName}` : baseName
      endpoints.push({
        name,
        method: normalizeMethod(req.method),
        path: extractPath(req.url),
        authType: req.auth?.type === 'bearer' ? 'bearer' : 'none',
        folderId: parentFolderId,
        dtoFields: extractDTOFields(req.body),
        examples: extractExamples(item.response),
      })
    }
  }
}

export function buildImportPlan(
  collectionJson: unknown,
  environmentJson: unknown | null,
): ImportPlan {
  const col = collectionJson as PostmanCollection
  const schema = col?.info?.schema ?? ''
  if (!schema.includes('v2.1') && !schema.includes('v2.0')) {
    throw new Error(
      schema
        ? `Unsupported collection schema: "${schema}". Export as Postman Collection v2.1 or v2.0.`
        : 'No schema field found in collection info. Export as Postman Collection v2.1 format.',
    )
  }

  let _counter = 0
  const nextId = () => `f${++_counter}`
  const folders: ImportPlanFolder[] = []
  const endpoints: ImportPlanEndpoint[] = []
  traverseItems(col.item ?? [], null, 0, folders, endpoints, nextId)

  const collectionVariables: ImportPlanVariable[] = (col.variable ?? [])
    .filter((v) => !v.disabled && v.key)
    .map((v) => ({ key: v.key, value: v.value ?? null }))

  let environmentName: string | null = null
  let environmentVariables: ImportPlanVariable[] = []

  if (environmentJson) {
    const env = environmentJson as PostmanEnvironment
    environmentName = env.name ?? 'Imported Environment'
    environmentVariables = (env.values ?? [])
      .filter((v) => v.enabled !== false && v.key)
      .map((v) => ({ key: v.key, value: v.value ?? null }))
  }

  return {
    collectionName: col.info.name,
    folders,
    endpoints,
    collectionVariables,
    environmentName,
    environmentVariables,
  }
}

export function planCounts(plan: ImportPlan) {
  return {
    folders: plan.folders.length,
    endpoints: plan.endpoints.length,
    examples: plan.endpoints.reduce((n, e) => n + e.examples.length, 0),
    variables: plan.collectionVariables.length + plan.environmentVariables.length,
  }
}

// ── Import orchestration ──────────────────────────────────────────────────────

export async function executeImport(
  plan: ImportPlan,
  destination: ImportDestination,
  onStep: ImportProgressCallback,
): Promise<ImportResult> {
  const result: ImportResult = {
    projectId: '',
    folderCount: 0,
    endpointCount: 0,
    dtoCount: 0,
    exampleCount: 0,
    variableCount: 0,
  }

  const endpointsWithDTO = plan.endpoints.filter((e) => e.dtoFields.length > 0)
  const totalExamples = plan.endpoints.reduce((n, e) => n + e.examples.length, 0)
  const hasEnv = plan.environmentName != null && plan.environmentVariables.length > 0
  const hasCollVars = plan.collectionVariables.length > 0

  let done = 0
  const total =
    (destination.mode === 'new' ? 1 : 0) +
    plan.folders.length +
    plan.endpoints.length +
    endpointsWithDTO.length +
    totalExamples +
    (hasCollVars ? 1 : 0) +
    (hasEnv ? 1 : 0)

  function step(label: string) {
    done++
    onStep(label, done, total)
  }

  // ── Step 1: Project ──────────────────────────────────────────────────────
  let projectId: string
  if (destination.mode === 'new') {
    const project = await createProject({ name: destination.name })
    projectId = project.id
    step('Created project')
  } else {
    projectId = destination.projectId
  }
  result.projectId = projectId

  // ── Step 2: Folders (sorted by depth — parents always before children) ───
  const folderIdMap = new Map<string, string>()
  const sortedFolders = [...plan.folders].sort((a, b) => a.depth - b.depth)

  for (const folder of sortedFolders) {
    const parentApiId = folder.parentId ? (folderIdMap.get(folder.parentId) ?? null) : null
    const created = await createFolder(projectId, {
      name: folder.name,
      parent_id: parentApiId,
    })
    folderIdMap.set(folder._id, created.id)
    result.folderCount++
    step(`Created folder "${folder.name}"`)
  }

  // ── Step 3: Endpoints, DTOs, Examples ───────────────────────────────────
  for (const ep of plan.endpoints) {
    const folderApiId = ep.folderId ? (folderIdMap.get(ep.folderId) ?? null) : null
    const created = await createEndpoint(projectId, {
      method: ep.method,
      path: ep.path,
      name: ep.name,
      auth_type: ep.authType,
      folder_id: folderApiId,
    })
    result.endpointCount++
    step(`Created endpoint "${ep.name}"`)

    if (ep.dtoFields.length > 0) {
      const dto = await createDTO(created.id, {})
      for (const field of ep.dtoFields) {
        await createFieldForDTO(dto.id, {
          name: field.name,
          type: field.type,
          required: false,
        })
      }
      result.dtoCount++
      step(`Created DTO for "${ep.name}"`)
    }

    for (const ex of ep.examples) {
      await createExample(created.id, {
        name: ex.name,
        response_status_code: ex.statusCode,
        response_body: ex.responseBody,
      })
      result.exampleCount++
      step(`Created example "${ex.name}"`)
    }
  }

  // ── Step 4: Collection variables → project variables ─────────────────────
  if (plan.collectionVariables.length > 0) {
    for (const v of plan.collectionVariables) {
      await createProjectVariable(projectId, { key: v.key, value: v.value })
      result.variableCount++
    }
    step(`Created ${plan.collectionVariables.length} project variable${plan.collectionVariables.length === 1 ? '' : 's'}`)
  }

  // ── Step 5: Environment + variables ──────────────────────────────────────
  if (plan.environmentName && plan.environmentVariables.length > 0) {
    const env = await createEnvironment(projectId, { name: plan.environmentName })
    for (const v of plan.environmentVariables) {
      await createEnvironmentVariable(env.id, { key: v.key, value: v.value })
      result.variableCount++
    }
    step(`Created environment "${plan.environmentName}"`)
  }

  return result
}
