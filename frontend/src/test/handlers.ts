import { http, HttpResponse } from 'msw'
import type { User } from '@/types/auth'
import type { Project } from '@/types/project'
import type { Endpoint } from '@/types/endpoint'
import type { Folder } from '@/types/folder'
import type { RequestDTO } from '@/types/dto'
import type { Resource } from '@/types/resource'
import type { Field } from '@/types/field'
import type { EndpointExample } from '@/types/example'
import type { ScenarioSuite, ScenarioRun } from '@/types/scenario'
import type { GlobalVariable, VariableOverride } from '@/types/variable'
import type { AuthArea, AuthLogin } from '@/types/authArea'

export const mockUser: User = {
  id: '01JRTEST000000USER00000001',
  name: 'Test User',
  email: 'test@example.com',
  is_admin: false,
  must_change_password: false,
  created_at: '2026-01-01T00:00:00.000000Z',
}

export const mockToken = 'sanctum|test-token-abc123'

/** The raw personal_access_tokens.token column value — what login-by-token/`/profile` display use. */
export const mockAccessToken = 'test-access-token-raw-db-value'

/** Stable ID returned by the POST /projects MSW handler — reference this in tests instead of duplicating the raw string. */
export const mockCreatedProjectId = '01JRTEST000000PROJ9999999'

