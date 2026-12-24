// Runs each sender K times at N requests and reads when each request STARTED EXECUTING in PHP.
// usage: node bench.mjs N K W_US [via=direct|jitter] [only=regex]
import fs from 'node:fs'; import { senders } from './senders.mjs'
const [N = 50, K = 15, W = 1000, via = 'direct', only = '.'] = process.argv.slice(2)
const t = via === 'jitter'
  ? { host: '10.77.0.2', h1port: 9444, h2port: 9443, sni: 'race.test' }
  : { host: '10.77.0.2', h1port: 8443, h2port: 443, sni: 'race.test' }
const q = a => { const s = a.slice().sort((x, y) => x - y); return p => s[Math.min(s.length - 1, Math.floor(p * s.length))] }
for (const [name, fn] of Object.entries(senders)) {
  if (!new RegExp(only).test(name)) continue
  const spreads = [], wins = [], rel = [], early = []
  for (let k = 0; k < +K; k++) {
    const run = `${name}${k}${Date.now()}`
    t.path = i => `/race.php?run=${run}&id=${i}&w=${W}`
    const out = await Promise.race([fn(t, +N), new Promise(r => setTimeout(() => r(null), 20000))])
    if (!out) { console.error('run timed out, skipped', name, k); continue }
    const { releaseSpanUs, res } = out
    await new Promise(r => setTimeout(r, 50))
    const lines = fs.readFileSync(`/tmp/c3/arrivals-${run}.log`, 'utf8').trim().split('\n').map(l => l.split(' '))
    const starts = lines.map(l => Number(l[1]) / 1e3)  // us
    spreads.push((Math.max(...starts) - Math.min(...starts)) / 1e3)
    wins.push(res.filter(r => r.status === 200).length)
    early.push(res.filter(r => r.before).length)
    if (!isNaN(releaseSpanUs)) rel.push(releaseSpanUs)
    if (lines.length !== +N) console.error('missing arrivals', name, lines.length)
  }
  const s = q(spreads), w = q(wins)
  console.log(JSON.stringify({ via, n: +N, windowUs: +W, sender: name, runs: +K,
    spreadMsP50: +s(0.5).toFixed(3), spreadMsMin: +s(0).toFixed(3), spreadMsMax: +s(1).toFixed(3),
    winsP50: w(0.5), winsMin: w(0), winsMax: w(1), runsWithRaceFound: wins.filter(x => x > 1).length,
    clientReleaseSpanUsP50: rel.length ? +q(rel)(0.5).toFixed(1) : null, repliesBeforeRelease: early.reduce((a, b) => a + b, 0) }))
}
process.exit(0)
