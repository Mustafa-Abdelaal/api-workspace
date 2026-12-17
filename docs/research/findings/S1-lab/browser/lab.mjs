// Runs the worker and content-visibility tests in headless Chromium 158 (@sparticuz/chromium).
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from 'puppeteer-core'; import chromium from '@sparticuz/chromium';
const root = path.resolve(process.argv[2] || 'site');
const srv = http.createServer((q, s) => { const f = path.join(root, q.url.split('?')[0]); if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); s.end(fs.readFileSync(f)); }).listen(0);
const base = `http://127.0.0.1:${srv.address().port}`;
const args = chromium.args.filter((a) => !a.startsWith('--enable-features') && !a.startsWith('--disable-features') && a !== '--single-process');
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args, headless: true });
console.log(JSON.stringify({ browser: await browser.version(), cpus: (await import('node:os')).cpus().length, date: new Date().toISOString() }));
const p = await browser.newPage(); await p.setViewport({ width: 1280, height: 800 });
if (process.argv.includes('--worker')) { await p.goto(base + '/worker.html'); for (const r of await p.evaluate(() => window.run())) console.log(JSON.stringify({ test: 'worker', ...r })); }
if (process.argv.includes('--cv')) {
  await p.goto(base + '/cv.html');
  for (const n of [1000, 5000, 20000, 50000]) for (const cv of ['none', 'block', 'row']) {
    if (cv === 'row' && n > 20000) continue;
    const reps = cv === 'row' && n >= 20000 ? 1 : 5;
    const runs = []; for (let i = 0; i < reps; i++) runs.push(await p.evaluate((n, cv) => window.render(n, cv), n, cv));
    const med = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(runs.length / 2)];
    const ax = await p.accessibility.snapshot({ interestingOnly: true });
    let items = 0, lastSeen = false; (function walk(x) { if (!x) return; if (x.role === 'treeitem') { items++; if ((x.name || '').includes(`field_${n - 1}`)) lastSeen = true; } (x.children || []).forEach(walk); })(ax);
    // Full a11y tree via CDP, which includes nodes Puppeteer's snapshot may prune.
    const cdp = await p.createCDPSession(); const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    const axItems = nodes.filter((x) => x.role?.value === 'treeitem' && !x.ignored).length;
    const lastText = nodes.some((x) => !x.ignored && String(x.name?.value || '').includes(`field_${n - 1}`) );
    await p.evaluate((n, cv) => window.render(n, cv), n, cv);
    const found = await p.evaluate((n) => window.findText(`field_${n - 1}`), n);
    console.log(JSON.stringify({ test: 'cv', n, cv, insertAndLayoutMs: med('insertAndLayoutMs'), toSecondFrameMs: med('toSecondFrameMs'), scrollToEndMs: med('scrollToEndMs'), axTreeitemsPuppeteer: items, axTreeitemsCdp: axItems, lastRowInAxTree: lastText || lastSeen, windowFindLastRow: found }));
  }
}
await browser.close(); srv.close();
