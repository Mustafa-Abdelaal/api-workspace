// C1 in-flight probe: one file, Node 20+, no packages.
// Serves the same test page and a slow endpoint on three listeners:
//   http://localhost:8080   HTTP/1.1, no TLS
//   https://localhost:8443  TLS with ALPN h2 + http/1.1 (browsers pick HTTP/2)
//   https://localhost:8444  TLS with ALPN http/1.1 only
// The server counts how many /slow requests are open at once and logs when each arrived.
// Certificate: put cert.pem/key.pem next to this file (mkcert localhost 127.0.0.1 ::1 is
// easiest); otherwise it runs `openssl` once to make a self-signed one.
import http from 'node:http';
import http2 from 'node:http2';
import https from 'node:https';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const certFile = join(here, 'cert.pem');
const keyFile = join(here, 'key.pem');
if (!existsSync(certFile)) {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,DNS:*.localhost,IP:127.0.0.1,IP:::1',
    '-keyout', keyFile, '-out', certFile], { stdio: 'ignore' });
}
const tls = { cert: readFileSync(certFile), key: readFileSync(keyFile) };
const MAX_STREAMS = Number(process.env.MAX_STREAMS ?? 256); // the server's SETTINGS_MAX_CONCURRENT_STREAMS

const stats = new Map(); // listener -> { open, max, arrivals: [{id, t, open, proto, remotePort}] }
const t0 = process.hrtime.bigint();
const nowMs = () => Number(process.hrtime.bigint() - t0) / 1e6;
const bucket = (name) => stats.get(name) ?? stats.set(name, { open: 0, max: 0, arrivals: [] }).get(name);

function handler(name) {
  return (req, res) => {
    const url = new URL(req.url, 'http://x');
    const cors = { 'access-control-allow-origin': req.headers.origin ?? '*', 'access-control-allow-credentials': 'true',
      vary: 'origin', 'cache-control': 'no-store', 'timing-allow-origin': '*' };
    if (url.pathname === '/') {
      res.writeHead(200, { ...cors, 'content-type': 'text/html; charset=utf-8' });
      return res.end(PAGE);
    }
    if (url.pathname === '/reset') { stats.delete(name); res.writeHead(204, cors); return res.end(); }
    if (url.pathname === '/stats') {
      const b = bucket(name);
      const times = b.arrivals.map((a) => a.t);
      const conns = new Set(b.arrivals.map((a) => a.remotePort)).size;
      res.writeHead(200, { ...cors, 'content-type': 'application/json' });
      return res.end(JSON.stringify({
        listener: name, requests: b.arrivals.length, maxOpenAtOnce: b.max, tcpConnections: conns,
        arrivalSpreadMs: times.length ? +(Math.max(...times) - Math.min(...times)).toFixed(2) : null,
        protocols: [...new Set(b.arrivals.map((a) => a.proto))], arrivals: b.arrivals,
      }));
    }
    if (url.pathname === '/slow') {
      const b = bucket(name);
      b.open += 1; b.max = Math.max(b.max, b.open);
      b.arrivals.push({ id: url.searchParams.get('id'), t: +nowMs().toFixed(2), open: b.open,
        proto: req.httpVersion === '2.0' ? 'h2' : 'http/1.1', remotePort: req.socket.remotePort });
      let done = false;
      const finish = () => { if (!done) { done = true; b.open -= 1; } };
      req.on('close', finish);
      return setTimeout(() => {
        res.writeHead(200, { ...cors, 'content-type': 'application/json' });
        res.end(JSON.stringify({ openWhenArrived: b.open })); finish();
      }, Number(url.searchParams.get('ms') ?? 1000));
    }
    res.writeHead(404, cors); res.end();
  };
}

http.createServer(handler('8080 http/1.1')).listen(8080);
http2.createSecureServer({ ...tls, allowHTTP1: true, settings: { maxConcurrentStreams: MAX_STREAMS } },
  handler('8443 h2')).listen(8443);
