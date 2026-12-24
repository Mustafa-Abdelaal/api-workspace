// The desktop app's GET-with-body path end to end: dispatch() → desktopGet → the real main-process
// sender (electron/httpGet.js) → a real local server. Only the IPC bridge is stood in for.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { http, passthrough } from 'msw'
// @ts-expect-error the app's tsconfig has no Node types; these load only in this test
import { createRequire } from 'node:module'
import { server } from '@/test/server'
import { dispatch, DISPATCH_CANCELLED_MESSAGE } from './requestDispatcher'

const nodeRequire = createRequire(import.meta.url)
const nodeHttp = nodeRequire('node:http')
const nodeHttps = nodeRequire('node:https')
const zlib = nodeRequire('node:zlib')
const { EventEmitter } = nodeRequire('node:events')
const { readFileSync } = nodeRequire('node:fs')
const { sendGetWithBody } = nodeRequire('../../../electron/httpGet.js')

interface Seen {
  method: string
  url: string
  headers: Record<string, string>
  body: string
}

let seen: Seen[] = []
let target: string
let other: string
const servers: { close: () => void; closeAllConnections: () => void }[] = []

function listen(): Promise<string> {
  const instance = nodeHttp.createServer(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Node types are not in the app build
    (req: any, res: any) => {
      let body = ''
      req.on('data', (chunk: unknown) => (body += String(chunk)))
      req.on('end', () => {
        seen.push({ method: req.method, url: req.url, headers: req.headers, body })
        if (req.url === '/hang') return
        if (req.url === '/moved') {
          res.writeHead(302, { Location: '/search' }).end()
        } else if (req.url === '/see-other') {
          res.writeHead(303, { Location: '/search' }).end()
        } else if (req.url === '/elsewhere') {
          res.writeHead(307, { Location: `${other}/search` }).end()
        } else if (req.url === '/there-and-back') {
          res.writeHead(307, { Location: `${other}/back` }).end()
        } else if (req.url === '/back') {
          res.writeHead(307, { Location: `${target}/search` }).end()
        } else if (req.url === '/loop') {
          res.writeHead(302, { Location: '/loop' }).end()
        } else if (req.url === '/gzip') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' })
          res.end(zlib.gzipSync('{"zipped":true}'))
        } else {
          res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': ['a=1', 'b=2'] })
          res.end('{"ok":true}')
        }
      })
    },
  )
  servers.push(instance)
  return new Promise((resolve) => {
    instance.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${instance.address().port}`))
  })
}

beforeAll(async () => {
  target = await listen()
  other = await listen()
})

afterAll(() => {
  for (const instance of servers) {
    instance.closeAllConnections()
    instance.close()
  }
})

const pending = new Map<number, AbortController>()

beforeEach(() => {
  seen = []
  // Let the sender's real requests through the mock server.
  server.use(http.all(/^https?:\/\/127\.0\.0\.1:/, () => passthrough()))
  window.electronAPI = {
    versions: { node: 'test', chrome: 'test', electron: 'test' },
    isDesktop: true,
    oauth2Authorize: vi.fn(),
    sendGetWithBody: async (id, request) => {
      const controller = new AbortController()
      pending.set(id, controller)
      return sendGetWithBody(request, controller.signal)
    },
    abortGetWithBody: (id) => pending.get(id)?.abort(),
  }
})

afterEach(() => {
  delete (window as { electronAPI?: unknown }).electronAPI
})

const get = (path: string, headers: Record<string, string> = {}, body = '{"q":"é"}') =>
  dispatch({ method: 'GET', url: `${target}${path}`, headers, body })

describe('desktop app — GET with a body', () => {
  it('sends the method, headers and body bytes, and returns the response', async () => {
    const result = await get('/search', { 'Content-Type': 'application/json', Authorization: 'Bearer t' })

    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ method: 'GET', url: '/search', body: '{"q":"é"}' })
    expect(seen[0].headers['content-type']).toBe('application/json')
    expect(seen[0].headers['content-length']).toBe('10')
    expect(seen[0].headers.authorization).toBe('Bearer t')
    expect(result.response.status).toBe(200)
    expect(result.response.body).toBe('{"ok":true}')
    expect(result.response.headers['set-cookie']).toBe('a=1\nb=2')
  })

  it('sends Form-data parts under the boundary its Content-Type names', async () => {
    await dispatch({
      method: 'GET',
      url: `${target}/search`,
      headers: {},
      body: null,
      multipart: [{ kind: 'text', name: 'term', value: 'books' }],
    })

    const boundary = /^multipart\/form-data; boundary=(.+)$/.exec(seen[0].headers['content-type'])?.[1]
    expect(boundary).toBeTruthy()
    expect(seen[0].body).toContain(`--${boundary}`)
    expect(seen[0].body).toContain('name="term"\r\n\r\nbooks')
  })

  it('decodes a compressed response', async () => {
    const result = await get('/gzip')

    expect(result.response.body).toBe('{"zipped":true}')
  })

  it('follows a redirect with the body, keeping credentials on the same origin', async () => {
    const result = await get('/moved', { Authorization: 'Bearer t' })

    expect(result.response.status).toBe(200)
    expect(seen.map((r) => r.url)).toEqual(['/moved', '/search'])
    expect(seen[1]).toMatchObject({ method: 'GET', body: '{"q":"é"}' })
    expect(seen[1].headers.authorization).toBe('Bearer t')
  })

  it('drops the body and its Content-Type after a 303', async () => {
    const result = await get('/see-other', { 'Content-Type': 'application/json' })

    expect(result.response.status).toBe(200)
    expect(seen.map((r) => r.url)).toEqual(['/see-other', '/search'])
    expect(seen[1].body).toBe('')
    expect(seen[1].headers['content-type']).toBeUndefined()
  })

  it.each(['http://pms.test/api/search', 'https://api.example.com/search'])(
    'sends one to the host name %s itself, not through the Postboy server',
    async (url) => {
      const bridge = vi.fn().mockResolvedValue({ status: 200, statusText: 'OK', headers: {}, body: new Uint8Array() })
      window.electronAPI!.sendGetWithBody = bridge

      const result = await dispatch({ method: 'GET', url, headers: {}, body: '{}' })

      expect(result.response.status).toBe(200)
      expect(bridge).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ url }))
    },
  )

  it('says a certificate it cannot verify is why nothing was sent', async () => {
    // Stands in for a self-signed server: Node can't make a certificate, and a test key stays out of the repo.
    const spy = vi.spyOn(nodeHttps, 'request').mockImplementation(() => {
      const request = new EventEmitter()
      const error = Object.assign(new Error('self-signed certificate'), { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' })
      return Object.assign(request, { end: () => queueMicrotask(() => request.emit('error', error)) })
    })

    const result = await dispatch({ method: 'GET', url: 'https://localhost/search', headers: {}, body: '{}' })
    spy.mockRestore()

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toBe(
      'Could not verify the server’s certificate (self-signed certificate). A GET with a body is only sent over HTTPS with a trusted certificate — use http://, or remove the body',
    )
  })

  it('carries no body and only harmless headers when a redirect changes origin', async () => {
    const result = await get('/elsewhere', {
      Accept: 'application/json',
      Authorization: 'Bearer t',
      Cookie: 's=1',
      'Content-Type': 'application/json',
      'User-Agent': 'Mine',
      'X-API-Key': 'k',
      'X-Auth-Token': 't',
      'X-Trace': '7',
    })

    expect(result.response.status).toBe(200)
    expect(seen.map((r) => r.url)).toEqual(['/elsewhere', '/search'])
    expect(seen[0]).toMatchObject({ body: '{"q":"é"}', headers: { 'x-api-key': 'k', 'x-auth-token': 't' } })
    expect(seen[1].body).toBe('')
    const { host, ...carried } = seen[1].headers
    expect(host).toBe(new URL(other).host)
    expect(carried).toEqual({
      accept: 'application/json',
      'accept-encoding': 'gzip, deflate, br',
      'user-agent': 'Mine',
      'content-length': '0',
      connection: 'close',
    })
  })

  it('does not bring the secrets back when a later redirect returns to the first origin', async () => {
    await get('/there-and-back', { 'X-API-Key': 'k' })

    expect(seen.map((r) => r.url)).toEqual(['/there-and-back', '/back', '/search'])
    expect(seen[2].body).toBe('')
    expect(seen[2].headers['x-api-key']).toBeUndefined()
  })

  it('gives up on a redirect loop', async () => {
    const result = await get('/loop')

    expect(result.response.status).toBe(0)
    expect(result.response.statusText).toBe('More than 5 redirects')
  })

  it('reports Stop as a cancelled request', async () => {
    const controller = new AbortController()
    const sent = dispatch(
      { method: 'GET', url: `${target}/hang`, headers: {}, body: '{}' },
      { signal: controller.signal },
    )
    await vi.waitFor(() => expect(seen).toHaveLength(1))
    controller.abort()

    expect((await sent).response.statusText).toBe(DISPATCH_CANCELLED_MESSAGE)
  })

  it('says a refused connection is unreachable', async () => {
    const result = await dispatch({ method: 'GET', url: 'http://127.0.0.1:1/x', headers: {}, body: '{}' })

    expect(result.response.statusText).toMatch(/it appears to be unreachable/)
  })

  it('suggests http:// when a plain HTTP server is addressed over HTTPS', async () => {
    const result = await dispatch({
      method: 'GET',
      url: `${target.replace('http:', 'https:')}/search`,
      headers: {},
      body: '{}',
    })

    expect(result.response.statusText).toMatch(/Try http:\/\/127\.0\.0\.1/)
  })

  it('refuses anything but http(s) and a byte body', async () => {
    const body = new Uint8Array()

    expect(await sendGetWithBody({ url: 'file:///etc/passwd', headers: {}, body })).toMatchObject({ error: 'failed' })
    expect(await sendGetWithBody({ url: target, headers: {}, body: 'x' })).toMatchObject({ error: 'failed' })
    expect(seen).toHaveLength(0)
  })

  it('is packaged with the desktop app', () => {
    const electron: string = nodeRequire.resolve('../../../electron/httpGet.js').replace(/httpGet\.js$/, '')
    const read = (file: string): string => readFileSync(`${electron}${file}`, 'utf8')
    const packaged = JSON.parse(read('package.json')).build.files

    for (const [, name] of read('main.js').matchAll(/require\('\.\/([^']+)'\)/g)) {
      expect(packaged).toContain(`${name}.js`)
    }
  })
})
