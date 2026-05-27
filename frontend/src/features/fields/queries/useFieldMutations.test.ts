import { createElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockDTO, mockDTOFields, mockResources, mockCreatedFieldId } from '@/test/handlers'
import {
  useCreateFieldForDTO,
  useCreateFieldForResource,
  useUpdateField,
  useDeleteField,
} from './useFieldMutations'
import { fieldListForDTOQueryKey, fieldListForResourceQueryKey } from './useFieldList'

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  return {
    wrapper: function Wrapper({ children }: { children: React.ReactNode }) {
      return createElement(QueryClientProvider, { client: queryClient }, children)
    },
    queryClient,
  }
}

describe('useCreateFieldForDTO', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('creates a field and invalidates the DTO field list', async () => {
    const { wrapper, queryClient } = makeWrapper()
    const invalidated: unknown[][] = []
    const orig = queryClient.invalidateQueries.bind(queryClient)
    queryClient.invalidateQueries = (opts) => {
      invalidated.push((opts as { queryKey: unknown[] }).queryKey)
      return orig(opts)
    }

    const { result } = renderHook(() => useCreateFieldForDTO(mockDTO.id), { wrapper })
    await act(async () => {
      result.current.mutate({ name: 'new_field', type: 'string' })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.id).toBe(mockCreatedFieldId)
    expect(invalidated.some((k) => k[0] === 'fields' && k[1] === 'dto')).toBe(true)
  })
})

describe('useCreateFieldForResource', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('creates a field and invalidates the resource field list', async () => {
    const resourceId = mockResources[0].id
    const { wrapper, queryClient } = makeWrapper()
    const invalidated: unknown[][] = []
    const orig = queryClient.invalidateQueries.bind(queryClient)
    queryClient.invalidateQueries = (opts) => {
      invalidated.push((opts as { queryKey: unknown[] }).queryKey)
      return orig(opts)
    }

    const { result } = renderHook(() => useCreateFieldForResource(resourceId), { wrapper })
    await act(async () => {
      result.current.mutate({ name: 'email', type: 'string' })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(invalidated.some((k) => k[0] === 'fields' && k[1] === 'resource')).toBe(true)
  })
})

describe('useUpdateField', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('updates a field and invalidates the given query key', async () => {
    const key = fieldListForDTOQueryKey(mockDTO.id)
    const { wrapper, queryClient } = makeWrapper()
    const invalidated: unknown[][] = []
    const orig = queryClient.invalidateQueries.bind(queryClient)
    queryClient.invalidateQueries = (opts) => {
      invalidated.push((opts as { queryKey: unknown[] }).queryKey)
      return orig(opts)
    }

    const fieldId = mockDTOFields[0].id
    const { result } = renderHook(() => useUpdateField(key), { wrapper })
    await act(async () => {
      result.current.mutate({ id: fieldId, payload: { name: 'updated_name' } })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.id).toBe(fieldId)
    expect(invalidated).toContainEqual([...key])
  })
})

describe('useDeleteField', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('deletes a field and invalidates the given query key', async () => {
    const key = fieldListForDTOQueryKey(mockDTO.id)
    const { wrapper, queryClient } = makeWrapper()
    const invalidated: unknown[][] = []
    const orig = queryClient.invalidateQueries.bind(queryClient)
    queryClient.invalidateQueries = (opts) => {
      invalidated.push((opts as { queryKey: unknown[] }).queryKey)
      return orig(opts)
    }

    // Use a real field ID so the DELETE /fields/:fieldId handler can match
    const fieldId = mockDTOFields[0].id
    const { result } = renderHook(() => useDeleteField(key), { wrapper })
    await act(async () => {
      result.current.mutate(fieldId)
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(invalidated).toContainEqual([...key])
  })
})
