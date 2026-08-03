import { apiFetch } from '@/lib/api'
import type {
  ScenarioSuite,
  CreateScenarioSuitePayload,
  UpdateScenarioSuitePayload,
} from '@/types/scenario'

interface ScenarioSuiteResponse {
  data: ScenarioSuite
}

interface ScenarioSuiteListResponse {
  data: ScenarioSuite[]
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
