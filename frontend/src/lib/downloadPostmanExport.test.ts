import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveJsonFile } from './downloadPostmanExport'

describe('downloadPostmanExport', () => {
  let savedBlobs: Blob[]
  let clickedDownloads: string[]
  let objectUrl: string

  beforeEach(() => {
    vi.useFakeTimers()
    savedBlobs = []
    clickedDownloads = []
    objectUrl = 'blob:export-url'
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      savedBlobs.push(blob as Blob)
      return objectUrl
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clickedDownloads.push(this.download)
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('saveJsonFile creates one object URL, clicks an anchor with the file name, and defers revoke by 1s', () => {
    saveJsonFile('report.json', { a: 1 })

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickedDownloads).toEqual(['report.json'])
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1)

    // Revoke is deferred: not called synchronously.
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(objectUrl)
  })

  it('saveJsonFile stores a blob that parses back to the given JSON', async () => {
    saveJsonFile('data.json', { hello: 'world', n: 42 })
    expect(savedBlobs).toHaveLength(1)
    const text = await savedBlobs[0].text()
    expect(JSON.parse(text)).toEqual({ hello: 'world', n: 42 })
  })
})