// node:https, not http2 with ALPNProtocols: Node's HTTP/2 server still offers h2 when ALPNProtocols is set.
https.createServer({ ...tls, ALPNProtocols: ['http/1.1'] }, handler('8444 tls http/1.1')).listen(8444);
console.log('Open http://localhost:8080/, https://localhost:8443/ and https://localhost:8444/ (accept the certificate).');

const PAGE = `<!doctype html><meta charset=utf-8><title>C1 in-flight probe</title>
<style>body{font:14px system-ui;margin:24px;max-width:900px}input{width:5em}pre{background:#eee;padding:8px;white-space:pre-wrap}</style>
<h1>How many requests are really in flight?</h1>
<p>Fires N <code>fetch()</code> calls at once to <code>/slow</code> (each held by the server for <i>ms</i>), then asks the server
how many were open at the same moment. Hosts: one per line, empty = this origin. Extra hosts must point at this server
(for example <code>127.0.0.1</code>, <code>[::1]</code>, <code>a.localhost</code>) to test domain sharding.</p>
<label>N <input id=n type=number value=50></label> <label>ms <input id=ms type=number value=2000></label>
<label>priority <select id=pri><option>auto<option>high<option>low</select></label>
<label><input id=worker type=checkbox> from a Worker</label>
<label><input id=cred type=checkbox> alternate credentials omit/include</label>
<br><textarea id=hosts rows=3 cols=40 placeholder="(this origin)"></textarea><br><button id=go>Run</button>
<pre id=out>Not run yet.</pre>
<script>
const out = document.getElementById('out');
const workerSrc = 'onmessage=async e=>{const r=await Promise.all(e.data.map(u=>fetch(u,{cache:"no-store"}).then(x=>x.text())));postMessage(r.length)}';
document.getElementById('go').onclick = async () => {
  const n = +document.getElementById('n').value, ms = +document.getElementById('ms').value;
  const pri = document.getElementById('pri').value, mixCred = document.getElementById('cred').checked;
  const hosts = document.getElementById('hosts').value.split(/\\s+/).filter(Boolean);
  const bases = hosts.length ? hosts.map(h => location.protocol + '//' + h + ':' + location.port) : [location.origin];
  await Promise.all(bases.map(b => fetch(b + '/reset', { cache: 'no-store' })));
  performance.clearResourceTimings();
  const urls = Array.from({ length: n }, (_, i) => bases[i % bases.length] + '/slow?ms=' + ms + '&id=' + i + '&r=' + Math.random());
  out.textContent = 'Running...';
  const start = performance.now();
  if (document.getElementById('worker').checked) {
    const w = new Worker(URL.createObjectURL(new Blob([workerSrc])));
    await new Promise(r => { w.onmessage = r; w.postMessage(urls); });
  } else {
    await Promise.all(urls.map((u, i) => fetch(u, { cache: 'no-store', priority: pri, credentials: mixCred ? (i % 2 ? 'omit' : 'include') : 'same-origin' }).then(r => r.text())));
  }
  const total = performance.now() - start;
  const timing = performance.getEntriesByType('resource').filter(e => e.name.includes('/slow?'));
  const protos = [...new Set(timing.map(e => e.nextHopProtocol))];
  const server = await Promise.all(bases.map(b => fetch(b + '/stats', { cache: 'no-store' }).then(r => r.json())));
  const lines = server.map(s => s.listener + ' via ' + bases[server.indexOf(s)] + ': ' + s.requests + ' requests, max open at once ' + s.maxOpenAtOnce +
    ', TCP connections ' + s.tcpConnections + ', arrival spread ' + s.arrivalSpreadMs + ' ms, server saw ' + s.protocols.join('/'));
  out.textContent = navigator.userAgent + '\\n' + n + ' requests, each held ' + ms + ' ms, finished in ' + total.toFixed(0) +
    ' ms (ideal about ' + ms + ' ms; ' + Math.ceil(n / 6) + ' waves of 6 would take about ' + Math.ceil(n / 6) * ms + ' ms)\\n' +
    'Browser says protocol: ' + (protos.join(', ') || '(not exposed)') + '\\n' + lines.join('\\n');
};
</script>`;
