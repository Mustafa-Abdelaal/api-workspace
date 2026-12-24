// Takes the screenshots in shots/ from prototypes/index.html with headless Chromium.
// Usage: node prototypes/shoot.mjs
import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '../shots'); mkdirSync(out, { recursive: true })
const page0 = pathToFileURL(join(here, 'index.html')).href
const shots = [
  ['now', 'design=NOW&top=$.data[17].items[1].sku'],
  ['a-conservative', 'design=A&top=$.data[17].items[1].sku&focus=$.data[17].items[1].tax.rate'],
  ['b-bold', 'design=B&top=$.data[3].number&focus=$.data[7].tags&peek=$.data[12]'],
  ['c-table-first', 'design=C&expand=3&focus=$.data[3].total'],
]
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: [...chromium.args, '--allow-file-access-from-files'], headless: true })
for (const theme of ['light', 'dark']) for (const [name, qs] of shots) {
  const p = await browser.newPage()
  await p.setViewport({ width: 1180, height: 800, deviceScaleFactor: 1.5 })
  await p.goto(`${page0}?${qs}&theme=${theme}`)
  await p.waitForSelector('body[data-ready="1"]')
  await new Promise((r) => setTimeout(r, 150))
  await p.screenshot({ path: join(out, `${name}-${theme}.png`) })
  const errs = await p.evaluate(() => document.querySelectorAll('.row').length)
  console.log(name, theme, 'rows in DOM:', errs)
  await p.close()
}
await browser.close()
