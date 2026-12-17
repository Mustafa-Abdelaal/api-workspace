// Serves dist/ on http://127.0.0.1:PORT (default 4317) for Lighthouse and Pa11y.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url).pathname;
export function serve(port = 4317) {
  return new Promise((ok) => { const s = createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end(readFileSync(here + 'dist/index.html')); }).listen(port, '127.0.0.1', () => ok(s)); });
}
