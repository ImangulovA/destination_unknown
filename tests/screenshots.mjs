// Headless screenshots via puppeteer-core against `vite preview` (port 4317). Usage: node tests/screenshots.mjs
import puppeteer from '/Users/amal.imangulov/.cache/sporcle-dailies/node/wp-tools/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
import { mkdtempSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const out = fileURLToPath(new URL('./screenshots/', import.meta.url));
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  userDataDir: mkdtempSync('/private/tmp/wp-chrome-'), args: ['--no-sandbox']
});
for (const [w, h] of [[1200, 900], [375, 800]]) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  await page.setViewport({ width: w, height: h });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto('http://localhost:4317/?debug=1', { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: `${out}app-${w}-1-start.png` });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Играть/.test(b.textContent))?.click());
  await page.waitForFunction('window.__wp', { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 800));
  const names = await page.evaluate(() => { const m = window.__wp.mystery.name; return window.__wp.index.cities.map((c) => c.name).filter((n) => n !== m).slice(0, 400); });
  for (const n of ['Токио', 'Лондон', 'Сидней'].filter((n) => names.includes(n))) await page.evaluate((n) => window.__wp.fly(n), n);
  await new Promise((r) => setTimeout(r, 800));
  console.log(w, JSON.stringify(await page.evaluate(() => window.__wp.state())));
  await page.screenshot({ path: `${out}app-${w}-2-after3.png`, fullPage: true });
  await page.evaluate(() => window.__wp.fly(window.__wp.mystery.name));
  await new Promise((r) => setTimeout(r, 1200));
  console.log(w, 'won', await page.evaluate(() => window.__wp.state().won));
  await page.screenshot({ path: `${out}app-${w}-3-win.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
