// Runs axe-core (through @axe-core/playwright) over the fixture in three tag sets, with every Base UI
// widget closed and then with each one open, and maps every flagged node to its planted case.
import { AxeBuilder } from '@axe-core/playwright';
import { writeFileSync } from 'node:fs';
import { launch } from './launch.mjs';
import { serve } from './serve.mjs';
const here = new URL('.', import.meta.url).pathname;
const server = await serve();
const browser = await launch();
const context = await browser.newContext(); const page = await context.newPage();
await page.goto('http://127.0.0.1:4317/');
await page.waitForTimeout(600); // D13's "Saved" appears after 300 ms

const SETS = {
  default: null,
  'wcag2a+aa, 21a+aa, 22aa': ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
  'same + best-practice': ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
};
async function caseOf(target) {
  return page.evaluate((sel) => {
    let el; try { el = document.querySelector(sel); } catch { return '?'; }
    if (!el) return '?';
    if (el === document.documentElement) return 'D31';
    const s = el.closest('[data-case]');
    if (s) return s.getAttribute('data-case');
    // popups render in a portal: attribute them to the widget whose trigger opened them
    return 'PORTAL';
  }, target);
}
async function run(label, tags) {
  const b = new AxeBuilder({ page });
  if (tags) b.withTags(tags);
  const r = await b.analyze();
  const hits = [];
  for (const v of r.violations) for (const n of v.nodes) hits.push({ rule: v.id, impact: v.impact, tags: v.tags.filter((t) => /^wcag\d|best/.test(t)), case: await caseOf(n.target[n.target.length - 1]) });
  const incomplete = [];
  for (const v of r.incomplete) for (const n of v.nodes) incomplete.push({ rule: v.id, case: await caseOf(n.target[n.target.length - 1]) });
  return { label, axe: r.testEngine.version, violations: hits, incomplete };
}
const out = { closed: {}, open: {} };
for (const [k, t] of Object.entries(SETS)) out.closed[k] = await run(k, t);

// Open each Base UI widget in turn and re-run the widest set.
const openers = {
  Menu: async () => { await page.click('#menu-trigger'); },
  Select: async () => { await page.getByRole('combobox', { name: 'Active environment' }).click(); },
  Combobox: async () => { await page.getByRole('combobox', { name: 'Variable' }).click(); await page.keyboard.type('t'); },
  Dialog: async () => { await page.click('#dialog-trigger'); },
  Tooltip: async () => { await page.focus('#tip-trigger'); },
};
for (const [name, open] of Object.entries(openers)) {
  await page.keyboard.press('Escape'); await page.mouse.click(5, 5);
  await open(); await page.waitForTimeout(700);
  const r = await run(name + ' open', SETS['same + best-practice']);
  r.violations = r.violations.filter((h) => !/^D\d|^P\d/.test(h.case)); // planted defects already counted
  out.open[name] = r;
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
}
writeFileSync(here + 'results-axe.json', JSON.stringify(out, null, 1));
for (const [k, r] of Object.entries(out.closed)) {
  const found = [...new Set(r.violations.map((h) => h.case))].sort();
  console.log(`axe ${r.axe} [${k}] cases flagged:`, found.join(' '));
}
for (const [k, r] of Object.entries(out.open)) console.log(`open ${k}:`, r.violations.map((h) => `${h.rule}@${h.case}`).join(' ') || 'no violations');
await browser.close(); server.close();
