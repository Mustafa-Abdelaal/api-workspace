// Shared launcher: a local Chrome/Chromium if CHROME_PATH is set, else the Chromium build bundled in @sparticuz/chromium.
//   npm i puppeteer-core @sparticuz/chromium     (in a scratch folder, not the app)
import puppeteer from 'puppeteer-core';
export async function launch(extraArgs = [], { insecure = true } = {}) {
  let executablePath = process.env.CHROME_PATH, args = [];
  if (!executablePath) {
    const chromium = (await import('@sparticuz/chromium')).default;
    executablePath = await chromium.executablePath();
    args = chromium.args.filter((a) => !a.startsWith('--enable-features') && !a.startsWith('--disable-features'));
  }
  return puppeteer.launch({ executablePath, args: [...args, ...extraArgs], headless: true, acceptInsecureCerts: insecure });
}
