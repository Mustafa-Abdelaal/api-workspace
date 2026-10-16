import { apiFetch } from '@/lib/api'
import type {
  ProjectVariable,
  Environment,
  EnvironmentVariable,
  EnvironmentAuthConfig,
  GlobalVariable,
  VariableOverride,
} from '@/types/variable'

// ── Project Variables ─────────────────────────────────────────────────────────

interface PVResponse { data: ProjectVariable }
interface PVListResponse { data: ProjectVariable[] }

export async function listProjectVariables(projectId: string): Promise<ProjectVariable[]> {
  const res = await apiFetch<PVListResponse>(`/projects/${projectId}/variables`)
  return res.data
}

export async function createProjectVariable(
  projectId: string,
  payload: { key: string; value: string | null },
): Promise<ProjectVariable> {
  const res = await apiFetch<PVResponse>(`/projects/${projectId}/variables`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateProjectVariable(
  id: string,
  payload: { key?: string; value?: string | null },
): Promise<ProjectVariable> {
  const res = await apiFetch<PVResponse>(`/project-variables/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteProjectVariable(id: string): Promise<void> {
  await apiFetch<void>(`/project-variables/${id}`, { method: 'DELETE' })
}

// ── Global Variables (private to the signed-in user) ─────────────────────────

interface GVResponse { data: GlobalVariable }
interface GVListResponse { data: GlobalVariable[] }

export async function listGlobalVariables(): Promise<GlobalVariable[]> {
  const res = await apiFetch<GVListResponse>('/global-variables')
  return res.data
}

export async function createGlobalVariable(
  payload: { key: string; value: string | null },
): Promise<GlobalVariable> {
  const res = await apiFetch<GVResponse>('/global-variables', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateGlobalVariable(
  id: string,
  payload: { key?: string; value?: string | null },
): Promise<GlobalVariable> {
  const res = await apiFetch<GVResponse>(`/global-variables/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteGlobalVariable(id: string): Promise<void> {
  await apiFetch<void>(`/global-variables/${id}`, { method: 'DELETE' })
}

// ── Variable Overrides (private to the signed-in user, per project) ──────────

interface VOResponse { data: VariableOverride }
interface VOListResponse { data: VariableOverride[] }

export async function listVariableOverrides(projectId: string): Promise<VariableOverride[]> {
  const res = await apiFetch<VOListResponse>(`/projects/${projectId}/variable-overrides`)
  return res.data
}

export async function createVariableOverride(
  projectId: string,
  payload: { key: string; value: string | null; environment_id?: string | null },
): Promise<VariableOverride> {
  const res = await apiFetch<VOResponse>(`/projects/${projectId}/variable-overrides`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateVariableOverride(
  id: string,
  payload: { key?: string; value?: string | null; environment_id?: string | null },
): Promise<VariableOverride> {
  const res = await apiFetch<VOResponse>(`/variable-overrides/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteVariableOverride(id: string): Promise<void> {
  await apiFetch<void>(`/variable-overrides/${id}`, { method: 'DELETE' })
}

// ── Environments ──────────────────────────────────────────────────────────────

interface EnvResponse { data: Environment }
interface EnvListResponse { data: Environment[] }

export async function listEnvironments(projectId: string): Promise<Environment[]> {
  const res = await apiFetch<EnvListResponse>(`/projects/${projectId}/environments`)
  return res.data
}

export async function createEnvironment(
  projectId: string,
  payload: { name: string },
): Promise<Environment> {
  const res = await apiFetch<EnvResponse>(`/projects/${projectId}/environments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateEnvironment(
  id: string,
  payload: { name: string },
): Promise<Environment> {
  const res = await apiFetch<EnvResponse>(`/environments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteEnvironment(id: string): Promise<void> {
  await apiFetch<void>(`/environments/${id}`, { method: 'DELETE' })
}

export async function activateEnvironment(id: string): Promise<Environment> {
  const res = await apiFetch<EnvResponse>(`/environments/${id}/activate`, { method: 'POST' })
  return res.data
}

// ── Environment Variables ─────────────────────────────────────────────────────

interface EVResponse { data: EnvironmentVariable }
interface EVListResponse { data: EnvironmentVariable[] }

export async function listEnvironmentVariables(envId: string): Promise<EnvironmentVariable[]> {
  const res = await apiFetch<EVListResponse>(`/environments/${envId}/variables`)
  return res.data
}

export async function createEnvironmentVariable(
  envId: string,
  payload: { key: string; value: string | null },
): Promise<EnvironmentVariable> {
  const res = await apiFetch<EVResponse>(`/environments/${envId}/variables`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateEnvironmentVariable(
  id: string,
  payload: { key?: string; value?: string | null },
): Promise<EnvironmentVariable> {
  const res = await apiFetch<EVResponse>(`/environment-variables/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteEnvironmentVariable(id: string): Promise<void> {
  await apiFetch<void>(`/environment-variables/${id}`, { method: 'DELETE' })
}

// ── Environment Auth Config ─────────────────────────────────────────────────────

interface EACResponse { data: EnvironmentAuthConfig }

export async function getEnvironmentAuthConfig(envId: string): Promise<EnvironmentAuthConfig> {
  const res = await apiFetch<EACResponse>(`/environments/${envId}/auth-config`)
  return res.data
}

export async function updateEnvironmentAuthConfig(
  envId: string,
  payload: Partial<{
    login_endpoint_id: string | null
    token_path: string | null
    username: string | null
    password: string | null
    username_field: string
    password_field: string
    token_variable_key: string
  }>,
): Promise<EnvironmentAuthConfig> {
  const res = await apiFetch<EACResponse>(`/environments/${envId}/auth-config`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}
