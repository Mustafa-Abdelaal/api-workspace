import { apiFetch } from '@/lib/api'
import { setChosenNoEnvironment } from '@/lib/store'
import type {
  ProjectVariable,
  Environment,
  EnvironmentVariable,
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
  payload: { key: string; value: string | null; is_secret?: boolean | null },
): Promise<ProjectVariable> {
  const res = await apiFetch<PVResponse>(`/projects/${projectId}/variables`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateProjectVariable(
  id: string,
  payload: { key?: string; value?: string | null; is_secret?: boolean | null },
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
  payload: { key: string; value: string | null; is_secret?: boolean | null },
): Promise<GlobalVariable> {
  const res = await apiFetch<GVResponse>('/global-variables', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateGlobalVariable(
  id: string,
  payload: { key?: string; value?: string | null; is_secret?: boolean | null },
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
  payload: { key: string; value: string | null; is_secret?: boolean | null; environment_id?: string | null },
): Promise<VariableOverride> {
  const res = await apiFetch<VOResponse>(`/projects/${projectId}/variable-overrides`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateVariableOverride(
  id: string,
  payload: { key?: string; value?: string | null; is_secret?: boolean | null; environment_id?: string | null },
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
interface EnvListResponse { data: Environment[]; meta?: { no_environment_selected?: boolean } }

/** The list also carries this account's own "No Environment" choice (`meta.no_environment_selected`,
 *  ADR 037 §1). Only a `true` is copied into this browser's "chose No Environment" mirror
 *  (`setChosenNoEnvironment`), so the choice follows the account to a new browser or a later login. A
 *  `false` only means the server holds no such choice, so it never erases one this browser holds: ending
 *  a "none" choice happens where the user picks an environment. */
export async function listEnvironments(projectId: string): Promise<Environment[]> {
  const res = await apiFetch<EnvListResponse>(`/projects/${projectId}/environments`)
  if (res.meta?.no_environment_selected) setChosenNoEnvironment(projectId, true)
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

export async function duplicateEnvironment(id: string): Promise<Environment> {
  const res = await apiFetch<EnvResponse>(`/environments/${id}/duplicate`, { method: 'POST' })
  return res.data
}

export async function deleteEnvironment(id: string): Promise<void> {
  await apiFetch<void>(`/environments/${id}`, { method: 'DELETE' })
}

/** Saves "No Environment" as this account's selection in the project (ADR 037 §1). */
export async function deactivateEnvironment(projectId: string): Promise<void> {
  await apiFetch<EnvListResponse>(`/projects/${projectId}/environments/deselect`, { method: 'POST' })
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
  payload: { key: string; value: string | null; is_secret?: boolean | null },
): Promise<EnvironmentVariable> {
  const res = await apiFetch<EVResponse>(`/environments/${envId}/variables`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateEnvironmentVariable(
  id: string,
  payload: { key?: string; value?: string | null; is_secret?: boolean | null },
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
