import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { resetUIStore, useUIStore } from '@/lib/store'
import { changeLineText } from '@/lib/requestChanges'
import { serializeBinaryBody } from '@/lib/multipartBody'
import { useRequestChanges } from './useRequestChanges'
import type { RequestSnapshot } from '@/lib/requestChanges'
import type { MultipartRow } from '@/types/request'

const binaryRow = (fileName: string): MultipartRow => ({ id: `bin-${fileName}`, key: '', value: '', enabled: true, kind: 'binary', fileName })

function baselineOf(bodyMode: RequestSnapshot['bodyMode'], body: string): RequestSnapshot {
  return {
    method: 'POST', url: 'https://api.test/x', pathParams: {}, queryParams: [], headers: [],
    bodyMode, body, formRows: [], urlencodedRows: [], multipartRows: [],
  }
}

describe('useRequestChanges — a Binary tab', () => {
  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({
      requestDrafts: { t1: { method: 'POST', url: 'https://api.test/x', headers: [], body: '' } },
      bodyModes: { t1: 'binary' },
      multipartRows: { t1: [binaryRow('photo.png')] },
    })
  })

  it('names the two files when the tab holds another file than the baseline, and Undo brings the recorded file back', () => {
    const baseline = baselineOf('binary', serializeBinaryBody([binaryRow('old.png')]))
    const { result } = renderHook(() => useRequestChanges('t1', baseline))

    expect(result.current.lines.map(changeLineText)).toEqual(['Body: changed from old.png to photo.png'])

    act(() => result.current.revert(result.current.lines[0]))

    expect(useUIStore.getState().bodyModes.t1).toBe('binary')
    expect(useUIStore.getState().multipartRows.t1.map((r) => r.fileName)).toEqual(['old.png'])
    expect(result.current.lines).toEqual([])
  })

  it('has no lines when the baseline holds the same file', () => {
    const baseline = baselineOf('binary', serializeBinaryBody([binaryRow('photo.png')]))
    const { result } = renderHook(() => useRequestChanges('t1', baseline))

    expect(result.current.lines).toEqual([])
  })

  it('calls the mode Binary, not Raw, when a Fields baseline is compared with a Binary tab', () => {
    const baseline = baselineOf('form', '')
    const { result } = renderHook(() => useRequestChanges('t1', baseline))

    expect(result.current.lines.map(changeLineText)).toEqual(['Body mode: changed from Fields to Binary'])
  })
})
