// Loopback-only servers for the S3 Electron lab. Nothing leaves 127.0.0.1.
//  :5173  stands in for the Vite dev server, so the unmodified Postboy main.js loads it
//  :18100 an "outside" web page a link in a synced OpenAPI description could point to
//  :18200 an "intranet" service that sends no CORS headers
//  :18300 a fake IAM authorize endpoint that approves at once (as an IdP with a live SSO cookie may)
//  :18443 a TLS server with a self-signed certificate
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path')
const results = []
const out = process.env.OUT || 'results.jsonl'
function send(res, code, type, body, extra = {}) { res.writeHead(code, { 'content-type': type, ...extra }); res.end(body) }
http.createServer((req, res) => send(res, 200, 'text/html', fs.readFileSync(path.join(__dirname, 'pages/app.html')))).listen(5173, '127.0.0.1')
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  if (u.pathname === '/report') {
    let b = ''; req.on('data', d => b += d); req.on('end', () => { fs.appendFileSync(out, b + '\n'); send(res, 204, 'text/plain', '', { 'access-control-allow-origin': '*' }) })
    return
  }
  send(res, 200, 'text/html', fs.readFileSync(path.join(__dirname, 'pages/evil.html')))
}).listen(18100, '127.0.0.1')
http.createServer((req, res) => send(res, 200, 'text/plain', 'INTRANET-SECRET-42')).listen(18200, '127.0.0.1')
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x')
  fs.appendFileSync(out, JSON.stringify({ src: 'fake-iam', path: u.pathname, query: Object.fromEntries(u.searchParams) }) + '\n')
  res.writeHead(302, { location: `http://127.0.0.1/oauth2/callback?code=FAKE-CODE-123&state=${u.searchParams.get('state')}` }); res.end()
}).listen(18300, '127.0.0.1')
https.createServer({ key: fs.readFileSync('key.pem'), cert: fs.readFileSync('cert.pem') }, (req, res) => send(res, 200, 'text/plain', 'TLS-SELF-SIGNED-OK')).listen(18443, '127.0.0.1')
console.log('servers up')
