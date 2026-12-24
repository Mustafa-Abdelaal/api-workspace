// PROPOSAL ONLY, not wired into the suite and not run against Postboy (U5 research, 2026-12-17).
// The smallest automated accessibility set the U5 report recommends for e2e/release-gate/.
// Needs one new devDependency the owner would add: @axe-core/playwright (same major as axe-core 4.x).
// Each check below was proven on the planted-defect page in this folder (see README.md and results-matrix.md).
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Screens worth scanning: the ones a user spends the day in. Add an open dialog, menu and combobox state each.
const SCREENS = ['/login', '/'] as const // plus: workspace with a DELETE endpoint active, response viewer, a workflow run
const THEMES = ['light', 'dark'] as const

// Known, accepted findings. Keep this list short and give every entry a reason and a date.
const ACCEPTED: { rule: string; target: RegExp; why: string }[] = [
  // The tab strip puts each tab's close button beside role="tab" inside role="tablist" (TabBar.tsx, A11Y-06).
  // axe reports aria-required-children on it. Remove this entry if the strip is restructured (U5 checklist item 11).
  { rule: 'aria-required-children', target: /tablist/, why: 'closable tabs, U5 2026-12-17' },
]

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .exclude('canvas[aria-hidden="true"]') // the Sakuga effects canvas is decorative
    .analyze()
  return violations
    .map((v) => ({ ...v, nodes: v.nodes.filter((n) => !ACCEPTED.some((a) => a.rule === v.id && a.target.test(n.html))) }))
    .filter((v) => v.nodes.length > 0)
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
}

for (const theme of THEMES) {
  for (const path of SCREENS) {
    test(`axe WCAG 2.2 AA — ${path} — ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      await page.goto(path) // sign-in and theme selection follow the suite's existing fixtures
      expect(await scan(page)).toEqual([])
    })
  }
}

test('nothing keeps moving under prefers-reduced-motion', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto('/')
  // Endless animations left running are the ones WCAG 2.2.2 and Postboy's motion rules care about.
  const endless = await page.evaluate(() =>
    document.getAnimations()
      .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity)
      .map((a) => ((a.effect as KeyframeEffect).target as Element | null)?.outerHTML.slice(0, 80)))
  expect(endless).toEqual([])
  await context.close()
})

test('Tab walk: no trap, every stop shows a focus indicator', async ({ page }) => {
  await page.goto('/')
  const seen: string[] = []
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      const cs = getComputedStyle(el)
      const visible = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none'
      return { id: el.outerHTML.slice(0, 80), visible }
    })
    if (!stop) break
    expect(stop.visible, `no focus indicator on ${stop.id}`).toBe(true)
    seen.push(stop.id)
    expect(seen.slice(-4).every((s) => s === stop.id), `focus stuck on ${stop.id}`).toBe(false)
  }
})
