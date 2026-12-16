// Prints the client's TCP packets during an h2 single-packet release (run under tcpdump).
import { h2SinglePacket, h1LastByte } from './senders.mjs'
const [n = 50, nagle = '1', kind = 'h2'] = process.argv.slice(2)
const t = { host: '10.77.0.2', h1port: 8443, h2port: 443, sni: 'race.test', path: i => `/race.php?run=pk${Date.now()}&id=${i}&w=0` }
const r = kind === 'h2' ? await h2SinglePacket(t, +n, { nagle: nagle === '1' }) : await h1LastByte(t, +n)
console.error('release span us', r.releaseSpanUs.toFixed(1)); process.exit(0)
