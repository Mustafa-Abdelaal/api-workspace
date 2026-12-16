// Harness: does splitting a burst across iframes give more than 6 sockets to one HTTP/1.1 host?
// Parent at http://localhost:9090/?k=K&n=N&ms=MS&mode=same|cross|credentialless|sandbox
// Each iframe fetches n/k requests to http://localhost:8080/slow (the c1-probe), then posts back.
import http from 'node:http';
const child = `<!doctype html><script>
onmessage = async (e) => { const {n, ms, base} = e.data;
  const r = await Promise.all(Array.from({length:n}, (_, i) => fetch(base + '/slow?ms=' + ms + '&r=' + Math.random(), {cache:'no-store'}).then(x => x.status).catch(err => String(err))));
  parent.postMessage(r, '*'); };
parent.postMessage('ready', '*');
</script>`;
const parentPage = `<!doctype html><pre id=out></pre><script>
const q = new URLSearchParams(location.search); const k = +q.get('k'), n = +q.get('n'), ms = +q.get('ms'), mode = q.get('mode');
const base = 'http://localhost:8080';
(async () => {
  await fetch(base + '/reset');
  const frames = [];
  for (let i = 0; i < k; i++) {
    const f = document.createElement('iframe');
    if (mode === 'credentialless') f.credentialless = true;
    if (mode === 'sandbox') f.sandbox = 'allow-scripts';
    const host = mode === 'cross' ? '127.0.0.1' : 'localhost';
    f.src = 'http://' + host + ':9090/child?i=' + i;
    frames.push(f);
  }
  let ready = 0; const results = [];
  await new Promise(res => { onmessage = (e) => { if (e.data === 'ready') { if (++ready === k) res(); } }; frames.forEach(f => document.body.appendChild(f)); });
  const t = performance.now();
  await new Promise(res => { let done = 0; onmessage = (e) => { if (Array.isArray(e.data)) { results.push(...e.data); if (++done === k) res(); } };
    frames.forEach(f => f.contentWindow.postMessage({ n: n / k, ms, base }, '*')); });
  const total = performance.now() - t;
  const s = await (await fetch(base + '/stats')).json();
  document.getElementById('out').textContent = JSON.stringify({ mode, k, n, ms, credentiallessSupported: 'credentialless' in HTMLIFrameElement.prototype, okCount: results.filter(x => x === 200).length, sample: results.find(x => x !== 200) ?? null, totalMs: Math.round(total), peak: s.maxOpenAtOnce, conns: s.tcpConnections });
})();
</script>`;
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(u.pathname === '/child' ? child : parentPage);
}).listen(9090, () => console.log('harness on 9090'));
