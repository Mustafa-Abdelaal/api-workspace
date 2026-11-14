import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadResponseBody, responseBodyExtension, responseBodyFileName } from './downloadResponseBody'

describe('responseBodyExtension', () => {
  it.each([
    ['application/json; charset=utf-8', 'json'],
    ['application/problem+json', 'json'],
    ['text/html', 'html'],
    ['application/xml', 'xml'],
    ['image/svg+xml', 'xml'],
    ['text/plain', 'txt'],
    ['application/octet-stream', 'bin'],
    [null, 'bin'],
  ])('maps %s to .%s', (contentType, extension) => {
    expect(responseBodyExtension(contentType)).toBe(extension)
  })
})

describe('responseBodyFileName', () => {
  it('uses the endpoint name with characters a file name cannot hold removed', () => {
    expect(responseBodyFileName('List users: /v1', 'application/json')).toBe('List users v1.json')
  })

  it('falls back to "response" without a name', () => {
    expect(responseBodyFileName(null, 'text/plain')).toBe('response.txt')
  })
})

describe('downloadResponseBody', () => {
  afterEach(() => vi.restoreAllMocks())

  it('hands the body to an anchor download with the file name', async () => {
    let saved: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved = blob as Blob
      return 'blob:test'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('users.json')
    })

    downloadResponseBody('{"a":1}', 'users.json', 'application/json; charset=utf-8')

    expect(click).toHaveBeenCalledTimes(1)
    expect(saved?.type).toBe('application/json')
    expect(await saved?.text()).toBe('{"a":1}')
  })
})
