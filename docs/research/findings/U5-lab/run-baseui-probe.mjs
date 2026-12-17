// Keyboard and ARIA probe of @base-ui/react components: what the library already does without extra code.
import { launch } from './launch.mjs';
import { serve } from './serve.mjs';
import fs from 'node:fs';
const s = await serve(); const browser = await launch(); const ctx = await browser.newContext(); const page = await ctx.newPage();
await page.goto('http://127.0.0.1:4317/'); await page.waitForTimeout(300);
const act = () => page.evaluate(() => { const e = document.activeElement; return { role: e.getAttribute('role') ?? e.tagName.toLowerCase(), name: e.getAttribute('aria-label') ?? e.textContent.trim().slice(0, 24), id: e.id }; });
const r = {};
// Tabs
await page.getByRole('region', { name: 'CleanTabs' }).getByRole('tab', { name: 'Params' }).focus(); await page.keyboard.press('ArrowRight');
const t1 = await act(); const sel1 = await page.getByRole('region', { name: 'CleanTabs' }).getByRole('tab', { name: 'Headers' }).getAttribute('aria-selected');
await page.keyboard.press('Enter'); const sel2 = await page.getByRole('region', { name: 'CleanTabs' }).getByRole('tab', { name: 'Headers' }).getAttribute('aria-selected');
await page.keyboard.press('End'); const t2 = await act(); await page.keyboard.press('ArrowRight'); const t3 = await act();
const tabStops = await page.evaluate(() => [...document.querySelectorAll('[role=tab]')].filter((e) => e.closest('[aria-label="Request parts"]')).map((e) => e.tabIndex));
r.tabs = { arrowMovesFocus: t1.name === 'Headers', selectedOnFocus: sel1 === 'true', selectedAfterEnter: sel2 === 'true', endKey: t2.name, wrapsAround: t3.name === 'Params', tabIndexes: tabStops,
  panelLinked: await page.getByRole('region', { name: 'CleanTabs' }).getByRole('tab', { name: 'Headers' }).getAttribute('aria-controls') !== null };
// Menu
await page.focus('#menu-trigger'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
const m1 = await act(); await page.keyboard.press('s'); await page.waitForTimeout(100); const m2 = await act();
const expanded = await page.getAttribute('#menu-trigger', 'aria-expanded');
await page.keyboard.press('Escape'); await page.waitForTimeout(250); const m3 = await act();
r.menu = { openFocusesFirstItem: m1.role === 'menuitem' ? m1.name : m1, typeaheadS: m2.name, triggerExpanded: expanded, escapeReturnsFocus: m3.id === 'menu-trigger' };
// Dialog
await page.focus('#dialog-trigger'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
const d1 = await act(); const seen = new Set();
for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(150); seen.add(await page.evaluate(() => !!document.activeElement.closest('[role=dialog]'))); }
const dlg = await page.evaluate(() => { const d = document.querySelector('[role=dialog]'); return { modal: d?.getAttribute('aria-modal'), labelledby: !!d?.getAttribute('aria-labelledby'), describedby: !!d?.getAttribute('aria-describedby') }; });
await page.keyboard.press('Escape'); await page.waitForTimeout(300); const d2 = await act();
r.dialog = { initialFocus: d1, focusStaysInside: !seen.has(false), ...dlg, escapeReturnsFocus: d2.id === 'dialog-trigger' };
// Select
const trig = page.getByRole('combobox', { name: 'Active environment' });
await trig.focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(250); const s1 = await act();
await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
const s2 = await act(); const val = await trig.textContent();
const hidden = await page.evaluate(() => [...document.querySelectorAll('input[aria-hidden="true"]')].map((i) => ({ tabIndex: i.tabIndex, inert: i.inert, type: i.type })));
r.select = { openFocusesOption: s1, choseWithKeyboard: val, focusBackOnTrigger: s2.name === 'Active environment', hiddenInputs: hidden };
// Combobox
const cb = page.getByRole('combobox', { name: 'Variable' }); await cb.focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(250);
const c1 = await cb.evaluate((e) => ({ expanded: e.getAttribute('aria-expanded'), activedescendant: e.getAttribute('aria-activedescendant'), controls: e.getAttribute('aria-controls'), autocomplete: e.getAttribute('aria-autocomplete') }));
await page.keyboard.press('ArrowDown'); const c2 = await cb.evaluate((e) => { const id = e.getAttribute('aria-activedescendant'); return id ? document.getElementById(id)?.textContent : null; });
const focusStillInInput = (await act()).role === 'combobox';
await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
r.combobox = { ...c1, activeOptionAfterTwoDowns: c2, focusStaysInInput: focusStillInInput };
// Tooltip
await page.keyboard.press('Shift'); await page.focus('#tip-trigger'); await page.waitForTimeout(900);
const tip = await page.evaluate(() => { const t = document.getElementById('tip-trigger'); const pop = [...document.querySelectorAll('[role=tooltip], [data-open]')].find((e) => e.textContent.includes('Copy URL') && e !== t); return { shownOnFocus: !!pop, popupRole: pop?.getAttribute('role') ?? null, describedby: t.getAttribute('aria-describedby') }; });
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
tip.escapeCloses = await page.evaluate(() => ![...document.querySelectorAll('[data-open]')].some((e) => e.textContent.includes('Copy URL')));
r.tooltip = tip;
console.log(JSON.stringify(r, null, 1));
fs.writeFileSync(new URL('./results-baseui.json', import.meta.url), JSON.stringify(r, null, 2));
await browser.close(); s.close();
