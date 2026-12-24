// Runs Lighthouse 13 (accessibility category only) and maps failing audit nodes to planted cases.
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';
import fs from 'node:fs';
import { serve } from './serve.mjs';
const s = await serve();
const chrome = await chromeLauncher.launch({ chromePath: process.env.CHROME_PATH ?? '/tmp/chromium', chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] });
const r = await lighthouse('http://127.0.0.1:4317/', { port: chrome.port, onlyCategories: ['accessibility'], output: 'json', logLevel: 'error' });
const lhr = r.lhr; const byCase = {}; const audits = [];
for (const a of Object.values(lhr.audits)) {
  if (a.score !== 0 || !a.details?.items) continue;
  audits.push(a.id);
  for (const it of a.details.items) {
    const n = it.node ?? {}; const snip = n.snippet ?? ''; const path = n.path ?? '';
    const m = (n.selector ?? '').match(/data-case="([^"]+)"/) || snip.match(/data-case="([^"]+)"/);
    const c = m?.[1] ?? (snip.startsWith('<html') ? 'D31' : (n.selector || snip).slice(0, 50));
    (byCase[c] ??= new Set()).add(a.id);
  }
}
console.log(`Lighthouse ${lhr.lighthouseVersion} accessibility score ${Math.round(lhr.categories.accessibility.score * 100)}; failing audits: ${audits.join(', ')}`);
for (const [k, v] of Object.entries(byCase)) console.log('  ', k, [...v].join(', '));
fs.writeFileSync(new URL('./results-lighthouse.json', import.meta.url), JSON.stringify({ version: lhr.lighthouseVersion, score: lhr.categories.accessibility.score, failing: audits, byNode: Object.fromEntries(Object.entries(byCase).map(([k, v]) => [k, [...v]])) }, null, 2));
await chrome.kill(); s.close();
