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
import { fieldListForDTOQueryKey } from './useFieldList'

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

describe('Resource usages invalidation', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  function trackInvalidations() {
    const { wrapper, queryClient } = makeWrapper()
    const invalidated: unknown[][] = []
    const orig = queryClient.invalidateQueries.bind(queryClient)
    queryClient.invalidateQueries = (opts) => {
      invalidated.push((opts as { queryKey: unknown[] }).queryKey)
      return orig(opts)
    }
    return { wrapper, invalidated }
  }
  const touchesUsages = (invalidated: unknown[][]) => invalidated.some((k) => k[0] === 'resource-usages')

  it('refreshes the usages when a created field is typed as a Resource', async () => {
    const { wrapper, invalidated } = trackInvalidations()
    const { result } = renderHook(() => useCreateFieldForResource(mockResources[0].id), { wrapper })

    act(() => {
      result.current.mutate({ name: 'owner', type: 'object', resource_id: mockResources[1].id })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(touchesUsages(invalidated)).toBe(true)
  })

  it('leaves the usages alone for a plain created field', async () => {
    const { wrapper, invalidated } = trackInvalidations()
    const { result } = renderHook(() => useCreateFieldForResource(mockResources[0].id), { wrapper })

    act(() => {
      result.current.mutate({ name: 'email', type: 'string' })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(touchesUsages(invalidated)).toBe(false)
  })

  it('refreshes the usages when an update changes a field\'s Resource', async () => {
    const { wrapper, invalidated } = trackInvalidations()
    const key = fieldListForDTOQueryKey(mockDTO.id)
    const { result } = renderHook(() => useUpdateField(key), { wrapper })

    act(() => {
      result.current.mutate({ id: mockDTOFields[0].id, payload: { resource_id: null } })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(touchesUsages(invalidated)).toBe(true)
  })

  it('refreshes the usages when a field is deleted', async () => {
    const { wrapper, invalidated } = trackInvalidations()
    const key = fieldListForDTOQueryKey(mockDTO.id)
    const { result } = renderHook(() => useDeleteField(key), { wrapper })

    act(() => {
      result.current.mutate(mockDTOFields[0].id)
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(touchesUsages(invalidated)).toBe(true)
  })
})
