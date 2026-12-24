const { app, BrowserWindow, ipcMain, MessageChannelMain, utilityProcess } = require('electron')
const { performance } = require('perf_hooks'); const path = require('path')
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 400, height: 200, webPreferences: { preload: path.join(__dirname, 'preload2.js'), contextIsolation: true, sandbox: true } })
  await win.loadFile(path.join(__dirname, 'page2.html'))
  const util = utilityProcess.fork(path.join(__dirname, 'child2.js'))
  const { port1, port2 } = new MessageChannelMain()
  util.postMessage(null, [port1]); win.webContents.postMessage('port', null, [port2])
  await new Promise(r => setTimeout(r, 800))
  const viaMain = (payload) => new Promise(ok => { const t0 = performance.now(); ipcMain.once('ack', () => ok(performance.now() - t0)); win.webContents.send('blob', payload) })
  const viaPort = (bytes) => new Promise(ok => { util.once('message', (m) => ok(m.ms)); util.postMessage({ bytes }) })
  for (const mb of [1, 10, 50]) {
    const bytes = mb * 1024 * 1024
    const buf = Buffer.alloc(bytes, 97)
    const variants = {
      'Uint8Array via webContents.send (main→renderer)': () => viaMain(new Uint8Array(buf.buffer, buf.byteOffset, buf.length)),
      'base64 string via webContents.send': () => viaMain('B64' + buf.toString('base64')),
      'Uint8Array via MessagePort (utilityProcess→renderer, main not involved)': () => viaPort(bytes),
    }
    for (const [name, fn] of Object.entries(variants)) {
      await fn() // warm
      await win.webContents.executeJavaScript('resetGaps()')
      const times = []; for (let i = 0; i < 3; i++) times.push(await fn())
      const g = await win.webContents.executeJavaScript('gapStats()')
      times.sort((a, b) => a - b)
      console.log(JSON.stringify({ sizeMB: mb, path: name, medianRoundTripMs: +times[1].toFixed(1), frameGapMaxMs: g && g.max }))
    }
  }
  util.kill(); app.quit()
})
