import { describe, expect, it } from 'vitest'
import { buildFolderCheckReport } from './folderCheckReport'
import type { FolderCheckOutcome, FolderCheckResult } from './folderCheck'
import type { FolderCheckRun } from '@/stores/folderCheckStore'

function result(id: string, path: string, outcome: FolderCheckOutcome): FolderCheckResult {
  return { endpointId: id, method: 'GET', path, outcome }
}

function run(over: Partial<FolderCheckRun> = {}): FolderCheckRun {
  return {
    status: 'done',
    total: 5,
    results: [],
    environmentName: 'Staging',
    startedAt: '2026-12-22T10:00:00.000Z',
    ...over,
  }
}

describe('buildFolderCheckReport', () => {
  it('lists problems first and folds the rest', () => {
    const report = buildFolderCheckReport({
      name: 'Orders',
      run: run({
        results: [
          result('skipped', '/orders/:id', { kind: 'skipped', reason: 'no value for id' }),
          result('passed', '/orders/ok', { kind: 'passed' }),
          result('failed', '/orders/broken', { kind: 'failed', status: 500 }),
          result('unchecked', '/orders/plain', { kind: 'unchecked' }),
          result('drift', '/orders/drift', { kind: 'drift', detail: 'missing: currency' }),
        ],
      }),
    })

    expect(report).toBe([
      '## Check of Orders',
      '',
      '- **Environment:** Staging',
      '- **Checked at:** 2026-12-22T10:00:00.000Z',
      '- **Results:** 1 passed · 1 failed · 1 doesn\'t match contract · 1 skipped',
      '',
      '- `GET /orders/broken`: 500',
      '- `GET /orders/drift`: missing: currency',
      '- `GET /orders/:id`: skipped: no value for id',
      '',
      '1 passed · 1 not checked',
      '',
    ].join('\n'))
  })

  it('says no response for status 0 and none for no environment', () => {
    const report = buildFolderCheckReport({
      name: 'Orders',
      run: run({
        environmentName: null,
        results: [result('down', '/down', { kind: 'failed', status: 0 })],
      }),
    })

    expect(report).toContain('- **Environment:** none')
    expect(report).toContain('- `GET /down`: no response')
  })

  it('drops the query from a path', () => {
    const report = buildFolderCheckReport({
      name: 'Orders',
      run: run({ results: [result('a', '/a?token=abc#x', { kind: 'failed', status: 500 })] }),
    })

    expect(report).toContain('- `GET /a`: 500')
    expect(report).not.toContain('abc')
  })

  it('strips a password from a full URL path', () => {
    const report = buildFolderCheckReport({
      name: 'Orders',
      run: run({ results: [result('a', 'https://ada:s3cret@api.test/orders', { kind: 'failed', status: 500 })] }),
    })

    expect(report).toContain('- `GET https://api.test/orders`: 500')
    expect(report).not.toContain('s3cret')
  })

  it('marks a stopped run', () => {
    const report = buildFolderCheckReport({
      name: 'Orders',
      run: run({
        status: 'stopped',
        total: 5,
        results: [
          result('a', '/a', { kind: 'passed' }),
          result('b', '/b', { kind: 'failed', status: 500 }),
          result('c', '/c', { kind: 'skipped', reason: 'no value for id' }),
        ],
      }),
    })

    expect(report).toContain('- **Results:** 1 passed · 1 failed · 0 don\'t match contract · 1 skipped')
    expect(report).toContain('- **Stopped:** 3 of 5 checked')
  })

  it('leaves out the empty sections', () => {
    const report = buildFolderCheckReport({
      name: 'Orders',
      run: run({
        total: 2,
        results: [
          result('a', '/a', { kind: 'passed' }),
          result('b', '/b', { kind: 'passed' }),
        ],
      }),
    })

    expect(report).not.toContain('- `GET')
    expect(report).not.toContain('not checked')
    expect(report.endsWith('2 passed\n')).toBe(true)
    expect(report).toBe([
      '## Check of Orders',
      '',
      '- **Environment:** Staging',
      '- **Checked at:** 2026-12-22T10:00:00.000Z',
      '- **Results:** 2 passed · 0 failed · 0 don\'t match contract',
      '',
      '2 passed',
      '',
    ].join('\n'))
  })
})
