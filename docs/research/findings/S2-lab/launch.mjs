// Launch headless Chromium for the lab scripts. Uses CHROME_PATH if set (any local Chrome or Chromium),
// otherwise the @sparticuz/chromium build that `npm install` in this folder fetches.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const puppeteer = require('puppeteer-core')
export async function launch(extraArgs = []) {
  let executablePath = process.env.CHROME_PATH
  let baseArgs = []
  if (!executablePath) {
    const mod = require('@sparticuz/chromium')
    const chromium = mod.default ?? mod
    executablePath = await chromium.executablePath()
    baseArgs = chromium.args
  }
  return puppeteer.launch({ executablePath, headless: 'shell', args: [...baseArgs, '--enable-precise-memory-info', '--js-flags=--expose-gc', ...extraArgs] })
}
