import { http, HttpResponse } from 'msw'
import type { User } from '@/types/auth'
import type { Project } from '@/types/project'
import type { Endpoint } from '@/types/endpoint'

export const mockUser: User = {
  id: '01JRTEST000000USER00000001',
  name: 'Test User',
  email: 'test@example.com',
  created_at: '2026-01-01T00:00:00.000000Z',
}

export const mockToken = 'sanctum|test-token-abc123'

/** Stable ID returned by the POST /projects MSW handler — reference this in tests instead of duplicating the raw string. */
export const mockCreatedProjectId = '01JRTEST000000PROJ9999999'

export const mockProjects: Project[] = [
  {
    id: '01JRTEST000000PROJ0000001',
    name: 'Alpha API',
    description: 'First project',
    created_by: '01JRTEST000000USER00000001',
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
  {
    id: '01JRTEST000000PROJ0000002',
    name: 'Beta Service',
    description: null,
    created_by: '01JRTEST000000USER00000001',
    created_at: '2026-01-02T00:00:00.000000Z',
    updated_at: '2026-01-02T00:00:00.000000Z',
  },
]

/** Stable ID returned by the POST /projects/:id/endpoints MSW handler. */
export const mockCreatedEndpointId = '01JRTEST000000ENDP9999999'

export const mockEndpoints: Endpoint[] = [
  {
    id: '01JRTEST000000ENDP0000001',
    project_id: mockProjects[0].id,
    resource_id: null,
    method: 'GET',
    path: '/users',
    description: 'List all users',
    auth_required: true,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
  },
  {
    id: '01JRTEST000000ENDP0000002',
    project_id: mockProjects[0].id,
    resource_id: null,
    method: 'POST',
    path: '/users',
    description: null,
    auth_required: false,
    created_at: '2026-01-02T00:00:00.000000Z',
    updated_at: '2026-01-02T00:00:00.000000Z',
  },
]

// .env.test sets VITE_API_URL=http://localhost:8000/api — handlers must match that base.
const API = 'http://localhost:8000/api'

export const handlers = [
  // ── Auth ────────────────────────────────────────────────────────────────────

  http.post(`${API}/auth/register`, () => {
    return HttpResponse.json({ user: mockUser, token: mockToken }, { status: 201 })
  }),

  http.post(`${API}/auth/login`, async ({ request }) => {
    const body = (await request.json()) as { email?: string; password?: string }
    if (body.password === 'wrongpassword') {
      return HttpResponse.json(
        {
          message: 'The provided credentials are incorrect.',
          errors: { email: ['The provided credentials are incorrect.'] },
        },
        { status: 422 },
      )
    }
    return HttpResponse.json({ user: mockUser, token: mockToken })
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
      created_by: mockUser.id,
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
      description?: string | null
      auth_required?: boolean
      resource_id?: string | null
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
      resource_id: body.resource_id ?? null,
      method: (body.method as Endpoint['method']) ?? 'GET',
      path: body.path,
      description: body.description ?? null,
      auth_required: body.auth_required ?? false,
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
]
