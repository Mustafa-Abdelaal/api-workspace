import { beforeEach, describe, expect, it } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser } from '@/test/handlers'
import {
  useRequestHistoryList,
  useCreateRequestHistoryEntry,
  useClearRequestHistory,
} from './useRequestHistory'

const API = 'http://localhost:8000/api'
const ENDPOINT_ID = '01JRTEST000000ENDPOINT0A'

function makeServerEntry(overrides: Partial<{ id: string; url: string; response_status_code: number; request_body: string | null; request_headers: Record<string, string> }> = {}) {
  return {
    id: 'hist-1',
    endpoint_id: ENDPOINT_ID,
    kind: 'request',
    method: 'GET',
    url: 'https://api.example.com/x',
    request_headers: { Authorization: 'Bearer token' },
    request_body: null,
    response_status_code: 200,
    response_headers: { 'Content-Type': 'application/json' },
    response_body: '{"ok":true}',
    duration_ms: 42,
    created_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

describe('useRequestHistoryList', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('maps server entries into JournalEntry shape', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: [makeServerEntry()] }),
      ),
    )

    const { result } = renderHookWithProviders(() => useRequestHistoryList(ENDPOINT_ID))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual([
      {
        id: 'hist-1',
        kind: 'request',
        endpointName: null,
        endpointId: ENDPOINT_ID,
        method: 'GET',
        url: 'https://api.example.com/x',
        status: 200,
        durationMs: 42,
        timestamp: '2026-01-01T00:00:00.000000Z',
        request: {
          method: 'GET',
          url: 'https://api.example.com/x',
          headers: { Authorization: 'Bearer token' },
          body: null,
        },
        response: {
          status: 200,
          statusText: '',
          headers: { 'Content-Type': 'application/json' },
          body: '{"ok":true}',
          durationMs: 42,
        },
      },
    ])
  })

  it('turns a recorded Form-data send into parts, with no body text', async () => {
    const recorded = JSON.stringify([
      { key: 'title', type: 'text', value: 'Hello' },
      { key: 'avatar', type: 'file', file_name: 'me.png', size: 12 },
    ])
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: [makeServerEntry({ request_body: recorded })] }),
      ),
    )

    const { result } = renderHookWithProviders(() => useRequestHistoryList(ENDPOINT_ID))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const request = result.current.data?.[0].request
    expect(request?.body).toBeNull()
    expect(request?.multipart).toHaveLength(2)
    expect(request?.multipart?.[0]).toEqual({ name: 'title', kind: 'text', value: 'Hello' })
    expect(request?.multipart?.[1]).toMatchObject({ name: 'avatar', kind: 'file', fileName: 'me.png', size: 12 })
  })

  it('turns a recorded Binary send into its file, with no body text', async () => {
    const recorded = JSON.stringify({ type: 'file', file_name: 'photo.png', size: 2048 })
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: [makeServerEntry({ request_body: recorded, request_headers: { 'Content-Type': 'image/png' } })] }),
      ),
    )

    const { result } = renderHookWithProviders(() => useRequestHistoryList(ENDPOINT_ID))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const request = result.current.data?.[0].request
    expect(request?.body).toBeNull()
    expect(request?.multipart).toBeUndefined()
    expect(request?.binary).toMatchObject({ fileName: 'photo.png', size: 2048 })
  })

  it('keeps a Binary-shaped body as text under a multipart Content-Type', async () => {
    const recorded = JSON.stringify({ type: 'file', file_name: 'photo.png', size: 2048 })
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: [makeServerEntry({ request_body: recorded, request_headers: { 'Content-Type': 'multipart/form-data; boundary=x' } })] }),
      ),
    )

    const { result } = renderHookWithProviders(() => useRequestHistoryList(ENDPOINT_ID))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.[0].request.binary).toBeUndefined()
    expect(result.current.data?.[0].request.body).toBe(recorded)
  })

  it('keeps any other recorded body as text', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: [makeServerEntry({ request_body: '[1,2]' })] }),
      ),
    )

    const { result } = renderHookWithProviders(() => useRequestHistoryList(ENDPOINT_ID))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.[0].request.body).toBe('[1,2]')
    expect(result.current.data?.[0].request.multipart).toBeUndefined()
  })

  it('keeps a JSON body shaped like the parts list as text when its Content-Type says JSON', async () => {
    const body = JSON.stringify([{ key: 'a', type: 'text', value: 'x' }])
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: [makeServerEntry({ request_body: body, request_headers: { 'content-type': 'application/json' } })] }),
      ),
    )

    const { result } = renderHookWithProviders(() => useRequestHistoryList(ENDPOINT_ID))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.[0].request.body).toBe(body)
    expect(result.current.data?.[0].request.multipart).toBeUndefined()
  })

  it('is disabled (fires no request) when endpointId is null', () => {
    const { result } = renderHookWithProviders(() => useRequestHistoryList(null))
    expect(result.current.fetchStatus).toBe('idle')
  })
})

