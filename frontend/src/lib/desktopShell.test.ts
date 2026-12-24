// The desktop shell's lockdown: the real electron/main.js and preload.js, loaded with a stand-in for
// the `electron` module that records the handlers they install.
import { beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error the app's tsconfig has no Node types; these load only in this test
import { createRequire } from 'node:module'

/* eslint-disable @typescript-eslint/no-explicit-any -- Electron's types are not in the app build */
const nodeRequire = createRequire(import.meta.url)
const Module = nodeRequire('node:module')
const MAIN = nodeRequire.resolve('../../../electron/main.js')
const PRELOAD = nodeRequire.resolve('../../../electron/preload.js')

function runWithElectron(file: string, electron: unknown) {
  const load = Module._load
  Module._load = (request: string, ...rest: unknown[]) =>
    request === 'electron' ? electron : load(request, ...rest)
  try {
    delete nodeRequire.cache[file]
    nodeRequire(file)
  } finally {
    Module._load = load
  }
}

function fakeSession() {
  return {
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
    webRequest: { onBeforeSendHeaders: vi.fn(), onHeadersReceived: vi.fn() },
  }
}

const handlerOf = (register: any) => register.mock.calls[0].at(-1)

async function startShell({ isPackaged = false } = {}) {
  const windows: any[] = []
  let lastId = 0
  const appEvents: Record<string, any> = {}
  const ipcChannels: string[] = []
  const defaultSession = fakeSession()
  const openExternal = vi.fn().mockResolvedValue(undefined)
  const showMessageBox = vi.fn()

  class BrowserWindow {
    static getAllWindows = () => windows
    events: Record<string, any> = {}
    pageEvents: Record<string, any> = {}
    webContents = {
      id: ++lastId,
      on: (name: string, handler: unknown) => (this.pageEvents[name] = handler),
      setWindowOpenHandler: vi.fn(),
      openDevTools: vi.fn(),
    }
    loadURL = vi.fn().mockResolvedValue(undefined)
    loadFile = vi.fn().mockResolvedValue(undefined)
    isDestroyed = () => false
    on = (name: string, handler: unknown) => (this.events[name] = handler)
    constructor() {
      windows.push(this)
    }
  }

  runWithElectron(MAIN, {
    app: {
      isPackaged,
      on: (name: string, handler: unknown) => (appEvents[name] = handler),
      whenReady: () => Promise.resolve(),
      quit: vi.fn(),
    },
    BrowserWindow,
    ipcMain: {
      on: (channel: string) => ipcChannels.push(channel),
      handle: (channel: string) => ipcChannels.push(channel),
    },
    dialog: { showMessageBox },
    session: { defaultSession, fromPartition: fakeSession },
    shell: { openExternal },
  })
  await vi.waitFor(() => expect(windows).toHaveLength(1))

  return { win: windows[0], windows, appEvents, ipcChannels, defaultSession, openExternal, showMessageBox }
}

type Shell = Awaited<ReturnType<typeof startShell>>

/** Whether the main window may go to `url`. */
function navigates(shell: Shell, url: string, event = 'will-navigate'): boolean {
  const preventDefault = vi.fn()
  shell.win.pageEvents[event]({ url, preventDefault })
  return preventDefault.mock.calls.length === 0
}

describe('desktop shell — links and navigation', () => {
  let shell: Shell
  beforeEach(async () => {
    shell = await startShell()
  })

  const openWindow = (url: string) => handlerOf(shell.win.webContents.setWindowOpenHandler)({ url })

  it.each(['http://wiki.test/a?b=1', 'https://docs.example.com/x', 'mailto:team@example.com'])(
    'opens %s in the system browser, not in a window',
    (url) => {
      expect(openWindow(url)).toEqual({ action: 'deny' })
      expect(shell.openExternal).toHaveBeenCalledExactlyOnceWith(url)
    },
  )

  it.each(['file:///etc/passwd', 'javascript:alert(1)', 'about:blank', 'smb://host/share', 'vscode://x', 'nonsense'])(
    'opens %s nowhere',
    (url) => {
      expect(openWindow(url)).toEqual({ action: 'deny' })
      expect(shell.openExternal).not.toHaveBeenCalled()
    },
  )

  it.each(['will-navigate', 'will-redirect'])('keeps the main window on the dev server (%s)', (event) => {
    expect(navigates(shell, 'http://localhost:5173/workspace?p=1', event)).toBe(true)
    expect(navigates(shell, 'http://localhost:5174/', event)).toBe(true)
    expect(navigates(shell, 'https://evil.example.com/', event)).toBe(false)
    expect(navigates(shell, 'http://localhost:5173.evil.example.com/', event)).toBe(false)
    expect(navigates(shell, 'http://localhost:8000/', event)).toBe(false)
    expect(navigates(shell, 'file:///etc/passwd', event)).toBe(false)
  })

  it('keeps the packaged app on its own index.html', async () => {
    const packaged = await startShell({ isPackaged: true })
    const [appFile] = packaged.win.loadFile.mock.calls[0]

    expect(navigates(packaged, `file://${appFile}?p=1#request`)).toBe(true)
    // Chromium may encode a character of the install path that Node doesn't, or the reverse.
    expect(navigates(packaged, `file://${appFile.replace('frontend', '%66rontend')}`)).toBe(true)
    expect(navigates(packaged, `file://${appFile}%`)).toBe(false)
    expect(navigates(packaged, 'file:///etc/passwd')).toBe(false)
    expect(navigates(packaged, `file://attacker.test${appFile}`)).toBe(false)
    expect(navigates(packaged, 'http://localhost:5173/')).toBe(false)
    expect(navigates(packaged, 'https://evil.example.com/')).toBe(false)
  })
})

describe('desktop shell — permissions', () => {
  it('grants the main window clipboard writes and local addresses, and nothing else', async () => {
    const { win, defaultSession } = await startShell()
    const check = handlerOf(defaultSession.setPermissionCheckHandler)
    const request = (webContents: unknown, permission: string) => {
      const answer = vi.fn()
      handlerOf(defaultSession.setPermissionRequestHandler)(webContents, permission, answer)
      return answer.mock.calls[0][0]
    }

    for (const permission of ['clipboard-sanitized-write', 'local-network', 'local-network-access', 'loopback-network']) {
      expect(check(win.webContents, permission)).toBe(true)
      expect(request(win.webContents, permission)).toBe(true)
      expect(check({ id: 99 }, permission)).toBe(false)
      expect(request({ id: 99 }, permission)).toBe(false)
      expect(check(null, permission)).toBe(false)
    }
    for (const permission of ['clipboard-read', 'media', 'geolocation', 'notifications', 'openExternal', 'fileSystem']) {
      expect(check(win.webContents, permission)).toBe(false)
      expect(request(win.webContents, permission)).toBe(false)
    }
  })
})

describe('desktop shell — CORS passthrough', () => {
  const responseHeaders = { 'Content-Type': ['text/plain'] }

  const topFrame = { parent: null }

  function respond(shell: Shell, webContentsId: number | undefined, frame: unknown = topFrame) {
    const { onBeforeSendHeaders, onHeadersReceived } = shell.defaultSession.webRequest
    const requestHeaders = { 'Access-Control-Request-Headers': 'x-custom', 'Access-Control-Request-Method': 'PURGE' }
    handlerOf(onBeforeSendHeaders)({ id: 1, webContentsId, frame, requestHeaders }, vi.fn())
    const callback = vi.fn()
    handlerOf(onHeadersReceived)({ id: 1, webContentsId, frame, responseHeaders }, callback)
    return callback.mock.calls[0][0]
  }

  it('lets the main window read any response, with the headers and method it asked for', async () => {
    const shell = await startShell()

    expect(respond(shell, shell.win.webContents.id).responseHeaders).toMatchObject({
      ...responseHeaders,
      'access-control-allow-origin': ['*'],
      'access-control-allow-headers': ['x-custom'],
      'access-control-allow-methods': ['PURGE'],
    })
  })

  it.each([99, undefined])('leaves the responses of any other page (id %s) unchanged', async (id) => {
    expect(respond(await startShell(), id)).toEqual({})
  })

  it('leaves the responses of a frame embedded in the main window unchanged', async () => {
    const shell = await startShell()

    expect(respond(shell, shell.win.webContents.id, { parent: topFrame })).toEqual({})
    expect(respond(shell, shell.win.webContents.id, null)).toEqual({})
  })

  it('follows the main window when macOS opens a new one', async () => {
    const shell = await startShell()
    const first = shell.windows.shift()
    first.events.closed()
    expect(respond(shell, first.webContents.id)).toEqual({})

    shell.appEvents.activate()
    const second = shell.windows[0]
    expect(second.webContents.id).not.toBe(first.webContents.id)
    expect(respond(shell, second.webContents.id).responseHeaders).toHaveProperty('access-control-allow-origin')
  })
})

describe('desktop shell — untrusted certificates', () => {
  const certificate = { fingerprint: 'sha256/abc', issuerName: 'Dev CA' }
  const connect = (shell: Shell) =>
    new Promise((resolve) =>
      shell.appEvents['certificate-error']({ preventDefault: vi.fn() }, {}, 'https://erp.test/', 'ERR', certificate, resolve),
    )

  it('trusts one only after the user accepts the prompt, and asks once', async () => {
    const shell = await startShell()

    shell.showMessageBox.mockResolvedValueOnce({ response: 1 })
    expect(await connect(shell)).toBe(false)
    shell.showMessageBox.mockResolvedValueOnce({ response: 0 })
    expect(await connect(shell)).toBe(true)
    expect(await connect(shell)).toBe(true)
    expect(shell.showMessageBox).toHaveBeenCalledTimes(2)
  })

  it('gives the page no way to accept one', async () => {
    const { ipcChannels } = await startShell()
    const exposeInMainWorld = vi.fn()
    runWithElectron(PRELOAD, { contextBridge: { exposeInMainWorld }, ipcRenderer: {} })

    expect(ipcChannels.sort()).toEqual(['http:abort', 'http:get-with-body', 'oauth2:authorize'])
    expect(Object.keys(exposeInMainWorld.mock.calls[0][1]).sort()).toEqual([
      'abortGetWithBody',
      'isDesktop',
      'oauth2Authorize',
      'sendGetWithBody',
      'versions',
    ])
  })
})
