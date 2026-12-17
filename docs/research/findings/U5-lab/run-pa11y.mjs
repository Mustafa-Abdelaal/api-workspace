// Runs Pa11y 10 with its default HTML_CodeSniffer runner and with the axe runner; maps issues to planted cases.
import pa11y from 'pa11y';
import puppeteer from 'puppeteer-core';
import sparticuz from '@sparticuz/chromium';
import fs from 'node:fs';
import { serve } from './serve.mjs';
const s = await serve();
const executablePath = process.env.CHROME_PATH ?? await sparticuz.executablePath();
const browser = await puppeteer.launch({ executablePath, args: sparticuz.args.filter((a) => !a.startsWith('--single-process')), headless: true });
const out = {};
for (const runner of ['htmlcs', 'axe']) {
  const page = await browser.newPage();
  const res = await pa11y('http://127.0.0.1:4317/', { browser, page, runners: [runner], standard: 'WCAG2AA', includeWarnings: false, timeout: 60000 });
  const byCase = {};
  for (const i of res.issues) {
    const sel = i.selector || '';
    const m = sel.match(/data-case="([^"]+)"/) || (i.context || '').match(/data-case="([^"]+)"/);
    let c = m?.[1];
    if (!c) c = await page.evaluate((q) => { try { const el = document.querySelector(q); return el?.closest('[data-case]')?.getAttribute('data-case') || (el === document.documentElement ? 'D31' : 'PAGE'); } catch { return '?'; } }, sel);
    (byCase[c] ??= new Set()).add(i.code.replace(/^WCAG2AA\.Principle\d\.Guideline[\d_]+\./, ''));
  }
  out[runner] = Object.fromEntries(Object.entries(byCase).map(([k, v]) => [k, [...v]]));
  console.log(`pa11y ${runner}: ${res.issues.length} issues; cases:`, Object.keys(out[runner]).sort().join(' '));
  for (const [k, v] of Object.entries(out[runner])) console.log('  ', k, v.join(', '));
  await page.close();
}
fs.writeFileSync(new URL('./results-pa11y.json', import.meta.url), JSON.stringify(out, null, 2));
await browser.close(); s.close();