export const mockProjects: Project[] = [
  {
    id: '01JRTEST000000PROJ0000001',
    name: 'Alpha API',
    description: 'First project',
    base_url: null,
    default_auth_type: 'none',
    default_auth_config: null,
    my_role: 'owner',
    my_can_edit: true,
    is_official: false,
    owner_name: 'Test User',
    member_count: 1,
    is_verified: false,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
  {
    id: '01JRTEST000000PROJ0000002',
    name: 'Beta Service',
    description: null,
    base_url: null,
    default_auth_type: 'none',
    default_auth_config: null,
    my_role: 'owner',
    my_can_edit: true,
    is_official: false,
    owner_name: 'Test User',
    member_count: 1,
    is_verified: false,
    created_at: '2026-01-02T00:00:00.000000Z',
    updated_at: '2026-01-02T00:00:00.000000Z',
  },
]

/** Stable ID returned by the POST /projects/:id/endpoints MSW handler. */
export const mockCreatedEndpointId = '01JRTEST000000ENDP9999999'

/** Stable ID returned by the POST /endpoints/:id/duplicate MSW handler. */
export const mockDuplicatedEndpointId = '01JRTEST000000ENDP9999998'

// ── Resources ──────────────────────────────────────────────────────────────────

/** Stable ID returned by POST /projects/:id/resources MSW handler. */
export const mockCreatedResourceId = '01JRTEST000000RSRC9999999'

export const mockResources: Resource[] = [
  {
    id: '01JRTEST000000RSRC0000001',
    project_id: '01JRTEST000000PROJ0000001',
    parent_id: null,
    name: 'UserResource',
    description: 'Represents a user in the system',
    source: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
  {
    id: '01JRTEST000000RSRC0000002',
    project_id: '01JRTEST000000PROJ0000001',
    parent_id: '01JRTEST000000RSRC0000001',
    name: 'AdminResource',
    description: 'Extends UserResource with admin privileges',
    source: null,
    created_at: '2026-01-02T00:00:00.000000Z',
    updated_at: '2026-01-02T00:00:00.000000Z',
  },
]

// ── Scenario Suites ───────────────────────────────────────────────────────────

export const mockCreatedScenarioSuiteId = '01JRTEST000000SCEN9999999'

/** Stable ID returned by the POST /scenario-suites/:id/duplicate MSW handler. */
export const mockDuplicatedScenarioSuiteId = '01JRTEST000000SCEN9999998'

/** Stable ID returned by the POST /scenario-suites/:id/runs MSW handler. */
export const mockCreatedScenarioRunId = '01JRTEST000000SRUN9999999'

/** Mutated by the POST scenario-runs handler in tests — reset via resetMockScenarioRuns(). */
export let mockScenarioRuns: ScenarioRun[] = []

export function resetMockScenarioRuns() {
  mockScenarioRuns = []
}

/** Account-stored Global variables and Variable Overrides — mutated by their
 *  POST/PUT/DELETE handlers, seeded per test via setMockGlobalVariables()/
 *  setMockVariableOverrides(), and reset after every test (see test/setup.ts). */
export let mockGlobalVariables: GlobalVariable[] = []
export let mockVariableOverrides: VariableOverride[] = []

function mockTimestamps() {
  return { created_at: '2026-09-24T00:00:00.000000Z', updated_at: '2026-09-24T00:00:00.000000Z' }
}

/** Seeds the signed-in user's Global variables from plain key/value pairs. */
export function setMockGlobalVariables(rows: Array<{ key: string; value: string | null; is_secret?: boolean | null }>) {
  mockGlobalVariables = rows.map((r, i) => ({
    id: `01JRTEST000000GVAR${String(i + 1).padStart(7, '0')}`,
    key: r.key,
    value: r.value,
    is_secret: r.is_secret ?? null,
    ...mockTimestamps(),
  }))
}

/** Seeds the signed-in user's Variable Overrides for one project. */
export function setMockVariableOverrides(
  projectId: string,
  rows: Array<{ key: string; value: string | null; environment_id?: string | null; is_secret?: boolean | null }>,
) {
  mockVariableOverrides = [
    ...mockVariableOverrides.filter((o) => o.project_id !== projectId),
    ...rows.map((r, i) => ({
      id: `01JRTEST000000VOVR${projectId.slice(-3)}${String(i + 1).padStart(4, '0')}`,
      project_id: projectId,
      environment_id: r.environment_id ?? null,
      key: r.key,
      value: r.value,
      is_secret: r.is_secret ?? null,
      ...mockTimestamps(),
    })),
  ]
}

export function resetMockPersonalVariables() {
  mockGlobalVariables = []
  mockVariableOverrides = []
}

export const mockScenarioSuites: ScenarioSuite[] = [
  {
    id: '01JRTEST000000SCEN0000001',
    project_id: '01JRTEST000000PROJ0000001',
    created_by: '01JRTEST000000USER00000001',
    name: 'Coupon Race',
    description: 'Tests duplicate coupon redemption',
    thread_count: 5,
    delay_ms: 0,
    steps: [
      {
        id: '01JRTEST000000STEP0000001',
        scenario_suite_id: '01JRTEST000000SCEN0000001',
        path_params: null,
        endpoint_id: null,
        sort_order: 0,
        label: 'Redeem Coupon',
        method: 'POST',
        url: 'https://api.example.com/coupons/redeem',
        headers: null,
        body: { code: 'SAVE10' },
        assertions: null,
        extract: null,
        thread_count: null,
        delay_ms: null,
        auth_type: null,
        auth_config: null,
        blocking: true,
        enabled: true,
        auth_login_id: null,
        endpoint_private_to: null,
        detached_from: null,
        detached_dismissed_by_name: null,
        detached_dismissed_at: null,
        created_at: '2026-01-01T00:00:00.000000Z',
        updated_at: '2026-01-01T00:00:00.000000Z',
      },
    ],
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
]

// ── DTOs ────────────────────────────────────────────────────────────────────────

/** Stable ID returned by POST /endpoints/:id/dto MSW handler. */
export const mockCreatedDTOId = '01JRTEST000000DTOO9999999'

export const mockDTO: RequestDTO = {
  id: '01JRTEST000000DTOO0000001',
  endpoint_id: '01JRTEST000000ENDP0000002',
  description: 'Payload for creating a user',
  used_by_count: 1,
  used_by: [{ id: '01JRTEST000000ENDP0000002', name: null, method: 'POST', path: '/users' }],
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

// ── Fields ──────────────────────────────────────────────────────────────────────

/** Stable ID returned by POST /dtos/:id/fields MSW handler. */
export const mockCreatedFieldId = '01JRTEST000000FILD9999999'

export const mockDTOFields: Field[] = [
  {
    id: '01JRTEST000000FILD0000001',
    fieldable_id: mockDTO.id,
    fieldable_type: 'dto',
    name: 'email',
    type: 'string',
    required: true,
    nullable: false,
    default_value: null,
    example: 'user@example.com',
    description: null,
    enum_values: null,
    enum_labels: null, sample_value: null, alternatives: null,
    resource_id: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
  {
    id: '01JRTEST000000FILD0000002',
    fieldable_id: mockDTO.id,
    fieldable_type: 'dto',
    name: 'role',
    type: 'enum',
    required: false,
    nullable: true,
    default_value: 'user',
    example: 'admin',
    description: null,
    enum_values: ['admin', 'user', 'moderator'],
    enum_labels: null, sample_value: null, alternatives: null,
    resource_id: null,
    created_at: '2026-01-02T00:00:00.000000Z',
    updated_at: '2026-01-02T00:00:00.000000Z',
  },
]

/** Keys endpoints return beside their Resource (ADR 030 §2); empty unless a test fills it. */
export const mockEndpointResponseFields: Field[] = []

export const mockResourceFields: Field[] = [
  {
    id: '01JRTEST000000FILD0000003',
    fieldable_id: mockResources[0].id,
    fieldable_type: 'resource',
    name: 'id',
    type: 'string',
    required: true,
    nullable: false,
    default_value: null,
    example: '01JRTEST...',
    description: null,
    enum_values: null,
    enum_labels: null, sample_value: null, alternatives: null,
    resource_id: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
  {
    id: '01JRTEST000000FILD0000004',
    fieldable_id: mockResources[0].id,
    fieldable_type: 'resource',
    name: 'name',
    type: 'string',
    required: true,
    nullable: false,
    default_value: null,
    example: 'Alice',
    description: null,
    enum_values: null,
    enum_labels: null, sample_value: null, alternatives: null,
    resource_id: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
]

export const mockEndpoints: Endpoint[] = [
  {
    id: '01JRTEST000000ENDP0000001',
    project_id: mockProjects[0].id,
    folder_id: null,
    resource_id: null,
    request_schema_id: null,
    response_shape: 'single',
    response_wrapped: true,
    order: 0,
    method: 'GET',
    path: '/users',
    name: null,
    description: 'List all users',
    notes: null,
    field_notes: null,
    auth_type: 'bearer',
    auth_config: null,
    query_params: null,
    headers: null,
    body: null,
    body_mode: null,
    path_params: null,
    is_local: false,
    source: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
  {
    id: '01JRTEST000000ENDP0000002',
    project_id: mockProjects[0].id,
    folder_id: null,
    resource_id: null,
    request_schema_id: null,
    response_shape: 'single',
    response_wrapped: true,
    order: 1,
    method: 'POST',
    path: '/users',
    name: null,
    description: null,
    notes: null,
    field_notes: null,
    auth_type: 'none',
    auth_config: null,
    query_params: null,
    headers: null,
    body: null,
    body_mode: null,
    path_params: null,
    is_local: false,
    source: null,
    created_at: '2026-01-02T00:00:00.000000Z',
    updated_at: '2026-01-02T00:00:00.000000Z',
  },
]

export const mockCreatedExampleId = '01JRTEST000000EXMP9999999'

export const mockExamples: EndpointExample[] = [
  {
    id: '01JRTEST000000EXMP0000001',
    endpoint_id: '01JRTEST000000ENDP0000001',
    name: 'Happy Path',
    request_method: null,
    request_url: null,
    request_headers: { Authorization: 'Bearer token' },
    request_query_params: null,
    request_body: null,
    response_status_code: 200,
    response_body: { data: [{ id: '01J...' }] },
    response_headers: null,
    response_body_text: null,
    contract_snapshot: null,
    generated: false,
    order: 0,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
  {
    id: '01JRTEST000000EXMP0000002',
    endpoint_id: '01JRTEST000000ENDP0000001',
    name: 'Unauthenticated',
    request_method: null,
    request_url: null,
    request_headers: null,
    request_query_params: null,
    request_body: null,
    response_status_code: 401,
    response_body: { message: 'Unauthenticated.' },
    response_headers: null,
    response_body_text: null,
    contract_snapshot: null,
    generated: false,
    order: 1,
    created_at: '2026-01-02T00:00:00.000000Z',
    updated_at: '2026-01-02T00:00:00.000000Z',
  },
]

export const mockCreatedFolderId = '01JRTEST000000FOLD9999999'

export const mockFolders: Folder[] = [
  {
    id: '01JRTEST000000FOLD0000001',
    project_id: mockProjects[0].id,
    parent_id: null,
    name: 'Users',
    order: 0,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
  {
    id: '01JRTEST000000FOLD0000002',
    project_id: mockProjects[0].id,
    parent_id: '01JRTEST000000FOLD0000001',
    name: 'Admin',
    order: 0,
    created_at: '2026-01-02T00:00:00.000000Z',
    updated_at: '2026-01-02T00:00:00.000000Z',
  },
]

// .env.test sets VITE_API_BASE_URL=http://localhost:8000/api — handlers must match that base.
export const API = 'http://localhost:8000/api'

/** `GET /projects/:id/integrations` with one integration, which makes every imported row of the
 *  project source-managed (ADR 038 §1). Pass to `server.use()`. */
export function syncedProjectIntegrationsHandler() {
  return http.get(`${API}/projects/:projectId/integrations`, ({ params }) =>
    HttpResponse.json({
      data: [{
        id: '01JRTEST000000INTEGRATION1',
        project_id: params.projectId as string,
        key: 'pms',
        token_last_four: 'wxyz',
        last_synced_at: null,
        last_status: null,
        last_summary: null,
        last_source: null,
        last_error: null,
        created_at: '2026-09-28T00:00:00.000000Z',
      }],
    }),
  )
}

/** A login of a test auth area (ADR 039), by default the *Default* login sending no auth. */
export function makeAuthLogin(projectId: string, overrides: Partial<AuthLogin> = {}): AuthLogin {
  return {
    id: `login-default-${projectId}`,
    auth_area_id: `area-default-${projectId}`,
    name: 'Default',
    position: 0,
    auth_type: 'none',
    auth_config: null,
    login_endpoint_id: null,
    login_endpoint_detached_from: null,
    token_path: null,
    username: null,
    password: null,
    username_field: 'username',
    password_field: 'password',
    extra_fields: [],
    token_variable_key: 'token',
    steps_using_count: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

/** A test auth area, by default the project's *Everything else* area with its Default login. */
export function makeAuthArea(projectId: string, overrides: Partial<AuthArea> = {}): AuthArea {
  const logins = overrides.logins ?? [makeAuthLogin(projectId)]
  return {
    id: `area-default-${projectId}`,
    project_id: projectId,
    name: 'Everything else',
    position: 0,
    is_default: true,
    folder_ids: [],
    endpoint_ids: [],
    active_login_id: logins[0]?.id ?? null,
    created_at: '',
    updated_at: '',
    ...overrides,
    logins,
  }
}

/** Serves `areas` as a project's auth areas. */
export function authAreasHandler(projectId: string, areas: AuthArea[]) {
  return http.get(`${API}/projects/${projectId}/auth-areas`, () => HttpResponse.json({ data: areas }))
}

export const handlers = [
  // ── Health ──────────────────────────────────────────────────────────────────

  http.get(`${API}/health`, () => {
    return HttpResponse.json({ status: 'ok', timestamp: '2026-01-01T00:00:00.000000Z' })
  }),

  http.get(`${API}/config`, () => {
    return HttpResponse.json({ registration_enabled: true })
  }),

  // ── Auth ────────────────────────────────────────────────────────────────────

  http.post(`${API}/auth/register`, () => {
    return HttpResponse.json({ user: mockUser, token: mockToken, access_token: mockAccessToken }, { status: 201 })
  }),

  http.post(`${API}/auth/login`, async ({ request }) => {
    const body = (await request.json()) as { email?: string; password?: string; token?: string }
    if (body.token !== undefined) {
      if (body.token !== mockToken) {
        return HttpResponse.json(
          {
            message: 'The provided token is invalid.',
            errors: { token: ['The provided token is invalid.'] },
          },
          { status: 422 },
        )
      }
      return HttpResponse.json({ user: mockUser, token: mockToken, access_token: mockAccessToken })
    }
    if (body.password === 'wrongpassword') {
      return HttpResponse.json(
        {
          message: 'The provided credentials are incorrect.',
          errors: { email: ['The provided credentials are incorrect.'] },
        },
        { status: 422 },
      )
    }
    return HttpResponse.json({ user: mockUser, token: mockToken, access_token: mockAccessToken })
  }),

  http.post(`${API}/auth/logout`, () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.get(`${API}/auth/me`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ user: mockUser })
  }),

  // ── Projects ─────────────────────────────────────────────────────────────────

  http.get(`${API}/projects`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: mockProjects })
  }),

  http.post(`${API}/projects`, async ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { name?: string; description?: string | null }
    if (!body.name) {
      return HttpResponse.json(
        { message: 'The name field is required.', errors: { name: ['The name field is required.'] } },
        { status: 422 },
      )
    }
    const created: Project = {
      id: mockCreatedProjectId,
      name: body.name,
      description: body.description ?? null,
      base_url: null,
      default_auth_type: 'none',
      default_auth_config: null,
      my_role: 'owner',
      my_can_edit: true,
      is_official: false,
      owner_name: mockUser.name,
      member_count: 1,
      is_verified: false,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.patch(`${API}/projects/:id`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { name?: string; description?: string | null }
    const target = mockProjects.find((p) => p.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const updated: Project = { ...target, ...body, updated_at: '2026-05-27T00:00:00.000000Z' }
    return HttpResponse.json({ data: updated })
  }),

  http.delete(`${API}/projects/:id`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const target = mockProjects.find((p) => p.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return new HttpResponse(null, { status: 204 })
  }),

  // ── Endpoints ────────────────────────────────────────────────────────────────

  http.get(`${API}/projects/:projectId/endpoints`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const projectEndpoints = mockEndpoints.filter((e) => e.project_id === params.projectId)
    return HttpResponse.json({ data: projectEndpoints })
  }),

  http.post(`${API}/projects/:projectId/endpoints`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as {
      method?: string
      path?: string
      name?: string | null
      description?: string | null
      auth_type?: Endpoint['auth_type']
      auth_config?: Endpoint['auth_config']
      resource_id?: string | null
      response_shape?: Endpoint['response_shape']
      response_wrapped?: boolean
      request_schema_id?: string | null
      folder_id?: string | null
    }
    if (!body.path) {
      return HttpResponse.json(
        { message: 'The path field is required.', errors: { path: ['The path field is required.'] } },
        { status: 422 },
      )
    }
    const created: Endpoint = {
      id: mockCreatedEndpointId,
      project_id: params.projectId as string,
      folder_id: body.folder_id ?? null,
      resource_id: body.resource_id ?? null,
      request_schema_id: body.request_schema_id ?? null,
      response_shape: body.response_shape ?? 'single',
      response_wrapped: body.response_wrapped ?? true,
      order: 0,
      method: (body.method as Endpoint['method']) ?? 'GET',
      path: body.path,
      name: body.name ?? null,
      description: body.description ?? null,
      notes: null,
      field_notes: null,
      auth_type: body.auth_type ?? 'inherit',
      auth_config: body.auth_config ?? null,
      query_params: null,
      headers: null,
      body: null,
      body_mode: null,
      path_params: null,
      is_local: false,
      source: null,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.patch(`${API}/endpoints/:id`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<Endpoint>
    const target = mockEndpoints.find((e) => e.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const updated: Endpoint = { ...target, ...body, updated_at: '2026-05-27T00:00:00.000000Z' }
    return HttpResponse.json({ data: updated })
  }),

  http.delete(`${API}/endpoints/:id`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const target = mockEndpoints.find((e) => e.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return new HttpResponse(null, { status: 204 })
  }),

  http.post(`${API}/endpoints/:id/duplicate`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const source = mockEndpoints.find((e) => e.id === params.id)
    if (!source) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const copy: Endpoint = {
      ...source,
      id: mockDuplicatedEndpointId,
      name: source.name ? `${source.name} (copy)` : source.name,
      created_at: '2026-06-23T00:00:00.000000Z',
      updated_at: '2026-06-23T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: copy }, { status: 201 })
  }),

  // ── DTOs ──────────────────────────────────────────────────────────────────────

  http.get(`${API}/projects/:projectId/dtos`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: [] })
  }),

  http.get(`${API}/endpoints/:endpointId/dto`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    if (params.endpointId === mockDTO.endpoint_id) {
      return HttpResponse.json({ data: mockDTO })
    }
    return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
  }),

  http.post(`${API}/endpoints/:endpointId/dto`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { description?: string | null }
    const created: RequestDTO = {
      id: mockCreatedDTOId,
      endpoint_id: params.endpointId as string,
      description: body.description ?? null,
      used_by_count: 1,
      used_by: [{ id: params.endpointId as string, name: null, method: 'POST', path: '/users' }],
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.put(`${API}/dtos/:dtoId`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { description?: string | null }
    if (params.dtoId !== mockDTO.id) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const updated: RequestDTO = { ...mockDTO, ...body, updated_at: '2026-05-27T00:00:00.000000Z' }
    return HttpResponse.json({ data: updated })
  }),

  http.delete(`${API}/dtos/:dtoId`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    if (params.dtoId !== mockDTO.id) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return new HttpResponse(null, { status: 204 })
  }),

  // ── Resources ────────────────────────────────────────────────────────────────

  http.get(`${API}/projects/:projectId/resources`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const projectResources = mockResources.filter((r) => r.project_id === params.projectId)
    return HttpResponse.json({ data: projectResources })
  }),

  http.post(`${API}/projects/:projectId/resources`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { name?: string; description?: string | null; parent_id?: string | null }
    if (!body.name) {
      return HttpResponse.json(
        { message: 'The name field is required.', errors: { name: ['The name field is required.'] } },
        { status: 422 },
      )
    }
    const created: Resource = {
      id: mockCreatedResourceId,
      project_id: params.projectId as string,
      parent_id: body.parent_id ?? null,
      name: body.name,
      description: body.description ?? null,
      source: null,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.patch(`${API}/resources/:id`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<Resource>
    const target = mockResources.find((r) => r.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const updated: Resource = { ...target, ...body, updated_at: '2026-05-27T00:00:00.000000Z' }
    return HttpResponse.json({ data: updated })
  }),

  http.get(`${API}/resources/:id/usages`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: { children: [], endpoints: [], nested_in_fields: [] } })
  }),

  http.delete(`${API}/resources/:id`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const target = mockResources.find((r) => r.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return new HttpResponse(null, { status: 204 })
  }),

  // ── Scenario Suites ─────────────────────────────────────────────────────────

  http.get(`${API}/projects/:projectId/scenario-suites`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const projectSuites = mockScenarioSuites.filter((s) => s.project_id === params.projectId)
    return HttpResponse.json({ data: projectSuites })
  }),

  http.post(`${API}/projects/:projectId/scenario-suites`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<ScenarioSuite> & { name?: string }
    if (!body.name) {
      return HttpResponse.json(
        { message: 'The name field is required.', errors: { name: ['The name field is required.'] } },
        { status: 422 },
      )
    }
    const created: ScenarioSuite = {
      id: mockCreatedScenarioSuiteId,
      project_id: params.projectId as string,
      created_by: mockUser.id,
      name: body.name,
      description: body.description ?? null,
      thread_count: body.thread_count ?? 1,
      delay_ms: body.delay_ms ?? 0,
      steps: (body.steps ?? []).map((step, index) => ({
        id: `01JRTEST000000STEP999999${index}`,
        scenario_suite_id: mockCreatedScenarioSuiteId,
        endpoint_id: step.endpoint_id ?? null,
        path_params: step.path_params ?? null,
        sort_order: step.sort_order ?? index,
        label: step.label,
        method: step.method,
        url: step.url,
        headers: step.headers ?? null,
        body: step.body ?? null,
        assertions: null,
        extract: null,
        thread_count: step.thread_count ?? null,
        delay_ms: step.delay_ms ?? null,
        auth_type: step.auth_type ?? null,
        auth_config: step.auth_config ?? null,
        blocking: step.blocking ?? true,
        enabled: step.enabled ?? true,
        auth_login_id: step.auth_login_id ?? null,
        endpoint_private_to: null,
        detached_from: null,
        detached_dismissed_by_name: null,
        detached_dismissed_at: null,
        created_at: '2026-05-27T00:00:00.000000Z',
        updated_at: '2026-05-27T00:00:00.000000Z',
      })),
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.put(`${API}/scenario-suites/:id`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<ScenarioSuite>
    const target = mockScenarioSuites.find((s) => s.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const updated: ScenarioSuite = { ...target, ...body, updated_at: '2026-05-27T00:00:00.000000Z' }
    return HttpResponse.json({ data: updated })
  }),

  http.delete(`${API}/scenario-suites/:id`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const target = mockScenarioSuites.find((s) => s.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return new HttpResponse(null, { status: 204 })
  }),

  http.post(`${API}/scenario-suites/:id/restore`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const target = mockScenarioSuites.find((s) => s.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return HttpResponse.json({ data: target })
  }),

  http.post(`${API}/scenario-suites/:id/duplicate`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const source = mockScenarioSuites.find((s) => s.id === params.id)
    if (!source) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const copy: ScenarioSuite = {
      ...source,
      id: mockDuplicatedScenarioSuiteId,
      name: `${source.name} (copy)`,
      steps: source.steps.map((step, index) => ({
        ...step,
        id: `${mockDuplicatedScenarioSuiteId}-STEP-${index}`,
        scenario_suite_id: mockDuplicatedScenarioSuiteId,
        path_params: null,
      })),
      created_at: '2026-06-23T00:00:00.000000Z',
      updated_at: '2026-06-23T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: copy }, { status: 201 })
  }),

  // ── Scenario Runs (Historical Audit Log) ───────────────────────────────────

  http.get(`${API}/scenario-suites/:suiteId/runs`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const runs = mockScenarioRuns.filter((r) => r.scenario_suite_id === params.suiteId)
    return HttpResponse.json({ data: runs })
  }),

  http.post(`${API}/scenario-suites/:suiteId/runs`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<ScenarioRun>
    const created: ScenarioRun = {
      id: mockCreatedScenarioRunId,
      scenario_suite_id: params.suiteId as string,
      created_by: mockUser.id,
      created_by_name: mockUser.name,
      environment_name: body.environment_name ?? null,
      passed: body.passed ?? null,
      started_at: body.started_at ?? '2026-05-27T00:00:00.000000Z',
      finished_at: body.finished_at ?? '2026-05-27T00:00:00.000000Z',
      steps: body.steps ?? [],
      thread_variables: body.thread_variables ?? {},
      created_at: '2026-05-27T00:00:00.000000Z',
    }
    mockScenarioRuns.push(created)
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.get(`${API}/scenario-runs/:id`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const target = mockScenarioRuns.find((r) => r.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return HttpResponse.json({ data: target })
  }),

  // ── Fields ────────────────────────────────────────────────────────────────────

  http.get(`${API}/dtos/:dtoId/fields`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const fields = mockDTOFields.filter((f) => f.fieldable_id === params.dtoId)
    return HttpResponse.json({ data: fields })
  }),

  http.post(`${API}/dtos/:dtoId/fields`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<Field>
    const created: Field = {
      id: mockCreatedFieldId,
      fieldable_id: params.dtoId as string,
      fieldable_type: 'dto',
      name: body.name ?? 'field',
      type: body.type ?? 'string',
      required: body.required ?? false,
      nullable: body.nullable ?? false,
      default_value: body.default_value ?? null,
      example: body.example ?? null,
      description: body.description ?? null,
      enum_values: body.enum_values ?? null,
      enum_labels: null, sample_value: null, alternatives: null,
      resource_id: body.resource_id ?? null,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.get(`${API}/endpoints/:endpointId/response-fields`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: mockEndpointResponseFields.filter((f) => f.fieldable_id === params.endpointId) })
  }),

  http.get(`${API}/resources/:resourceId/fields`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const fields = mockResourceFields.filter((f) => f.fieldable_id === params.resourceId)
    return HttpResponse.json({ data: fields })
  }),

  http.post(`${API}/resources/:resourceId/fields`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<Field>
    const created: Field = {
      id: mockCreatedFieldId,
      fieldable_id: params.resourceId as string,
      fieldable_type: 'resource',
      name: body.name ?? 'field',
      type: body.type ?? 'string',
      required: body.required ?? false,
      nullable: body.nullable ?? false,
      default_value: body.default_value ?? null,
      example: body.example ?? null,
      description: body.description ?? null,
      enum_values: body.enum_values ?? null,
      enum_labels: null, sample_value: null, alternatives: null,
      resource_id: body.resource_id ?? null,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.post(`${API}/resources/:resourceId/fields/batch`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { fields?: Array<Partial<Field>> }
    const created = (body.fields ?? []).map((f, i) => ({
      id: `${mockCreatedFieldId}${i}`,
      fieldable_id: params.resourceId as string,
      fieldable_type: 'resource' as const,
      name: f.name ?? 'field',
      type: f.type ?? 'string',
      required: f.required ?? false,
      nullable: f.nullable ?? false,
      default_value: f.default_value ?? null,
      example: f.example ?? null,
      description: f.description ?? null,
      enum_values: f.enum_values ?? null,
      enum_labels: null, sample_value: null, alternatives: null,
      resource_id: f.resource_id ?? null,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }))
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.put(`${API}/fields/:fieldId`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<Field>
    const allFields = [...mockDTOFields, ...mockResourceFields]
    const target = allFields.find((f) => f.id === params.fieldId)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const updated: Field = { ...target, ...body, updated_at: '2026-05-27T00:00:00.000000Z' }
    return HttpResponse.json({ data: updated })
  }),

  http.delete(`${API}/fields/:fieldId`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const allFields = [...mockDTOFields, ...mockResourceFields]
    const target = allFields.find((f) => f.id === params.fieldId)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return new HttpResponse(null, { status: 204 })
  }),

  // ── Folders ───────────────────────────────────────────────────────────────────

  http.get(`${API}/projects/:projectId/folders`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const projectFolders = mockFolders.filter((f) => f.project_id === params.projectId)
    return HttpResponse.json({ data: projectFolders })
  }),

  http.post(`${API}/projects/:projectId/folders`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { name?: string; parent_id?: string | null; order?: number }
    if (!body.name) {
      return HttpResponse.json(
        { message: 'The name field is required.', errors: { name: ['The name field is required.'] } },
        { status: 422 },
      )
    }
    const created: Folder = {
      id: mockCreatedFolderId,
      project_id: params.projectId as string,
      parent_id: body.parent_id ?? null,
      name: body.name,
      order: body.order ?? 0,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.put(`${API}/folders/:id`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { name?: string; parent_id?: string | null; order?: number }
    const target = mockFolders.find((f) => f.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const updated: Folder = { ...target, ...body, updated_at: '2026-05-27T00:00:00.000000Z' }
    return HttpResponse.json({ data: updated })
  }),

  http.delete(`${API}/folders/:id`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const target = mockFolders.find((f) => f.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return new HttpResponse(null, { status: 204 })
  }),

  // ── Examples ───────────────────────────────────────────────────────────────────

  http.get(`${API}/endpoints/:endpointId/examples`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const endpointExamples = mockExamples.filter((e) => e.endpoint_id === params.endpointId)
    return HttpResponse.json({ data: endpointExamples })
  }),

  http.post(`${API}/endpoints/:endpointId/examples`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<EndpointExample>
    if (!body.name) {
      return HttpResponse.json(
        { message: 'The name field is required.', errors: { name: ['The name field is required.'] } },
        { status: 422 },
      )
    }
    const created: EndpointExample = {
      id: mockCreatedExampleId,
      endpoint_id: params.endpointId as string,
      name: body.name,
      request_method: body.request_method ?? null,
      request_url: body.request_url ?? null,
      request_headers: body.request_headers ?? null,
      request_query_params: body.request_query_params ?? null,
      request_body: body.request_body ?? null,
      response_status_code: body.response_status_code ?? null,
      response_body: body.response_body ?? null,
      response_headers: body.response_headers ?? null,
      response_body_text: body.response_body_text ?? null,
      contract_snapshot: body.contract_snapshot ?? null,
      generated: false,
      order: body.order ?? 0,
      created_at: '2026-05-27T00:00:00.000000Z',
      updated_at: '2026-05-27T00:00:00.000000Z',
    }
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.put(`${API}/examples/:id`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as Partial<EndpointExample>
    const target = mockExamples.find((e) => e.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    const updated: EndpointExample = { ...target, ...body, updated_at: '2026-05-27T00:00:00.000000Z' }
    return HttpResponse.json({ data: updated })
  }),

  http.delete(`${API}/examples/:id`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const target = mockExamples.find((e) => e.id === params.id)
    if (!target) {
      return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    }
    return new HttpResponse(null, { status: 204 })
  }),

  // ── Project Variables (fallback — returns empty list) ─────────────────────────

  http.get(`${API}/projects/:projectId/variables`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: [] })
  }),

  // ── Global Variables / Variable Overrides (stateful — see mockGlobalVariables) ──

  http.get(`${API}/global-variables`, ({ request }) => {
    if (!request.headers.get('Authorization')?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: mockGlobalVariables })
  }),

  http.post(`${API}/global-variables`, async ({ request }) => {
    if (!request.headers.get('Authorization')?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { key: string; value: string | null; is_secret?: boolean | null }
    if (mockGlobalVariables.some((v) => v.key === body.key)) {
      return HttpResponse.json(
        { message: 'The key has already been taken.', errors: { key: ['The key has already been taken.'] } },
        { status: 422 },
      )
    }
    const created: GlobalVariable = {
      id: `01JRTEST000000GVARNEW${String(mockGlobalVariables.length + 1).padStart(4, '0')}`,
      key: body.key,
      value: body.value ?? null,
      is_secret: body.is_secret ?? null,
      ...mockTimestamps(),
    }
    mockGlobalVariables = [...mockGlobalVariables, created]
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.put(`${API}/global-variables/:id`, async ({ params, request }) => {
    const existing = mockGlobalVariables.find((v) => v.id === params.id)
    if (!existing) return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    const body = (await request.json()) as { key?: string; value?: string | null; is_secret?: boolean | null }
    const updated: GlobalVariable = { ...existing, ...body }
    mockGlobalVariables = mockGlobalVariables.map((v) => (v.id === updated.id ? updated : v))
    return HttpResponse.json({ data: updated })
  }),

  http.delete(`${API}/global-variables/:id`, ({ params }) => {
    mockGlobalVariables = mockGlobalVariables.filter((v) => v.id !== params.id)
    return new HttpResponse(null, { status: 204 })
  }),

  http.get(`${API}/projects/:projectId/variable-overrides`, ({ params, request }) => {
    if (!request.headers.get('Authorization')?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: mockVariableOverrides.filter((o) => o.project_id === params.projectId) })
  }),

  http.post(`${API}/projects/:projectId/variable-overrides`, async ({ params, request }) => {
    if (!request.headers.get('Authorization')?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { key: string; value: string | null; is_secret?: boolean | null; environment_id?: string | null }
    const created: VariableOverride = {
      id: `01JRTEST000000VOVRNEW${String(mockVariableOverrides.length + 1).padStart(4, '0')}`,
      project_id: params.projectId as string,
      environment_id: body.environment_id ?? null,
      key: body.key,
      value: body.value ?? null,
      is_secret: body.is_secret ?? null,
      ...mockTimestamps(),
    }
    mockVariableOverrides = [...mockVariableOverrides, created]
    return HttpResponse.json({ data: created }, { status: 201 })
  }),

  http.put(`${API}/variable-overrides/:id`, async ({ params, request }) => {
    const existing = mockVariableOverrides.find((o) => o.id === params.id)
    if (!existing) return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
    const body = (await request.json()) as { value?: string | null; is_secret?: boolean | null; environment_id?: string | null }
    const updated: VariableOverride = { ...existing, ...body }
    mockVariableOverrides = mockVariableOverrides.map((o) => (o.id === updated.id ? updated : o))
    return HttpResponse.json({ data: updated })
  }),

  http.delete(`${API}/variable-overrides/:id`, ({ params }) => {
    mockVariableOverrides = mockVariableOverrides.filter((o) => o.id !== params.id)
    return new HttpResponse(null, { status: 204 })
  }),

  // ── Source Sync presence (fallback — no stored contracts) ─────────────────────

  http.get(`${API}/projects/:projectId/source-environments`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: { contracts: [], endpoints: [] } })
  }),

  // What removing a contract deletes (fallback — nothing, ADR 037 §5).
  http.get(`${API}/integrations/:integrationId/contracts/:contractId/removal-preview`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: { deleted: [], detached_steps: [], synced: 0, mass_delete: false } })
  }),

  // What an integration's last push is missing (fallback — no push yet, nothing counted).
  http.get(`${API}/integrations/:integrationId/readiness`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const none = { count: 0, endpoints: [] }
    return HttpResponse.json({
      data: { environment: null, synced_at: null, no_description: none, no_example: none, no_response_shape: none },
    })
  }),

  // ── Integrations (fallback — returns empty list) ──────────────────────────────

  http.get(`${API}/projects/:projectId/integrations`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: [] })
  }),

  http.get(`${API}/integrations/:integrationId/user-tokens`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: [] })
  }),

  // ── Environments (fallback — returns empty list) ──────────────────────────────

  http.get(`${API}/projects/:projectId/environments`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: [] })
  }),

  http.post(`${API}/projects/:projectId/environments/deselect`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: [], meta: { no_environment_selected: true } })
  }),

  http.get(`${API}/environments/:envId/variables`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: [] })
  }),

  // ── Auth areas (fallback — every project's Everything else area with its Default login, ADR 039) ───

  http.get(`${API}/projects/:projectId/auth-areas`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const projectId = params.projectId as string
    return HttpResponse.json({ data: [makeAuthArea(projectId)] })
  }),

  // ── Auth — profile, password, token ──────────────────────────────────────────

  http.put(`${API}/auth/profile`, async ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { name?: string; email?: string }
    if (!body.name || !body.email) {
      return HttpResponse.json(
        { message: 'Validation error.', errors: { name: ['The name field is required.'] } },
        { status: 422 },
      )
    }
    const updated: User = { ...mockUser, name: body.name, email: body.email }
    return HttpResponse.json({ user: updated })
  }),

  http.put(`${API}/auth/password`, async ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { current_password?: string }
    if (body.current_password === 'wrongpassword') {
      return HttpResponse.json(
        {
          message: 'The current password is incorrect.',
          errors: { current_password: ['The current password is incorrect.'] },
        },
        { status: 422 },
      )
    }
    return new HttpResponse(null, { status: 204 })
  }),

  http.post(`${API}/auth/token/regenerate`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ token: 'sanctum|new-token-xyz789', access_token: 'new-access-token-raw-db-value' })
  }),

  // ── Admin users ───────────────────────────────────────────────────────────────

  http.get(`${API}/admin/users`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({ data: [{ ...mockUser, projects: [] }] })
  }),

  http.get(`${API}/admin/projects`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({
      data: [{
        id: 'mock-project-rx',
        name: 'RX',
        is_verified: false,
        created_by: { id: mockUser.id, name: mockUser.name, email: mockUser.email },
        endpoint_count: 0,
        member_count: 1,
        folder_count: 0,
        environment_count: 0,
        dto_count: 0,
        created_at: '2026-01-01T00:00:00.000000Z',
      }],
    })
  }),

  http.patch(`${API}/admin/projects/:id/verify`, async ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { is_verified?: boolean }
    return HttpResponse.json({
      data: {
        id: params.id,
        name: 'RX',
        is_verified: body.is_verified ?? false,
        created_by: { id: mockUser.id, name: mockUser.name, email: mockUser.email },
        endpoint_count: 0,
        member_count: 1,
        folder_count: 0,
        environment_count: 0,
        dto_count: 0,
        created_at: '2026-01-01T00:00:00.000000Z',
      },
    })
  }),

  http.get(`${API}/admin/projects/:id/members`, ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    return HttpResponse.json({
      data: [{
        id: 'mock-member-1',
        project_id: 'mock-project-rx',
        user_id: mockUser.id,
        user: { id: mockUser.id, name: mockUser.name, email: mockUser.email, must_change_password: false },
        role: 'owner',
        can_edit: true,
        edit_override: null,
        created_at: '2026-01-01T00:00:00.000000Z',
        updated_at: '2026-01-01T00:00:00.000000Z',
      }],
    })
  }),

  http.post(`${API}/admin/users`, async ({ request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    const body = (await request.json()) as { name?: string; email?: string; password?: string; password_confirmation?: string; is_admin?: boolean; project_id?: string; role?: string }
    if (!body.email) {
      return HttpResponse.json(
        { message: 'The email field is required.', errors: { email: ['The email field is required.'] } },
        { status: 422 },
      )
    }
    const created = {
      id: '01JRTEST000000USER99999999',
      name: body.name ?? '',
      email: body.email,
      is_admin: body.is_admin ?? false,
      must_change_password: false,
      created_at: '2026-06-01T00:00:00.000000Z',
      projects: body.project_id
        ? [{ id: body.project_id, name: 'RX', role: body.role, is_verified: false }]
        : [],
    }
    return HttpResponse.json(created, { status: 201 })
  }),

  http.delete(`${API}/admin/users/:id`, ({ params, request }) => {
    const auth = request.headers.get('Authorization')
    if (!auth?.startsWith('Bearer ')) {
      return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
    }
    if (params.id === mockUser.id) {
      return new HttpResponse(null, { status: 204 })
    }
    return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
  }),
]
