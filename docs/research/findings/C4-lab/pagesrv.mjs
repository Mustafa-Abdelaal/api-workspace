// HTTPS page server standing in for Postboy's public web origin (https://192.0.2.2:8443). Lab only.
import https from 'node:https'; import fs from 'node:fs'
const out = process.argv[2] || 'results-browsers.jsonl'
https.createServer({ key: fs.readFileSync('key.pem'), cert: fs.readFileSync('cert.pem') }, (req, res) => {
  const pathname = req.url.split('?')[0]
  if (pathname === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(fs.readFileSync('page.html'))
  if (req.url === '/code') return res.end(fs.existsSync(process.env.PB_CODE_FILE) ? fs.readFileSync(process.env.PB_CODE_FILE) : '')
  if (req.url === '/result' && req.method === 'POST') { let b = ''; req.on('data', c => b += c); req.on('end', () => { fs.appendFileSync(out, b + '\n'); console.log(b); res.end('ok') }); return }
  res.writeHead(404).end()
}).listen(8443, '0.0.0.0')
