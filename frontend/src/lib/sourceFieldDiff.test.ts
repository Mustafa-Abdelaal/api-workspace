import { describe, expect, it } from 'vitest'
import {
  compareFields,
  compareQueryParams,
  fieldNoteLabels,
  responseShapeDifferences,
  type FieldComparison,
} from './sourceFieldDiff'
import type { SourceContractField } from '@/types/sourceEnvironments'

const DEV = { id: 'env-dev', name: 'development' }
const STAGING = { id: 'env-staging', name: 'staging' }
const PROD = { id: 'env-prod', name: 'production' }

function field(name: string, overrides: Partial<SourceContractField> = {}): SourceContractField {
  return { name, type: 'string', required: false, nullable: false, ...overrides }
}

function comparison(reference = DEV): FieldComparison {
  return {
    reference,
    sources: [
      { env: DEV, fields: [field('email', { required: true }), field('wallet'), field('pin', { type: 'integer' })] },
      { env: PROD, fields: [field('email', { type: 'integer', required: true }), field('legacy')] },
    ],
  }
}

describe('compareFields', () => {
  it('says nothing without a comparison', () => {
    const result = compareFields([field('email')], null)
    expect(result.notes.size).toBe(0)
    expect(result.alsoOn).toEqual([])
  })

  it('names the environments a field is not on, and those whose definition differs from the row', () => {
    const { notes } = compareFields([field('email', { required: true }), field('wallet')], comparison())

    expect(notes.get('email')).toEqual({ greyed: false, onlyOn: [], notOn: [], differs: [{ env: PROD, text: 'integer' }] })
    expect(notes.get('wallet')).toEqual({ greyed: false, onlyOn: [], notOn: [PROD], differs: [] })
    expect(fieldNoteLabels(notes.get('email')!)).toEqual(['production: integer'])
    expect(fieldNoteLabels(notes.get('wallet')!)).toEqual(['not on: production'])
  })

  it('greys a field the reference environment lacks, naming where it is', () => {
    const { notes } = compareFields([field('legacy'), field('wallet')], comparison(PROD))

    expect(fieldNoteLabels(notes.get('legacy')!)).toEqual(['not on: development'])
    expect(notes.get('wallet')).toEqual({ greyed: true, onlyOn: [DEV], notOn: [], differs: [] })
    expect(fieldNoteLabels(notes.get('wallet')!)).toEqual(['on: development'])
  })

  it('compares type, required and nullable with the row as shown, by word', () => {
    const { notes } = compareFields([field('email', { type: 'integer', nullable: true })], comparison())

    expect(fieldNoteLabels(notes.get('email')!)).toEqual(['development: string, required, not nullable', 'production: required, not nullable'])
  })

  it('leaves a field no environment has, added by hand, without a note', () => {
    expect(compareFields([field('nickname')], comparison()).notes.has('nickname')).toBe(false)
  })

  it('lists fields only other environments have, grouped by where they are', () => {
    const three: FieldComparison = {
      reference: DEV,
      sources: [
        { env: DEV, fields: [field('email'), field('wallet')] },
        { env: STAGING, fields: [field('email'), field('wallet'), field('pin', { type: 'integer' })] },
        { env: PROD, fields: [field('email'), field('legacy', { type: 'boolean' })] },
      ],
    }
    const { alsoOn } = compareFields([field('email')], three)

    expect(alsoOn).toEqual([
      { envs: [DEV, STAGING], fields: [field('wallet')] },
      { envs: [STAGING], fields: [field('pin', { type: 'integer' })] },
      { envs: [PROD], fields: [field('legacy', { type: 'boolean' })] },
    ])
  })
})

describe('compareQueryParams', () => {
  it('compares every parameter against the reference, greying those it lacks', () => {
    const result = compareQueryParams(PROD, [
      { env: PROD, params: [{ key: 'page', required: false }, { key: 'status', required: true }] },
      { env: DEV, params: [{ key: 'page', required: true }, { key: 'search', required: false }] },
    ])

    expect(result).toEqual([
      { key: 'page', required: false, note: { greyed: false, onlyOn: [], notOn: [], differs: [{ env: DEV, text: 'required' }] } },
      { key: 'status', required: true, note: { greyed: false, onlyOn: [], notOn: [DEV], differs: [] } },
      { key: 'search', required: false, note: { greyed: true, onlyOn: [DEV], notOn: [], differs: [] } },
    ])
  })

  it('gives no note to a parameter every environment has alike', () => {
    const result = compareQueryParams(DEV, [
      { env: DEV, params: [{ key: 'page', required: false }] },
      { env: PROD, params: [{ key: 'page', required: false }] },
    ])
    expect(result).toEqual([{ key: 'page', required: false, note: null }])
  })
})

describe('responseShapeDifferences', () => {
  const row = { response_shape: 'single' as const, response_wrapped: true }

  it('names environments returning another shape or Resource', () => {
    const result = responseShapeDifferences(row, 'schema:UserResource', [
      { env: DEV, response_shape: 'single', response_wrapped: true, response_resource_key: 'schema:UserResource' },
      { env: STAGING, response_shape: 'paginated', response_wrapped: true, response_resource_key: 'schema:UserResource' },
      { env: PROD, response_shape: 'list', response_wrapped: false, response_resource_key: 'schema:LegacyUser' },
    ])

    expect(result).toEqual([
      { env: STAGING, text: 'Paginated list under data' },
      { env: PROD, text: 'List, not under data, returns LegacyUser' },
    ])
  })

  it('reads a generated or missing Resource in words', () => {
    const result = responseShapeDifferences(row, 'schema:UserResource', [
      { env: DEV, response_shape: 'single', response_wrapped: true, response_resource_key: 'response:GET /users' },
      { env: PROD, response_shape: 'single', response_wrapped: true, response_resource_key: null },
    ])

    expect(result).toEqual([
      { env: DEV, text: 'returns a generated Resource' },
      { env: PROD, text: 'returns no Resource' },
    ])
  })
})
