import type { HttpMethod } from '@/types/endpoint'

export interface ScenarioStep {
  id: string
  scenario_suite_id: string
  sort_order: number
  label: string
  method: HttpMethod
  url: string
  headers: Record<string, string> | null
  body: Record<string, unknown> | null
  assertions: Record<string, unknown> | null
  created_at: string
  updated_at: string
}

export interface ScenarioSuite {
  id: string
  project_id: string
  created_by: string
  name: string
  description: string | null
  thread_count: number
  delay_ms: number
  steps: ScenarioStep[]
  created_at: string
  updated_at: string
}

export interface ScenarioStepPayload {
  label: string
  method: HttpMethod
  url: string
  headers?: Record<string, string> | null
  body?: Record<string, unknown> | null
  sort_order?: number
}

export interface CreateScenarioSuitePayload {
  name: string
  description?: string | null
  thread_count?: number
  delay_ms?: number
  steps?: ScenarioStepPayload[]
}

export interface UpdateScenarioSuitePayload {
  name?: string
  description?: string | null
  thread_count?: number
  delay_ms?: number
  steps?: ScenarioStepPayload[]
}

export type ScenarioThreadStatus = 'pending' | 'running' | 'success' | 'error'

export interface ScenarioThreadResult {
  threadIndex: number
  status: ScenarioThreadStatus
  responseStatus: number | null
  durationMs: number | null
}

export interface ScenarioStepRun {
  stepId: string
  label: string
  threads: ScenarioThreadResult[]
}

export type ScenarioRunStatus = 'idle' | 'running' | 'done'

export interface ScenarioRunResult {
  status: ScenarioRunStatus
  steps: ScenarioStepRun[]
}
