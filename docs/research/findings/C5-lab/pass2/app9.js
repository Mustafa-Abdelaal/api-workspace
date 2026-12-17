// E9: hosts added at run time. Start with no switch, append it after ready, then fork a utility
// process on a NEW partition: does that run get the new host list without a restart?
'use strict'
const { app, utilityProcess } = require('electron'); const path = require('path')
const get = async (p) => (await fetch('http://127.0.0.1:18090' + p)).text()
async function run(partition) {
  const c = utilityProcess.fork(path.join(__dirname, 'child3.js'), [], { partition, stdio: 'ignore' })
  await new Promise(r => c.once('spawn', r)); await get('/reset')
  const r = await new Promise(ok => { c.once('message', ok); c.postMessage({ url: 'http://127.0.0.1:18090/d?ms=300', n: 50, mode: 'net' }) })
  c.kill(); return { wallMs: Math.round(r.wall), serverPeakInflight: JSON.parse(await get('/stats')).peak }
}
app.whenReady().then(async () => {
  console.log(JSON.stringify({ test: 'runtime-hosts', step: 'partition run-a, no switch yet', ...(await run('run-a')) }))
  app.commandLine.appendSwitch('ignore-connections-limit', '127.0.0.1')
  console.log(JSON.stringify({ test: 'runtime-hosts', step: 'same partition run-a after appendSwitch', ...(await run('run-a')) }))
  console.log(JSON.stringify({ test: 'runtime-hosts', step: 'new partition run-b after appendSwitch', ...(await run('run-b')) }))
  app.quit()
})
