import { describe, expect, it } from 'vitest'
import { stepPatchFromEndpoint } from './stepEndpointUpdate'
import { newStepDraft, type StepDraft } from '@/lib/stepDraft'
import type { AuthConfig } from '@/lib/authInjector'
import type { Endpoint } from '@/types/endpoint'

function endpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    id: 'ep-1',
    project_id: 'proj-1',
    folder_id: null,
    resource_id: null,
    request_schema_id: null,
    response_shape: 'single',
    response_wrapped: true,
    order: 0,
    method: 'GET',
    path: '/users',
    name: null,
    description: null,
    auth_type: 'bearer',
    auth_config: null,
    query_params: null,
    headers: null,
    body: null,
    body_mode: null,
    path_params: null,
    is_local: false,
    source: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

function step(overrides: Partial<StepDraft> = {}): StepDraft {
  return { ...newStepDraft(), mode: 'endpoint', endpointId: 'ep-1', method: 'GET', url: '/users', authType: 'bearer', ...overrides }
}

describe('stepPatchFromEndpoint', () => {
  it('returns only the method when only the method differs', () => {
    expect(stepPatchFromEndpoint(step(), endpoint({ method: 'POST' }))).toEqual({ method: 'POST' })
  })

  it('returns the endpoint\'s path without its query string when the URL differs', () => {
    expect(stepPatchFromEndpoint(step(), endpoint({ path: '/accounts?x=1' }))).toEqual({ url: '/accounts' })
  })

  it('returns authType and authConfig together when auth differs', () => {
    const config: AuthConfig = { type: 'api_key', keyVariable: 'api_key' }
    expect(
      stepPatchFromEndpoint(step({ authType: 'bearer' }), endpoint({ auth_type: 'api_key', auth_config: config })),
    ).toEqual({ authType: 'api_key', authConfig: config })
  })

  it('returns an empty patch when the step already matches', () => {
    expect(stepPatchFromEndpoint(step(), endpoint())).toEqual({})
  })

  it('never includes body, headers, label, assertions or extract keys', () => {
    const patch = stepPatchFromEndpoint(step(), endpoint({ method: 'POST', path: '/accounts', auth_type: 'none' }))
    expect(Object.keys(patch).sort()).toEqual(['authConfig', 'authType', 'method', 'url'])
  })
})
