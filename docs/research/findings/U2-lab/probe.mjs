import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const p = await b.newPage();
console.log(await b.version());
console.log(await p.evaluate(() => { let src; JSON.parse('{"a":12345678901234567890}', function (k, v, ctx) { if (k === 'a') src = ctx?.source; return v; }); return { src, raw: typeof JSON.rawJSON, fonts: [...document.fonts].length }; }));
await b.close();
