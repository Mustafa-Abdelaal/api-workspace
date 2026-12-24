// Starts headless Chromium for the U3 lab scripts. CHROME_PATH picks a local Chrome;
// otherwise the @sparticuz/chromium build from package.json is used.
import { chromium } from 'playwright-core';
export async function launch() {
  if (process.env.CHROME_PATH) return chromium.launch({ executablePath: process.env.CHROME_PATH });
  const sparticuz = (await import('@sparticuz/chromium')).default;
  return chromium.launch({ executablePath: await sparticuz.executablePath(), args: sparticuz.args });
}
