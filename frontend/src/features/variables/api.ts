import { apiFetch } from '@/lib/api'
import type { ProjectVariable, Environment, EnvironmentVariable, EnvironmentAuthConfig } from '@/types/variable'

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
