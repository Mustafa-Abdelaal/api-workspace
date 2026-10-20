import { beforeEach, describe, expect, it } from 'vitest'
import { waitFor } from '@testing-library/react'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockDTO, mockDTOFields, mockUser } from '@/test/handlers'
import { useContractSampleMerge } from './useContractSampleMerge'

const TAB_ID = 'sample-merge-tab'
const ENDPOINT_ID = mockDTO.endpoint_id

function seedDraft(rows = [{ id: 'team-email', key: 'email', value: 'me@example.com', enabled: true }]) {
  useUIStore.setState({
    requestDrafts: { [TAB_ID]: { method: 'POST', url: '/users', headers: [], body: '' } },
    bodyModes: { [TAB_ID]: 'form' },
    formRows: { [TAB_ID]: rows },
  })
}

describe('useContractSampleMerge (ADR 038 §4)', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('keeps the team rows first and adds a sample for every other request field', async () => {
    seedDraft()
    renderHookWithProviders(() => useContractSampleMerge(TAB_ID, ENDPOINT_ID, true))

    const dtoFieldNames = mockDTOFields.filter((f) => f.fieldable_id === mockDTO.id).map((f) => f.name)
    await waitFor(() => expect(useUIStore.getState().formRows[TAB_ID].map((r) => r.key)).toEqual(dtoFieldNames))
    const [email, role] = useUIStore.getState().formRows[TAB_ID]
    expect(email).toEqual({ id: 'team-email', key: 'email', value: 'me@example.com', enabled: true })
    // `role` is optional, so its sample starts switched off (ADR 038 §3).
    expect(role).toMatchObject({ key: 'role', value: 'admin', sample: true, enabled: false })
  })

  it('gives a removed row its sample back', async () => {
    seedDraft()
    renderHookWithProviders(() => useContractSampleMerge(TAB_ID, ENDPOINT_ID, true))
    await waitFor(() => expect(useUIStore.getState().formRows[TAB_ID]).toHaveLength(2))

    useUIStore.getState().removeFormRow(TAB_ID, 'team-email')
    await waitFor(() => expect(useUIStore.getState().formRows[TAB_ID].map((r) => [r.key, r.value, r.sample]))
      .toEqual([['role', 'admin', true], ['email', 'user@example.com', true]]))
    // `email` is required, so its sample is on.
    expect(useUIStore.getState().formRows[TAB_ID][1].enabled).toBe(true)
  })

  it('merges nothing for an endpoint sync does not manage, nor before the draft is seeded', async () => {
    seedDraft()
    const { queryClient } = renderHookWithProviders(() => useContractSampleMerge(TAB_ID, ENDPOINT_ID, false))
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(useUIStore.getState().formRows[TAB_ID]).toHaveLength(1)

    resetUIStore()
    const unseeded = renderHookWithProviders(() => useContractSampleMerge(TAB_ID, ENDPOINT_ID, true))
    await waitFor(() => expect(unseeded.queryClient.isFetching()).toBe(0))
    expect(useUIStore.getState().formRows[TAB_ID]).toBeUndefined()
  })
})
