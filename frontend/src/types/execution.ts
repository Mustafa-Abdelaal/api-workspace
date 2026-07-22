import type { HttpMethod } from '@/types/endpoint'

export type ExecutionStatus = 'idle' | 'loading' | 'success' | 'error'

export interface ExecutionRequest {
  method: HttpMethod | string
  url: string
  headers: Record<string, string>
  body: string | null
}

export interface ExecutionResponse {
  status: number
  statusText: string
  headers: Record<string, string>
  body: string
  durationMs: number
}

export interface JournalEntry {
  id: string
  endpointName: string | null
  endpointId: string | null
  method: string
  url: string
  status: number
  durationMs: number
  timestamp: string
  request: ExecutionRequest
  response: ExecutionResponse
}
