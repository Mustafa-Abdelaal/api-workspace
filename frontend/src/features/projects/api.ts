import { apiFetch } from '@/lib/api'
import type { IntegrationUserToken, Project, ProjectDefaultHeader, ProjectIntegration, ProjectMember } from '@/types/project'
import type { EndpointAuthType } from '@/types/endpoint'
import type { OpenApiImportResult } from '@/types/openApiImport'
import type {
  AuthArea,
  AuthLogin,
  CreateAuthAreaPayload,
  CreateAuthLoginPayload,
  UpdateAuthAreaPayload,
  UpdateAuthLoginPayload,
} from '@/types/authArea'
import type { ContractRemovalPreview, SourceEnvironments } from '@/types/sourceEnvironments'
import type { IntegrationReadiness } from '@/types/integrationReadiness'
import type { OpenApiImportBody } from '@/lib/importOpenApi'

interface ProjectListResponse {
  data: Project[]
}

interface ProjectResponse {
  data: Project
}

interface ProjectDefaultHeaderListResponse {
  data: ProjectDefaultHeader[]
}

interface ProjectDefaultHeaderResponse {
  data: ProjectDefaultHeader
}

interface ProjectMemberListResponse {
  data: ProjectMember[]
}

interface ProjectMemberResponse {
  data: ProjectMember
}

interface ProjectIntegrationListResponse {
  data: ProjectIntegration[]
}

interface ProjectIntegrationResponse {
  data: ProjectIntegration
}

interface UserSearchResponse {
  data: { id: string; name: string; email: string }[]
}

export interface CreateProjectPayload {
  name: string
  description?: string | null
  base_url?: string | null
  default_auth_type?: EndpointAuthType
  default_auth_config?: Record<string, string> | null
}

export interface UpdateProjectPayload {
  name?: string
  description?: string | null
  base_url?: string | null
  default_auth_type?: EndpointAuthType
  default_auth_config?: Record<string, string> | null
}

export interface CreateProjectDefaultHeaderPayload {
  key: string
  value: string
  order?: number
}

export interface UpdateProjectDefaultHeaderPayload {
  key?: string
  value?: string
  order?: number
}

export type AddProjectMemberPayload =
  | { user_id: string; role: string }
  | { name: string; email: string; role: string }

/** At least one field. `can_edit` is the member's desired effective edit right; the server
 * stores an override only while it differs from the role's default (ADR 025). */
export interface UpdateProjectMemberPayload {
  role?: string
  can_edit?: boolean
}

export async function listProjects(): Promise<Project[]> {
  const res = await apiFetch<ProjectListResponse>('/projects')
  return res.data
}

