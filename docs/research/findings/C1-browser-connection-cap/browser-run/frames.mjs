// Runs the iframes.mjs harness (node iframes.mjs, plus ../c1-probe.mjs) in a real Chromium.
//   node frames.mjs 'k=4&n=48&ms=1000&mode=credentialless' ...   modes: same | cross | credentialless | sandbox
import { launch } from './launch.mjs';
const browser = await launch();
for (const q of process.argv.slice(2)) {
  const page = await browser.newPage();
  await page.goto('http://localhost:9090/?' + q);
  await page.waitForFunction(() => document.getElementById('out').textContent.length > 0, { timeout: 120000 });
  console.log(await page.$eval('#out', (e) => e.textContent));
  await page.close();
}
await browser.close();
