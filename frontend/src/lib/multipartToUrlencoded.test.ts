import { beforeEach, describe, expect, it } from 'vitest'
import { serializeMultipartRows } from '@/lib/multipartBody'
import { resetUIStore, useUIStore } from '@/lib/store'
import type { MultipartRow, RequestDraft } from '@/types/request'

const URL = 'https://api.example.com/upload'

function textRow(key: string, value: string, enabled = true): MultipartRow {
  return { id: `t-${key}`, key, value, enabled, kind: 'text' }
}
function fileRow(key: string, fileName?: string): MultipartRow {
  return { id: `f-${key}`, key, value: '', enabled: true, kind: 'file', fileName }
}
function draft(body = ''): RequestDraft {
  return { method: 'POST', url: URL, headers: [], body }
}

describe('switching a Form-data tab to Urlencoded', () => {
  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({
      requestDrafts: { t1: draft() },
      bodyModes: { t1: 'raw' },
      formRows: {},
      urlencodedRows: {},
      multipartRows: {},
    })
  })

  it('seeds Urlencoded rows from the Form-data Text rows', () => {
    const rows = [textRow('a', '1'), textRow('b', '2', false), fileRow('avatar', 'face.png')]
    useUIStore.setState({
      requestDrafts: { t1: draft(serializeMultipartRows(rows)) },
      bodyModes: { t1: 'multipart' },
      multipartRows: { t1: rows },
    })

    useUIStore.getState().setBodyMode('t1', 'urlencoded')

    const state = useUIStore.getState()
    expect(state.urlencodedRows.t1.map((r) => [r.key, r.value, r.enabled])).toEqual([
      ['a', '1', true],
      ['b', '2', false],
    ])
    expect(state.bodyModes.t1).toBe('urlencoded')
  })

  it('never reads a saved part list as one key', () => {
    useUIStore.setState({
      requestDrafts: { t1: draft('[{"key":"a","type":"text","value":"1","enabled":true}]') },
    })

    useUIStore.getState().setBodyMode('t1', 'urlencoded')

    const state = useUIStore.getState()
    expect(state.urlencodedRows.t1).toHaveLength(0)
    expect(state.bodyModes.t1).toBe('urlencoded')
  })

  it('a Form-data tab with only a File row opens Urlencoded empty', () => {
    const rows = [fileRow('avatar', 'face.png')]
    useUIStore.setState({
      requestDrafts: { t1: draft(serializeMultipartRows(rows)) },
      bodyModes: { t1: 'multipart' },
      multipartRows: { t1: rows },
    })

    useUIStore.getState().setBodyMode('t1', 'urlencoded')

    const state = useUIStore.getState()
    expect(state.urlencodedRows.t1).toHaveLength(0)
    expect(state.bodyModes.t1).toBe('urlencoded')
  })

  it('still reads an a=b body', () => {
    useUIStore.setState({ requestDrafts: { t1: draft('a=1&b=2') } })

    useUIStore.getState().setBodyMode('t1', 'urlencoded')

    expect(useUIStore.getState().urlencodedRows.t1.map((r) => [r.key, r.value])).toEqual([['a', '1'], ['b', '2']])
  })
})
