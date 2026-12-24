// Drives the c1-probe page (node ../c1-probe.mjs must be running) in a real Chromium and prints one JSON line per case.
//   node drive.mjs '[{"label":"h2 n100","origin":"https://localhost:8443","n":100,"ms":1000}]' [extra Chromium flags...]
// Case fields: origin, n, ms, pri (auto|high|low), worker (bool), cred (bool: alternate credentials), hosts (array).
// INSECURE=0 requires a trusted certificate (needed to see HTTP/2 connection coalescing).
import { launch } from './launch.mjs';
const cases = JSON.parse(process.argv[2]);
const extra = process.argv.slice(3);
const browser = await launch(extra, { insecure: process.env.INSECURE !== '0' });
const version = await browser.version();
for (const c of cases) {
  const page = await browser.newPage();
  await page.goto(c.origin + '/', { waitUntil: 'load' });
  await page.evaluate((c) => {
    document.getElementById('n').value = c.n; document.getElementById('ms').value = c.ms;
    document.getElementById('pri').value = c.pri ?? 'auto';
    document.getElementById('worker').checked = !!c.worker; document.getElementById('cred').checked = !!c.cred;
    document.getElementById('hosts').value = (c.hosts ?? []).join('\n');
  }, c);
  await page.click('#go');
  await page.waitForFunction(() => !['Running...', 'Not run yet.'].includes(document.getElementById('out').textContent), { timeout: 600000 });
  const out = await page.$eval('#out', (e) => e.textContent);
  const m = out.match(/max open at once (\d+), TCP connections (\d+), arrival spread ([\d.]+) ms, server saw (\S+)/);
  const t = out.match(/finished in (\d+) ms/);
  console.log(JSON.stringify({ label: c.label, browser: version, flags: extra, n: c.n, holdMs: c.ms,
    peakInFlight: +m[1], tcpConnections: +m[2], arrivalSpreadMs: +m[3], serverProtocol: m[4], wallMs: +t[1] }));
  await page.close();
}
await browser.close();
