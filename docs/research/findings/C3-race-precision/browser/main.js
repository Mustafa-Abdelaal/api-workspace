// Electron 45 (Chromium 156) renderer as the browser: runs page.html's senders and reads when each
// request started executing in PHP. usage: xvfb-run -a npx electron --no-sandbox main.js
const { app, BrowserWindow } = require('electron'); const fs = require('fs')
app.commandLine.appendSwitch('ignore-certificate-errors')   // lab's self-signed certificate
const K = +(process.env.K || 15), W = +(process.env.W || 100)
const q = a => { const s = a.slice().sort((x, y) => x - y); return p => s[Math.min(s.length - 1, Math.floor(p * s.length))] }
app.on('window-all-closed', () => {})   // windows are made and destroyed per run
process.on('unhandledRejection', e => { console.log('ERR', e && e.stack || e); app.quit() })
app.whenReady().then(async () => {
  const origins = process.env.VIA === 'relay' ? [['https://10.77.0.2', 'h2relay']] : process.env.VIA === 'jitter' ? [['https://10.77.0.2:9443', 'h2'], ['https://10.77.0.2:9444', 'h1.1']] : [['https://10.77.0.2', 'h2'], ['https://10.77.0.2:8443', 'h1.1']]
  for (const [origin, label] of origins) {
    const kinds = process.env.KINDS ? process.env.KINDS.split(',') : ['burst', 'streamGate']
    for (const kind of kinds) {
      for (const n of [20, 50]) {
        const spreads = [], wins = [], rel = []; let early = 0, errors = [], protos
        for (let k = 0; k < K; k++) {
          const win = new BrowserWindow({ show: false }); await win.loadURL(origin + '/page.html')   // fresh window: cold-ish start each run
          const run = `br${kind}${label.replace('.', '')}${n}x${k}x${Date.now()}`
          const r = await win.webContents.executeJavaScript(`${kind}(${n}, '${run}', ${W})`)
          protos = await win.webContents.executeJavaScript('protocols()'); win.destroy()
          if (r.errors?.length) { errors = r.errors; break }
          await new Promise(res => setTimeout(res, 50))
          const starts = fs.readFileSync(`/tmp/c3/arrivals-${run}.log`, 'utf8').trim().split('\n').map(l => Number(l.split(' ')[1]) / 1e6)
          spreads.push(Math.max(...starts) - Math.min(...starts)); wins.push(r.statuses.filter(s => s === 200).length); rel.push(r.releaseSpanMs); early += r.early || 0
        }
        const s = spreads.length ? q(spreads) : null
        console.log(JSON.stringify({ via: 'electron-renderer ' + (process.env.VIA || 'direct'), protocol: label, nextHopProtocols: protos, sender: kind, n, runs: spreads.length,
          spreadMsP50: s && +s(0.5).toFixed(3), spreadMsMin: s && +s(0).toFixed(3), spreadMsMax: s && +s(1).toFixed(3),
          winsP50: wins.length ? q(wins)(0.5) : null, runsWithRaceFound: wins.filter(x => x > 1).length,
          clientReleaseSpanMsP50: rel.length ? +q(rel)(0.5).toFixed(3) : null, repliesBeforeRelease: early, errors }))
      }
    }
  }
  app.quit()
})
