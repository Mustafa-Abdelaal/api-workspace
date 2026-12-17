// Renders render.html for chosen lab runs and saves one PNG per run (Electron capturePage).
// usage: xvfb-run -a electron --no-sandbox figures.cjs results.jsonl
const { app, BrowserWindow } = require('electron'); const fs = require('fs'); const path = require('path')
const runs = fs.readFileSync(process.argv[process.argv.length - 1], 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l))
const pick = (c, m, n) => runs.find((r) => r.case.startsWith(c) && r.mode === m && r.n === n && r.k === 0)
const figs = [
  ['fig-1-get-same-url-serialized', 'GET to one URL, Electron 45 direct send (the HTTP cache lets one through at a time)', pick('cross-origin h1.1, TAO injected', 'get', 50), false],
  ['fig-2-http11-six-at-once', 'HTTP/1.1, cache bypassed: six at a time (relay call in the web build today)', pick('same-origin h1.1', 'no-store', 50), true],
  ['fig-3-http2-all-at-once', 'HTTP/2, cache bypassed: all 50 at once', pick('same-origin h2', 'no-store', 50), false],
]
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 800, height: 1400, webPreferences: { offscreen: true } })
  for (const [file, title, run, relay] of figs) {
    if (!run) { console.error('missing run for', file); continue }
    await win.loadFile(path.join(__dirname, 'render.html')).catch(() => win.loadFile(path.join(__dirname, 'render.html')))
    await win.webContents.executeJavaScript(`window.RUNS = ${JSON.stringify([{ title, run, relay }])}; draw()`)
    const h = await win.webContents.executeJavaScript('document.body.scrollHeight + 24')
    win.setContentSize(800, h); await new Promise((r) => setTimeout(r, 300))
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: 800, height: h })
    fs.writeFileSync(path.join(__dirname, 'figures', file + '.png'), img.toPNG()); console.log('wrote', file)
  }
  app.quit()
})
