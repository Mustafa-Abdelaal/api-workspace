import { describe, expect, it } from 'vitest'
import { describeJsonParseFailure, describeSkippedFiles, isJsonFileName } from './importFileErrors'

describe('isJsonFileName', () => {
  it('accepts .json in any letter case', () => {
    expect(isJsonFileName('collection.json')).toBe(true)
    expect(isJsonFileName('Collection.JSON')).toBe(true)
  })

  it('rejects other extensions', () => {
    expect(isJsonFileName('api.yaml')).toBe(false)
    expect(isJsonFileName('json')).toBe(false)
  })
})

describe('describeJsonParseFailure', () => {
  it('names the file and the line and column of the error', () => {
    const source = '{\n  "a": 1,\n  oops\n}'
    let err: unknown
    try {
      JSON.parse(source)
    } catch (e) {
      err = e
    }
    expect(describeJsonParseFailure('bad.json', source, err)).toMatch(/^bad\.json isn't valid JSON \(line 3, column \d+\)\.$/)
  })

  it('names only the file when no position is known', () => {
    expect(describeJsonParseFailure('bad.json', '', new Error('x'))).toBe("bad.json isn't valid JSON.")
  })
})

describe('describeSkippedFiles', () => {
  it('names one or several skipped files', () => {
    expect(describeSkippedFiles(['a.yaml'])).toBe('a.yaml was skipped: only .json files can be imported.')
    expect(describeSkippedFiles(['a.yaml', 'b.txt'])).toBe('a.yaml, b.txt were skipped: only .json files can be imported.')
  })
})
