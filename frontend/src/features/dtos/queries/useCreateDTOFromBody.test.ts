import { beforeEach, describe, it, expect } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockCreatedDTOId, mockCreatedFieldId } from '@/test/handlers'
import { useCreateDTOFromBody } from './useCreateDTOFromBody'

const API = 'http://localhost:8000/api'

const endpoint = mockEndpoints[0]
const projectId = endpoint.project_id

const testFields = [
  { name: 'email', type: 'string' as const, required: false, nullable: false, description: null },
  { name: 'count', type: 'integer' as const, required: false, nullable: false, description: null },
]

describe('useCreateDTOFromBody', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('creates the DTO then creates each field sequentially', async () => {
    const postDTOCalls: string[] = []
    const postFieldCalls: string[] = []

    server.use(
      http.post(`${API}/endpoints/:endpointId/dto`, async ({ params, request }) => {
        const body = (await request.json()) as { description: string }
        postDTOCalls.push(params.endpointId as string)
        return HttpResponse.json({
          data: {
            id: mockCreatedDTOId,
            endpoint_id: params.endpointId,
            description: body.description ?? null,
            created_at: '2026-01-01T00:00:00.000000Z',
            updated_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
      http.post(`${API}/dtos/:dtoId/fields`, async ({ request }) => {
        const body = (await request.json()) as { name: string }
        postFieldCalls.push(body.name)
        return HttpResponse.json({
          data: {
            id: mockCreatedFieldId,
            fieldable_id: mockCreatedDTOId,
            fieldable_type: 'dto',
            name: body.name,
            type: 'string',
            required: false,
            nullable: false,
            default_value: null,
            example: null,
            enum_values: null,
            created_at: '2026-01-01T00:00:00.000000Z',
            updated_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() =>
      useCreateDTOFromBody(endpoint.id, projectId),
    )

    act(() => {
      result.current.mutate({ description: 'LoginDTO', fields: testFields })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(postDTOCalls).toEqual([endpoint.id])
    expect(postFieldCalls).toEqual(['email', 'count'])
  })

  it('resolves with the created DTO object', async () => {
    server.use(
      http.post(`${API}/endpoints/:endpointId/dto`, async ({ params }) => {
        return HttpResponse.json({
          data: {
            id: mockCreatedDTOId,
            endpoint_id: params.endpointId,
            description: 'LoginDTO',
            created_at: '2026-01-01T00:00:00.000000Z',
            updated_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() =>
      useCreateDTOFromBody(endpoint.id, projectId),
    )

    act(() => {
      result.current.mutate({ description: 'LoginDTO', fields: [] })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.id).toBe(mockCreatedDTOId)
  })

  it('transitions to error state when the POST /dto call fails', async () => {
    server.use(
      http.post(`${API}/endpoints/:endpointId/dto`, () =>
        HttpResponse.json({ message: 'Server error' }, { status: 500 }),
      ),
    )

    const { result } = renderHookWithProviders(() =>
      useCreateDTOFromBody(endpoint.id, projectId),
    )

    act(() => {
      result.current.mutate({ description: 'Broken', fields: testFields })
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
  })

  it('skips field creation when fields array is empty', async () => {
    const postFieldCalls: string[] = []

    server.use(
      http.post(`${API}/endpoints/:endpointId/dto`, async ({ params }) => {
        return HttpResponse.json({
          data: {
            id: mockCreatedDTOId,
            endpoint_id: params.endpointId,
            description: null,
            created_at: '2026-01-01T00:00:00.000000Z',
            updated_at: '2026-01-01T00:00:00.000000Z',
          },
        }, { status: 201 })
      }),
      http.post(`${API}/dtos/:dtoId/fields`, async ({ request }) => {
        const body = (await request.json()) as { name: string }
        postFieldCalls.push(body.name)
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() =>
      useCreateDTOFromBody(endpoint.id, projectId),
    )

    act(() => {
      result.current.mutate({ description: null, fields: [] })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(postFieldCalls).toHaveLength(0)
  })
})
