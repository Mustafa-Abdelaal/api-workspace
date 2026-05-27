import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockDTO, mockDTOFields, mockResources, mockResourceFields } from '@/test/handlers'
import { useFieldListForDTO, useFieldListForResource } from './useFieldList'

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

const API = 'http://localhost:8000/api'

describe('useFieldListForDTO', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('fetches fields for the given DTO', async () => {
    const { result } = renderHook(() => useFieldListForDTO(mockDTO.id), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const expected = mockDTOFields.filter((f) => f.fieldable_id === mockDTO.id)
    expect(result.current.data).toHaveLength(expected.length)
    expect(result.current.data![0].name).toBe(expected[0].name)
  })

  it('is idle (disabled) when no token', () => {
    useAuthStore.setState({ token: null, user: null })
    const { result } = renderHook(() => useFieldListForDTO(mockDTO.id), {
      wrapper: makeWrapper(),
    })
    expect(result.current.fetchStatus).toBe('idle')
    expect(result.current.data).toBeUndefined()
  })

  it('is idle when dtoId is empty', () => {
    const { result } = renderHook(() => useFieldListForDTO(''), {
      wrapper: makeWrapper(),
    })
    expect(result.current.fetchStatus).toBe('idle')
  })

  it('enters error state on server failure', async () => {
    server.use(
      http.get(`${API}/dtos/:dtoId/fields`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    const { result } = renderHook(() => useFieldListForDTO(mockDTO.id), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})

describe('useFieldListForResource', () => {
  const resourceId = mockResources[0].id

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('fetches fields for the given resource', async () => {
    const { result } = renderHook(() => useFieldListForResource(resourceId), {
      wrapper: makeWrapper(),
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const expected = mockResourceFields.filter((f) => f.fieldable_id === resourceId)
    expect(result.current.data).toHaveLength(expected.length)
  })

  it('is idle when no token', () => {
    useAuthStore.setState({ token: null, user: null })
    const { result } = renderHook(() => useFieldListForResource(resourceId), {
      wrapper: makeWrapper(),
    })
    expect(result.current.fetchStatus).toBe('idle')
  })

  it('is idle when resourceId is null', () => {
    const { result } = renderHook(() => useFieldListForResource(null), {
      wrapper: makeWrapper(),
    })
    expect(result.current.fetchStatus).toBe('idle')
  })
})
