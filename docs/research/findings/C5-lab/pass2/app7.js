// E7: file-descriptor limits. Start Electron under a low soft limit and see what main and a utility
// process end up with, and whether 500 sockets open.
'use strict'
const { app, utilityProcess } = require('electron'); const fs = require('fs'); const path = require('path')
const lim = () => fs.readFileSync('/proc/self/limits', 'utf8').split('\n').find(l => l.startsWith('Max open files')).trim().split(/\s+/).slice(3, 5)
app.whenReady().then(async () => {
  const child = utilityProcess.fork(path.join(__dirname, 'child4.js'), [], { stdio: 'ignore' })
  await new Promise(r => child.once('spawn', r))
  const r = await new Promise(ok => { child.once('message', ok); child.postMessage({ url: 'http://127.0.0.1:18090/d?ms=300', n: 500 }) })
  console.log(JSON.stringify({ test: 'fd-limit', launchedWith: process.env.LAUNCH, mainSoft: lim()[0], mainHard: lim()[1], utilitySoft: r.soft, utilityHard: r.hard, socketsOk: r.ok, of: 500, firstError: r.err }))
  child.kill(); app.quit()
})
