import type { HttpMethod } from '@/types/endpoint'

/** One endpoint a readiness gap lists; `id` is null when the endpoint has no row in the app. */
export interface ReadinessEndpoint {
  id: string | null
  method: HttpMethod
  path: string
}

/** A gap's full count and up to 50 of its endpoints, sorted by path. */
export interface ReadinessGap {
  count: number
  endpoints: ReadinessEndpoint[]
}

/** `GET /integrations/{integration}/readiness`: what the integration's latest shared push leaves its
 *  readers without, read from the stored contract. `synced_at` is null before the first shared push;
 *  `environment` is null for the Manual push too. `no_example` counts request fields, the others endpoints. */
export interface IntegrationReadiness {
  environment: string | null
  synced_at: string | null
  no_description: ReadinessGap
  no_example: ReadinessGap
  no_response_shape: ReadinessGap
}