describe('useCreateRequestHistoryEntry', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('posts to the endpoint-scoped route and invalidates the list query', async () => {
    let posted: string | null = null
    let listHasEntry = false
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: listHasEntry ? [makeServerEntry()] : [] }),
      ),
      http.post(`${API}/endpoints/:endpointId/history`, async ({ params }) => {
        posted = params.endpointId as string
        listHasEntry = true
        return HttpResponse.json({ data: makeServerEntry() }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => ({
      list: useRequestHistoryList(ENDPOINT_ID),
      create: useCreateRequestHistoryEntry(ENDPOINT_ID),
    }))
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    expect(result.current.list.data).toHaveLength(0)

    act(() => {
      result.current.create.mutate({
        method: 'GET',
        url: 'https://api.example.com/x',
        request_headers: null,
        request_body: null,
        response_status_code: 200,
        response_headers: null,
        response_body: null,
        duration_ms: 10,
      })
    })

    await waitFor(() => expect(result.current.create.isSuccess).toBe(true))
    expect(posted).toBe(ENDPOINT_ID)
    await waitFor(() => expect(result.current.list.data).toHaveLength(1))
  })

  it('is a no-op and never calls the API when endpointId is null', async () => {
    let called = false
    server.use(
      http.post(`${API}/endpoints/:endpointId/history`, () => {
        called = true
        return HttpResponse.json({ data: makeServerEntry() }, { status: 201 })
      }),
    )

    const { result } = renderHookWithProviders(() => useCreateRequestHistoryEntry(null))

    act(() => {
      result.current.mutate({
        method: 'GET',
        url: 'https://api.example.com/x',
        request_headers: null,
        request_body: null,
        response_status_code: 200,
        response_headers: null,
        response_body: null,
        duration_ms: 10,
      })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(called).toBe(false)
  })
})

describe('useClearRequestHistory', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('calls the delete route and invalidates the list query', async () => {
    let deletedEndpointId: string | null = null
    let listHasEntry = true
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: listHasEntry ? [makeServerEntry()] : [] }),
      ),
      http.delete(`${API}/endpoints/:endpointId/history`, ({ params }) => {
        deletedEndpointId = params.endpointId as string
        listHasEntry = false
        return new HttpResponse(null, { status: 204 })
      }),
    )

    const { result } = renderHookWithProviders(() => ({
      list: useRequestHistoryList(ENDPOINT_ID),
      clear: useClearRequestHistory(ENDPOINT_ID),
    }))
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
    expect(result.current.list.data).toHaveLength(1)

    act(() => { result.current.clear.mutate() })

    await waitFor(() => expect(result.current.clear.isSuccess).toBe(true))
    expect(deletedEndpointId).toBe(ENDPOINT_ID)
    await waitFor(() => expect(result.current.list.data).toHaveLength(0))
  })
})
