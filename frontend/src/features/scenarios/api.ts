import { apiFetch } from '@/lib/api'
import type {
  ScenarioSuite,
  CreateScenarioSuitePayload,
  UpdateScenarioSuitePayload,
  ScenarioRun,
  CreateScenarioRunPayload,
} from '@/types/scenario'

interface ScenarioSuiteResponse {
  data: ScenarioSuite
}

interface ScenarioSuiteListResponse {
  data: ScenarioSuite[]
}

interface ScenarioRunResponse {
  data: ScenarioRun
}

interface ScenarioRunListResponse {
  data: ScenarioRun[]
}

export async function listScenarioSuites(projectId: string): Promise<ScenarioSuite[]> {
  const res = await apiFetch<ScenarioSuiteListResponse>(`/projects/${projectId}/scenario-suites`)
  return res.data
}

export async function createScenarioSuite(
  projectId: string,
  payload: CreateScenarioSuitePayload,
): Promise<ScenarioSuite> {
  const res = await apiFetch<ScenarioSuiteResponse>(`/projects/${projectId}/scenario-suites`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function updateScenarioSuite(
  id: string,
  payload: UpdateScenarioSuitePayload,
): Promise<ScenarioSuite> {
  const res = await apiFetch<ScenarioSuiteResponse>(`/scenario-suites/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
  return res.data
}

export async function deleteScenarioSuite(id: string): Promise<void> {
  await apiFetch<void>(`/scenario-suites/${id}`, { method: 'DELETE' })
}

/** Brings back a Workflow deleted within the last day, under its own id, with its steps and run history. */
export async function restoreScenarioSuite(id: string): Promise<ScenarioSuite> {
  const res = await apiFetch<ScenarioSuiteResponse>(`/scenario-suites/${id}/restore`, { method: 'POST' })
  return res.data
}

export async function duplicateScenarioSuite(id: string): Promise<ScenarioSuite> {
  const res = await apiFetch<ScenarioSuiteResponse>(`/scenario-suites/${id}/duplicate`, { method: 'POST' })
  return res.data
}

/** Records that the caller dismissed a detached step's note (ADR 037 §6.4); the step keeps its marker. */
export async function dismissDetachedStep(suiteId: string, stepId: string): Promise<ScenarioSuite> {
  const res = await apiFetch<ScenarioSuiteResponse>(`/scenario-suites/${suiteId}/steps/${stepId}/dismiss-detached`, { method: 'POST' })
  return res.data
}

export async function listScenarioRuns(suiteId: string): Promise<ScenarioRun[]> {
  const res = await apiFetch<ScenarioRunListResponse>(`/scenario-suites/${suiteId}/runs`)
  return res.data
}

export async function createScenarioRun(
  suiteId: string,
  payload: CreateScenarioRunPayload,
): Promise<ScenarioRun> {
  const res = await apiFetch<ScenarioRunResponse>(`/scenario-suites/${suiteId}/runs`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return res.data
}