export async function createProject(payload: CreateProjectPayload): Promise<Project> {
  const res = await apiFetch<ProjectResponse>('/projects', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateProject(id: string, payload: UpdateProjectPayload): Promise<Project> {
  const res = await apiFetch<ProjectResponse>(`/projects/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteProject(id: string): Promise<void> {
  await apiFetch<void>(`/projects/${id}`, { method: 'DELETE' })
}

// ── Default Headers ───────────────────────────────────────────────────────────

export async function listProjectDefaultHeaders(projectId: string): Promise<ProjectDefaultHeader[]> {
  const res = await apiFetch<ProjectDefaultHeaderListResponse>(`/projects/${projectId}/default-headers`)
  return res.data
}

export async function createProjectDefaultHeader(
  projectId: string,
  payload: CreateProjectDefaultHeaderPayload,
): Promise<ProjectDefaultHeader> {
  const res = await apiFetch<ProjectDefaultHeaderResponse>(`/projects/${projectId}/default-headers`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateProjectDefaultHeader(
  headerId: string,
  payload: UpdateProjectDefaultHeaderPayload,
): Promise<ProjectDefaultHeader> {
  const res = await apiFetch<ProjectDefaultHeaderResponse>(`/default-headers/${headerId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteProjectDefaultHeader(headerId: string): Promise<void> {
  await apiFetch<void>(`/default-headers/${headerId}`, { method: 'DELETE' })
}

// ── Auth areas and logins (ADR 039) ───────────────────────────────────────────

export async function listAuthAreas(projectId: string): Promise<AuthArea[]> {
  const res = await apiFetch<{ data: AuthArea[] }>(`/projects/${projectId}/auth-areas`)
  return res.data
}

export async function createAuthArea(projectId: string, payload: CreateAuthAreaPayload): Promise<AuthArea> {
  const res = await apiFetch<{ data: AuthArea }>(`/projects/${projectId}/auth-areas`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateAuthArea(areaId: string, payload: UpdateAuthAreaPayload): Promise<AuthArea> {
  const res = await apiFetch<{ data: AuthArea }>(`/auth-areas/${areaId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteAuthArea(areaId: string): Promise<void> {
  await apiFetch<void>(`/auth-areas/${areaId}`, { method: 'DELETE' })
}

export async function createAuthLogin(areaId: string, payload: CreateAuthLoginPayload): Promise<AuthLogin> {
  const res = await apiFetch<{ data: AuthLogin }>(`/auth-areas/${areaId}/auth-logins`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateAuthLogin(loginId: string, payload: UpdateAuthLoginPayload): Promise<AuthLogin> {
  const res = await apiFetch<{ data: AuthLogin }>(`/auth-logins/${loginId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteAuthLogin(loginId: string): Promise<void> {
  await apiFetch<void>(`/auth-logins/${loginId}`, { method: 'DELETE' })
}

/** Makes the login the caller's own active login in its area (ADR 039 §3); returns that area. */
export async function activateAuthLogin(loginId: string): Promise<AuthArea> {
  const res = await apiFetch<{ data: AuthArea }>(`/auth-logins/${loginId}/activate`, { method: 'POST' })
  return res.data
}

// ── Integrations ──────────────────────────────────────────────────────────────

export async function listProjectIntegrations(projectId: string): Promise<ProjectIntegration[]> {
  const res = await apiFetch<ProjectIntegrationListResponse>(`/projects/${projectId}/integrations`)
  return res.data
}

export async function createProjectIntegration(projectId: string, key: string): Promise<ProjectIntegration> {
  const res = await apiFetch<ProjectIntegrationResponse>(`/projects/${projectId}/integrations`, {
    method: 'POST',
    body: JSON.stringify({ key }),
  })
  return res.data
}

export async function rotateProjectIntegrationToken(integrationId: string): Promise<ProjectIntegration> {
  const res = await apiFetch<ProjectIntegrationResponse>(`/integrations/${integrationId}/rotate-token`, { method: 'POST' })
  return res.data
}

export async function deleteProjectIntegration(integrationId: string): Promise<void> {
  await apiFetch<void>(`/integrations/${integrationId}`, { method: 'DELETE' })
}

// ── Personal sync codes (ADR 037 §2) ──────────────────────────────────────────

/** The owner gets every member's code row; anyone else only their own. Never the secret. */
export async function listIntegrationUserTokens(integrationId: string): Promise<IntegrationUserToken[]> {
  const res = await apiFetch<{ data: IntegrationUserToken[] }>(`/integrations/${integrationId}/user-tokens`)
  return res.data
}

export async function createIntegrationUserToken(integrationId: string): Promise<IntegrationUserToken> {
  const res = await apiFetch<{ data: IntegrationUserToken }>(`/integrations/${integrationId}/user-tokens`, { method: 'POST' })
  return res.data
}

export async function rotateIntegrationUserToken(userTokenId: string): Promise<IntegrationUserToken> {
  const res = await apiFetch<{ data: IntegrationUserToken }>(`/user-tokens/${userTokenId}/rotate`, { method: 'POST' })
  return res.data
}

export async function deleteIntegrationUserToken(userTokenId: string): Promise<void> {
  await apiFetch<void>(`/user-tokens/${userTokenId}`, { method: 'DELETE' })
}

export async function getSourceEnvironments(projectId: string): Promise<SourceEnvironments> {
  const res = await apiFetch<{ data: SourceEnvironments }>(`/projects/${projectId}/source-environments`)
  return res.data
}

export async function getContractRemovalPreview(integrationId: string, contractId: string): Promise<ContractRemovalPreview> {
  const res = await apiFetch<{ data: ContractRemovalPreview }>(`/integrations/${integrationId}/contracts/${contractId}/removal-preview`)
  return res.data
}

export async function getIntegrationReadiness(integrationId: string): Promise<IntegrationReadiness> {
  const res = await apiFetch<{ data: IntegrationReadiness }>(`/integrations/${integrationId}/readiness`)
  return res.data
}

/** `allowMassDelete` confirms a removal that deletes more than the safety net allows (ADR 037 §5);
 *  without it such a removal is a 409. */
export async function deleteIntegrationContract(integrationId: string, contractId: string, allowMassDelete = false): Promise<void> {
  const query = allowMassDelete ? '?allow_mass_delete=1' : ''
  await apiFetch<void>(`/integrations/${integrationId}/contracts/${contractId}${query}`, { method: 'DELETE' })
}

// ── Members ───────────────────────────────────────────────────────────────────

export async function listProjectMembers(projectId: string): Promise<ProjectMember[]> {
  const res = await apiFetch<ProjectMemberListResponse>(`/projects/${projectId}/members`)
  return res.data
}

export async function addProjectMember(
  projectId: string,
  payload: AddProjectMemberPayload,
): Promise<ProjectMember> {
  const res = await apiFetch<ProjectMemberResponse>(`/projects/${projectId}/members`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateProjectMember(
  memberId: string,
  payload: UpdateProjectMemberPayload,
): Promise<ProjectMember> {
  const res = await apiFetch<ProjectMemberResponse>(`/members/${memberId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function removeProjectMember(memberId: string): Promise<void> {
  await apiFetch<void>(`/members/${memberId}`, { method: 'DELETE' })
}

// ── User Search ───────────────────────────────────────────────────────────────

export async function searchUsers(q: string): Promise<{ id: string; name: string; email: string }[]> {
  const res = await apiFetch<UserSearchResponse>(`/users?q=${encodeURIComponent(q)}`)
  return res.data
}

// ── OpenAPI file import ───────────────────────────────────────────────────────

export type OpenApiImportTarget = { mode: 'existing'; projectId: string } | { mode: 'new'; name: string }

/** Runs the OpenAPI importer as the signed-in user (ADR 028 §1). A dry run is the real import rolled
 *  back; a new project is created in the same transaction as the import. `override` resets every
 *  endpoint the file has to it, discarding edits (ADR 033). */
export async function importOpenApi(
  target: OpenApiImportTarget,
  body: OpenApiImportBody,
  dryRun: boolean,
  override: boolean,
): Promise<OpenApiImportResult> {
  const res = await apiFetch<{ data: OpenApiImportResult }>(
    target.mode === 'existing' ? `/projects/${target.projectId}/openapi-import` : '/openapi-import',
    {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        dry_run: dryRun,
        override,
        ...(target.mode === 'new' && { name: target.name }),
      }),
    },
  )
  return res.data
}
