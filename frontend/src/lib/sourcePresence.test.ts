import { describe, expect, it } from 'vitest'
import { endpointPresence, joinEnvironmentNames, presenceChipLabel, UNTAGGED } from './sourcePresence'
import type { IntegrationContract, SourceEnvironments } from '@/types/sourceEnvironments'

const dev = { id: 'env-dev', name: 'development' }
const prod = { id: 'env-prod', name: 'production' }
const staging = { id: 'env-staging', name: 'staging' }

function contract(id: string, environment: IntegrationContract['environment']): IntegrationContract {
  return { id, environment, source: null, summary: null, synced_at: '2026-10-04T10:00:00.000000Z' }
}

/** Contracts most recently synced first: development, then production, then the Manual push. */
const data: SourceEnvironments = {
  contracts: [contract('c-dev', dev), contract('c-prod', prod), contract('c-manual', null)],
  endpoints: [
    { key: 'GET /both', contracts: [{ id: 'c-dev', compare_hash: 'a' }, { id: 'c-prod', compare_hash: 'a' }] },
    { key: 'GET /differs', contracts: [{ id: 'c-dev', compare_hash: 'a' }, { id: 'c-prod', compare_hash: 'b' }] },
    { key: 'GET /dev-only', contracts: [{ id: 'c-dev', compare_hash: 'a' }] },
    { key: 'GET /manual-only', contracts: [{ id: 'c-manual', compare_hash: 'a' }] },
  ],
}

describe('endpointPresence', () => {
  it('is untagged for a hand-made endpoint, an unknown key, a key only the Manual push has, or no tagged contract', () => {
    expect(endpointPresence(data, null, null)).toBe(UNTAGGED)
    expect(endpointPresence(undefined, 'GET /both', null)).toBe(UNTAGGED)
    expect(endpointPresence(data, 'GET /unknown', dev.id)).toBe(UNTAGGED)
    expect(endpointPresence(data, 'GET /manual-only', dev.id)).toBe(UNTAGGED)
    expect(
      endpointPresence({ contracts: [contract('c-manual', null)], endpoints: [data.endpoints[3]] }, 'GET /manual-only', null),
    ).toBe(UNTAGGED)
  })

  it('shows no chips and no greying for an endpoint every tagged environment has', () => {
    const p = endpointPresence(data, 'GET /both', null)
    expect(p.presentIn).toEqual([dev, prod])
    expect(p.missingFrom).toEqual([])
    expect(p.greyed).toBe(false)
    expect(p.chips).toEqual([])
    expect(p.differsOn).toEqual([])
  })

  it('without an active tagged environment, chips a tagged endpoint missing from some, and greys nothing', () => {
    const p = endpointPresence(data, 'GET /dev-only', null)
    expect(p.greyed).toBe(false)
    expect(p.chips).toEqual([dev])
    expect(p.missingFrom).toEqual([prod])
  })

  it('greys and chips an endpoint the active tagged environment lacks', () => {
    const p = endpointPresence(data, 'GET /dev-only', prod.id)
    expect(p.activeTagged).toEqual(prod)
    expect(p.greyed).toBe(true)
    expect(p.chips).toEqual([dev])
  })

  it('under an active tagged environment that has it, shows no chip even though another lacks it', () => {
    const withStaging: SourceEnvironments = {
      contracts: [contract('c-staging', staging), ...data.contracts],
      endpoints: data.endpoints,
    }
    const p = endpointPresence(withStaging, 'GET /dev-only', dev.id)
    expect(p.greyed).toBe(false)
    expect(p.chips).toEqual([])
    expect(p.missingFrom).toEqual([staging, prod])
  })

  it('treats an active environment without a contract as none active', () => {
    const p = endpointPresence(data, 'GET /dev-only', 'env-local')
    expect(p.activeTagged).toBeNull()
    expect(p.greyed).toBe(false)
    expect(p.chips).toEqual([dev])
  })

  it('reports where the comparison hash differs, relative to the active tagged environment', () => {
    expect(endpointPresence(data, 'GET /differs', prod.id)).toMatchObject({ reference: prod, differsOn: [dev] })
  })

  it('falls back to the most recently synced environment that has it when none is active, or the active one lacks it', () => {
    expect(endpointPresence(data, 'GET /differs', null)).toMatchObject({ reference: dev, differsOn: [prod] })
    const withStaging: SourceEnvironments = {
      contracts: [contract('c-staging', staging), ...data.contracts],
      endpoints: data.endpoints,
    }
    expect(endpointPresence(withStaging, 'GET /differs', staging.id)).toMatchObject({
      greyed: true,
      reference: dev,
      differsOn: [prod],
    })
  })
})

describe('environment labels', () => {
  it('joins names as prose and words the sidebar chip', () => {
    expect(joinEnvironmentNames([dev])).toBe('development')
    expect(joinEnvironmentNames([dev, staging, prod])).toBe('development, staging and production')
    expect(presenceChipLabel([dev])).toBe('only on development')
    expect(presenceChipLabel([dev, staging])).toBe('on development and staging')
  })
})
