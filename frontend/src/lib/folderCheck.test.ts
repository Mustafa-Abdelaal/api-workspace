import { describe, expect, it } from 'vitest'
import { describeViolations, folderCheckOutcome, skipReason, type ResponseContract } from './folderCheck'
import type { ExecutionResponse } from '@/types/execution'
import type { Field } from '@/types/field'

const response = (status: number, body = '{}'): ExecutionResponse => ({ status, statusText: '', headers: {}, body, durationMs: 1 })
const contract: ResponseContract = {
  rootFields: [{ name: 'id', type: 'string', required: true, nullable: false } as Field],
  fieldsByResourceId: new Map(),
}

describe('folderCheckOutcome', () => {
  it('counts a reply that is not 2xx, or no reply, as failed', () => {
    expect(folderCheckOutcome(response(302), contract)).toEqual({ kind: 'failed', status: 302 })
    expect(folderCheckOutcome(response(0), null)).toEqual({ kind: 'failed', status: 0 })
  })

  it('does not call a reply passed when there is no contract or no JSON to check', () => {
    expect(folderCheckOutcome(response(200), null)).toEqual({ kind: 'unchecked' })
    expect(folderCheckOutcome(response(200, '<html>'), contract)).toEqual({ kind: 'unchecked' })
  })

  it('checks a 2xx reply against the contract', () => {
    expect(folderCheckOutcome(response(201, '{"id":"1"}'), contract)).toEqual({ kind: 'passed' })
    expect(folderCheckOutcome(response(200, '{"id":5}'), contract)).toEqual({ kind: 'drift', detail: 'wrong type: id' })
  })
})

describe('describeViolations', () => {
  it('names each field once, however many list items break it, and never a value', () => {
    expect(describeViolations([
      { key: 'data[0].currency', type: 'missing_required' },
      { key: 'data[1].currency', type: 'missing_required' },
      { key: 'status', type: 'enum_breach', expected: 'a | b', actual: 'secret' },
    ])).toBe('missing: data[].currency · unknown value: status')
  })
})

describe('skipReason', () => {
  const built = (url: string, unresolvedKeys: string[] = []) =>
    ({ request: { method: 'GET', url, headers: {} }, unresolvedKeys }) as unknown as Parameters<typeof skipReason>[0]

  it('names what has no value, including a variable left in the Base URL', () => {
    expect(skipReason(built('https://a.test/x', [':id', 'token']))).toBe('no value for id, token')
    expect(skipReason(built('{{host}}/x'))).toBe('no value for host')
  })

  it('skips an address with no host, and sends a complete one', () => {
    expect(skipReason(built('/x'))).toBe('no Base URL')
    expect(skipReason(built('https://a.test/x'))).toBeNull()
  })
})
