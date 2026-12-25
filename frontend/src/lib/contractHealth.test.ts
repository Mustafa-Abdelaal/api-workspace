import { describe, expect, it } from 'vitest'
import { computeContractHealthRows, hasChangedSinceViewed } from './contractHealth'
import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'
import type { RequestDTO } from '@/types/dto'
import type { Field } from '@/types/field'
import type { EndpointExample } from '@/types/example'

function makeEndpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    id: 'ep-1',
    project_id: 'proj-1',
    folder_id: null,
    order: 0,
    resource_id: null,
    request_schema_id: null,
    response_shape: 'single',
    response_wrapped: true,
    method: 'GET',
    path: '/users',
    name: null,
    description: null,
    auth_type: 'none',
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
    ...overrides,
  }
}

function makeResource(overrides: Partial<Resource> = {}): Resource {
  return {
    id: 'res-1',
    project_id: 'proj-1',
    parent_id: null,
    name: 'User',
    description: null,
    source: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

function makeDTO(overrides: Partial<RequestDTO> = {}): RequestDTO {
  return {
    id: 'dto-1',
    endpoint_id: 'ep-1',
    description: null,
    used_by_count: 1,
    used_by: [],
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

function makeField(overrides: Partial<Field> = {}): Field {
  return {
    id: 'field-1',
    fieldable_id: 'dto-1',
    fieldable_type: 'dto',
    name: 'email',
    type: 'string',
    required: true,
    nullable: false,
    default_value: null,
    example: null,
    description: null,
    enum_values: null,
    enum_labels: null, sample_value: null, alternatives: null,
    resource_id: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

function makeExample(overrides: Partial<EndpointExample> = {}): EndpointExample {
  return {
    id: 'ex-1',
    endpoint_id: 'ep-1',
    name: 'Happy Path',
    request_method: null,
    request_url: null,
    request_headers: null,
    request_query_params: null,
    request_body: null,
    response_status_code: 200,
    response_body: null,
    response_headers: null,
    response_body_text: null,
    contract_snapshot: null,
    generated: false,
    order: 0,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

describe('computeContractHealthRows', () => {
  // ── Happy path ─────────────────────────────────────────────────────────────

  it('reports DTO linkage and field count when a DTO exists', () => {
    const endpoint = makeEndpoint()
    const dto = makeDTO()
    const fields = [makeField({ name: 'email' }), makeField({ id: 'field-2', name: 'role' })]

    const [row] = computeContractHealthRows(
      [endpoint],
      [],
      { [endpoint.id]: dto },
      { [dto.id]: fields },
      {},
      {},
      {},
    )

    expect(row.dtoLinked).toBe(true)
    expect(row.dtoFieldCount).toBe(2)
  })

  it('reports resource linkage, name, and field count when a resource is linked', () => {
    const resource = makeResource()
    const endpoint = makeEndpoint({ resource_id: resource.id })
    const fields = [makeField({ fieldable_type: 'resource', fieldable_id: resource.id, name: 'id' })]

    const [row] = computeContractHealthRows(
      [endpoint],
      [resource],
      {},
      {},
      { [resource.id]: fields },
      {},
      {},
    )

    expect(row.resourceLinked).toBe(true)
    expect(row.resourceName).toBe('User')
    expect(row.resourceFieldCount).toBe(1)
  })

  it('leaves generated "From contract" examples out of the count, so a synced endpoint nobody documented shows None', () => {
    const endpoint = makeEndpoint()
    const generated = makeExample({ id: 'ex-generated', name: 'From contract', generated: true })

    const [none] = computeContractHealthRows([endpoint], [], {}, {}, {}, { [endpoint.id]: [generated] }, {})
    expect(none.exampleCount).toBe(0)

    const saved = makeExample({ id: 'ex-saved' })
    const [one] = computeContractHealthRows([endpoint], [], {}, {}, {}, { [endpoint.id]: [generated, saved] }, {})
    expect(one.exampleCount).toBe(1)
  })

  it('counts examples and flags the ones whose contract_snapshot has since diverged', () => {
    const endpoint = makeEndpoint()
    const dto = makeDTO()
    const currentFields = [makeField({ name: 'email' })]
    const freshExample = makeExample({ id: 'ex-fresh', contract_snapshot: null })
    const staleExample = makeExample({
      id: 'ex-stale',
      contract_snapshot: { dto: [{ name: 'email' }, { name: 'legacyField' }].map((f) => ({ ...f, type: 'string' })), resource: null },
    })

    const [row] = computeContractHealthRows(
      [endpoint],
      [],
      { [endpoint.id]: dto },
      { [dto.id]: currentFields },
      {},
      { [endpoint.id]: [freshExample, staleExample] },
      {},
    )

    expect(row.exampleCount).toBe(2)
    expect(row.staleExampleCount).toBe(1)
  })

  it("counts the endpoint's extra response fields and names its response shape (ADR 030)", () => {
    const resource = makeResource()
    const endpoint = makeEndpoint({ resource_id: resource.id, response_shape: 'paginated' })
    const extra = [
      makeField({ id: 'x-1', fieldable_type: 'endpoint', fieldable_id: endpoint.id, name: 'message' }),
      makeField({ id: 'x-2', fieldable_type: 'endpoint', fieldable_id: endpoint.id, name: 'status' }),
    ]

    const [row] = computeContractHealthRows([endpoint], [resource], {}, {}, { [resource.id]: [] }, {}, { [endpoint.id]: extra })

    expect(row.extraFieldCount).toBe(2)
    expect(row.responseShape).toBe('Paginated list under data')
  })

  it('reports no extra fields or shape without a linked Resource', () => {
    const endpoint = makeEndpoint()
    const [row] = computeContractHealthRows([endpoint], [], {}, {}, {}, {}, { [endpoint.id]: [makeField()] })

    expect(row.extraFieldCount).toBe(0)
    expect(row.responseShape).toBeNull()
  })

  it('flags an example whose response shape or extra fields have changed since capture', () => {
    const resource = makeResource()
    const endpoint = makeEndpoint({ resource_id: resource.id, response_shape: 'list' })
    const resourceFields = [makeField({ fieldable_type: 'resource', fieldable_id: resource.id, name: 'id' })]
    const snapshotResource = [{ name: 'id', type: 'string' }]
    const sameShape = makeExample({
      id: 'ex-same',
      contract_snapshot: { dto: null, resource: snapshotResource, response: { shape: 'list', wrapped: true, extra: [] } },
    })
    const oldShape = makeExample({
      id: 'ex-old-shape',
      contract_snapshot: { dto: null, resource: snapshotResource, response: { shape: 'single', wrapped: true, extra: [] } },
    })

    const [row] = computeContractHealthRows(
      [endpoint],
      [resource],
      {},
      {},
      { [resource.id]: resourceFields },
      { [endpoint.id]: [sameShape, oldShape] },
      { [endpoint.id]: [] },
    )

    expect(row.staleExampleCount).toBe(1)
  })

  it("counts an extra field's edit time in lastModifiedAt", () => {
    const resource = makeResource()
    const endpoint = makeEndpoint({ resource_id: resource.id })
    const extra = [makeField({ fieldable_type: 'endpoint', fieldable_id: endpoint.id, updated_at: '2026-05-01T00:00:00.000000Z' })]

    const [row] = computeContractHealthRows([endpoint], [resource], {}, {}, { [resource.id]: [] }, {}, { [endpoint.id]: extra })

    expect(row.lastModifiedAt).toBe('2026-05-01T00:00:00.000000Z')
  })

  // ── Empty / boundary states ─────────────────────────────────────────────────

  it('reports no DTO/resource/examples when nothing is linked or saved', () => {
    const endpoint = makeEndpoint()

    const [row] = computeContractHealthRows([endpoint], [], {}, {}, {}, {}, {})

    expect(row.dtoLinked).toBe(false)
    expect(row.dtoFieldCount).toBe(0)
    expect(row.resourceLinked).toBe(false)
    expect(row.resourceName).toBeNull()
    expect(row.resourceFieldCount).toBe(0)
    expect(row.exampleCount).toBe(0)
    expect(row.staleExampleCount).toBe(0)
  })

  it('does not crash when an endpoint references a resource_id absent from the resources list', () => {
    const endpoint = makeEndpoint({ resource_id: 'missing-resource' })

    const [row] = computeContractHealthRows([endpoint], [], {}, {}, {}, {}, {})

    expect(row.resourceLinked).toBe(false)
  })

  it('produces one row per endpoint, preserving order and isolating each endpoint\'s own data', () => {
    const endpointA = makeEndpoint({ id: 'ep-a', path: '/a' })
    const endpointB = makeEndpoint({ id: 'ep-b', path: '/b' })
    const dtoA = makeDTO({ id: 'dto-a', endpoint_id: 'ep-a' })

    const rows = computeContractHealthRows(
      [endpointA, endpointB],
      [],
      { [endpointA.id]: dtoA, [endpointB.id]: null },
      { [dtoA.id]: [makeField()] },
      {},
      {},
      {},
    )

    expect(rows).toHaveLength(2)
    expect(rows[0].endpointId).toBe('ep-a')
    expect(rows[0].dtoLinked).toBe(true)
    expect(rows[1].endpointId).toBe('ep-b')
    expect(rows[1].dtoLinked).toBe(false)
  })

  // ── lastModifiedAt ───────────────────────────────────────────────────────────

  it('reports the endpoint\'s own updated_at as lastModifiedAt when nothing else is linked', () => {
    const endpoint = makeEndpoint({ updated_at: '2026-03-01T00:00:00.000000Z' })

    const [row] = computeContractHealthRows([endpoint], [], {}, {}, {}, {}, {})

    expect(row.lastModifiedAt).toBe('2026-03-01T00:00:00.000000Z')
  })

  it('picks the most recent timestamp across the endpoint, DTO, resource, and their fields', () => {
    const endpoint = makeEndpoint({ resource_id: 'res-1', updated_at: '2026-01-01T00:00:00.000000Z' })
    const dto = makeDTO({ updated_at: '2026-01-05T00:00:00.000000Z' })
    const resource = makeResource({ id: 'res-1', updated_at: '2026-01-02T00:00:00.000000Z' })
    const dtoField = makeField({ id: 'field-dto', updated_at: '2026-01-10T00:00:00.000000Z' })
    const resourceField = makeField({
      id: 'field-res',
      fieldable_type: 'resource',
      fieldable_id: 'res-1',
      updated_at: '2026-01-03T00:00:00.000000Z',
    })

    const [row] = computeContractHealthRows(
      [endpoint],
      [resource],
      { [endpoint.id]: dto },
      { [dto.id]: [dtoField] },
      { [resource.id]: [resourceField] },
      {},
      {},
    )

    expect(row.lastModifiedAt).toBe('2026-01-10T00:00:00.000000Z')
  })
})

describe('hasChangedSinceViewed', () => {
  it('flags a row modified after the last-viewed timestamp', () => {
    expect(
      hasChangedSinceViewed(
        { lastModifiedAt: '2026-01-10T00:00:00.000000Z' },
        '2026-01-05T00:00:00.000000Z',
      ),
    ).toBe(true)
  })

  it('does not flag a row modified before the last-viewed timestamp', () => {
    expect(
      hasChangedSinceViewed(
        { lastModifiedAt: '2026-01-01T00:00:00.000000Z' },
        '2026-01-05T00:00:00.000000Z',
      ),
    ).toBe(false)
  })

  it('does not flag when lastViewedAt is null (never viewed before)', () => {
    expect(hasChangedSinceViewed({ lastModifiedAt: '2026-01-10T00:00:00.000000Z' }, null)).toBe(false)
  })

  it('does not flag when the row has no lastModifiedAt', () => {
    expect(hasChangedSinceViewed({ lastModifiedAt: null }, '2026-01-05T00:00:00.000000Z')).toBe(false)
  })
})
