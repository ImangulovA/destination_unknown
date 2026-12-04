// Headless screenshots via puppeteer-core against `vite preview` (port 4317). Usage: node tests/screenshots.mjs
// puppeteer-core is not a project dependency: PUPPETEER_CORE = path to its puppeteer-core.js (default: the build
// machine's ~/.cache/sporcle-dailies/node/wp-tools install); CHROME = Chrome binary (default per OS).
// Dependency-free alternative on Windows: sporcle-dailies/tools/cdp_shots.mjs, cdp_flights15.mjs.
import { mkdtempSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ppPath = process.env.PUPPETEER_CORE ||
  join(homedir(), '.cache/sporcle-dailies/node/wp-tools/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js');
const { default: puppeteer } = await import(pathToFileURL(ppPath).href);
const chrome = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const out = fileURLToPath(new URL('./screenshots/', import.meta.url));
const browser = await puppeteer.launch({
  executablePath: chrome, headless: true,
  userDataDir: mkdtempSync(join(tmpdir(), 'wp-chrome-')), args: ['--no-sandbox']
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
