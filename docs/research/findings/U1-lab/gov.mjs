// Does the governor step down when it should, and stay put when it should not?
import { launch } from './lib/measure.mjs'
const b = await launch()
for (const [name, cpu, url] of [
  ['fail anime, 10x', 10, 'pattern=fail&dark=1&level=anime&governor=1'], ['fail anime, 20x', 20, 'pattern=fail&dark=1&level=anime&governor=1'],
]) {
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900 })
  const cdp = await p.createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  await p.goto('http://127.0.0.1:8090/sakuga.html?' + url)
  await new Promise((r) => setTimeout(r, 12000))
  console.log(name.padEnd(16), JSON.stringify(await p.evaluate(() => ({ level: window.__gov.level(), log: window.__gov.log }))))
  await p.close()
}
await b.close()
