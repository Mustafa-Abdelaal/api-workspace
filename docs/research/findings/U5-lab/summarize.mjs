// Builds the catch matrix (planted case × tool) from the results-*.json files.
import fs from 'node:fs';
const j = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const axe = j('./results-axe.json').closed['same + best-practice'].violations.map((v) => v.case);
const axeAA = j('./results-axe.json').closed['wcag2a+aa, 21a+aa, 22aa'].violations.map((v) => v.case);
const es = j('./results-eslint.json'); const pa = j('./results-pa11y.json'); const cu = j('./results-custom.json');
const custom = [...cu.moving.map((m) => m.case), cu.trap, ...cu.weak.map((w) => w.split(':')[0])];
const lhAudits = { 'aria-hidden-focus': 'D07', 'aria-prohibited-attr': 'D26', 'aria-required-attr': 'D11', 'aria-required-children': 'P1', 'aria-required-parent': ['D10', 'D25'], 'button-name': 'D01', 'color-contrast': ['D03', 'D30'], 'html-has-lang': 'D31', 'image-alt': 'D14', 'label-content-name-mismatch': 'D27', label: 'D15', tabindex: 'D06', 'target-size': 'D08' };
const lh = j('./results-lighthouse.json').failing.flatMap((a) => lhAudits[a] ?? []);
const tools = { 'axe AA tags': axeAA, 'axe + best-practice': axe, 'custom checks': custom, 'pa11y htmlcs': Object.keys(pa.htmlcs), 'pa11y axe': Object.keys(pa.axe), lighthouse: lh, 'jsx-a11y rec': Object.keys(es.recommended), 'jsx-a11y strict': Object.keys(es.strict) };
const cases = Array.from({ length: 31 }, (_, i) => `D${String(i + 1).padStart(2, '0')}`);
let md = `| Case | ${Object.keys(tools).join(' | ')} |\n|${'---|'.repeat(Object.keys(tools).length + 1)}\n`;
for (const c of cases) md += `| ${c} | ${Object.values(tools).map((t) => (t.includes(c) ? 'yes' : '')).join(' | ')} |\n`;
md += `| **planted caught** | ${Object.values(tools).map((t) => cases.filter((c) => t.includes(c)).length).join(' | ')} |\n`;
md += `| clean or Postboy-pattern hits | ${Object.values(tools).map((t) => [...new Set(t.filter((c) => !cases.includes(c)))].join(' ') || '–').join(' | ')} |\n`;
const union = (names) => cases.filter((c) => names.some((n) => tools[n].includes(c))).length;
md += `\naxe (AA tags) + custom checks: ${union(['axe AA tags', 'custom checks'])}/31; + best-practice: ${union(['axe + best-practice', 'custom checks'])}/31; every tool together: ${union(Object.keys(tools))}/31.\nCaught by nothing: ${cases.filter((c) => !Object.values(tools).some((t) => t.includes(c))).join(' ')}\n`;
fs.writeFileSync(new URL('./results-matrix.md', import.meta.url), md); console.log(md);
