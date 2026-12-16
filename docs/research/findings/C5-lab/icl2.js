const { app, session, BrowserWindow } = require('electron'); const path = require('path')
const { fetchBurst } = require('./sender')
const peak = async () => JSON.parse(await (await fetch('http://127.0.0.1:18080/stats')).text()).peak
const reset = () => fetch('http://127.0.0.1:18080/reset')
app.whenReady().then(async () => {
  const out = {}
  await reset(); await fetchBurst(session.defaultSession.fetch.bind(session.defaultSession), 'http://localhost:18080/d?ms=300', 50); out.defaultSessionBefore = await peak()
  // Change the switch after start, then make a NEW session: does it pick the new list up?
  app.commandLine.appendSwitch('ignore-connections-limit', 'localhost')
  const s1 = session.fromPartition('sender-1')
  await reset(); await fetchBurst(s1.fetch.bind(s1), 'http://localhost:18080/d?ms=300', 50); out.newSessionAfterSwitch = await peak()
  await reset(); await fetchBurst(session.defaultSession.fetch.bind(session.defaultSession), 'http://localhost:18080/d?ms=300', 50); out.defaultSessionAfterSwitch = await peak()
  // a window on the new session
  const w = new BrowserWindow({ show: false, webPreferences: { session: s1, sandbox: true, contextIsolation: true } }); await w.loadFile(path.join(__dirname, 'page.html'))
  await reset(); await w.webContents.executeJavaScript(`burst('http://localhost:18080/d?ms=300',50)`); out.rendererOnNewSession = await peak()
  // replace list: second appendSwitch with another host
  app.commandLine.appendSwitch('ignore-connections-limit', '127.0.0.1')
  const s2 = session.fromPartition('sender-2')
  await reset(); await fetchBurst(s2.fetch.bind(s2), 'http://127.0.0.1:18080/d?ms=300', 50); out.session2_127 = await peak()
  await reset(); await fetchBurst(s2.fetch.bind(s2), 'http://localhost:18080/d?ms=300', 50); out.session2_localhost = await peak()
  out.switchValue = app.commandLine.getSwitchValue('ignore-connections-limit')
  console.log(JSON.stringify(out)); app.quit()
})
