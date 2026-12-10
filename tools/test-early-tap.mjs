/**
 * A tap on the first screen before the app's code has loaded (a slow
 * connection). It once threw "obStartGuest is not defined" and did nothing;
 * now the button says "Loading…" and works again once the app is ready.
 *
 * Run:  cd tools && npm run test:earlytap
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
// One of the app's files comes 3 seconds late, as on a slow connection
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  if (path === '/js/chumash-data.js') await new Promise(r => setTimeout(r, 3000));
  try {
    const body = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const executablePath = existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage();
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
await page.route(u => !u.href.startsWith(url) || u.pathname === '/sw.js', r => r.abort());   // no internet, no offline copy

let failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}

page.goto(url).catch(() => {});
await page.waitForSelector('.ob-start', { state: 'visible' });
await page.click('.ob-start');
check('a tap before the app has loaded: "Loading…", no error',
  [await page.textContent('.ob-start'), await page.isDisabled('.ob-start'), pageErrors], ['Loading…', true, []]);
await page.waitForFunction(() => typeof window.init === 'function' && !document.querySelector('.ob-start').disabled, null, { timeout: 20000 });
check('…once it has, the button is back', await page.textContent('.ob-start'), 'Start today');
await page.click('.ob-start');
await page.waitForFunction(() => getComputedStyle(document.getElementById('main-app')).display !== 'none', null, { timeout: 5000 }).catch(() => {});
check('…and starts the app', await page.evaluate(() => getComputedStyle(document.getElementById('main-app')).display !== 'none'), true);
check('…with nothing "not defined" on the way', pageErrors.filter(e => /not defined/.test(e)), []);

await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll early-tap tests passed');
process.exit(failed ? 1 : 0);
