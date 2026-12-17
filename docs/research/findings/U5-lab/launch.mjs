// Launches the Chromium build from @sparticuz/chromium with Playwright (no Playwright browser download here).
import { chromium as pw } from 'playwright';
import sparticuz from '@sparticuz/chromium';
export async function launch() {
  const executablePath = process.env.CHROME_PATH ?? await sparticuz.executablePath();
  const args = sparticuz.args.filter((a) => !a.startsWith('--single-process') && !a.startsWith('--enable-features') && !a.startsWith('--disable-features'));
  return pw.launch({ executablePath, args, headless: true });
}
