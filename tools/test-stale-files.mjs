/**
 * Two errors seen on people's phones (Dec 2026):
 *  1. "rambamChaptersDone is not defined": the page came new but js/progress.js
 *     came from the phone's older saved copy (a weak connection). The page now
 *     has stand-ins, so it works with an older progress.js too.
 *  2. "Connection to Indexed Database server lost" (iPhones): the page reloads
 *     once, as the message asks, and never more than once in 10 minutes.
 *
 * Run:  cd tools && npm run test:stalefiles
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
// js/progress.js as it was before the Rambam chapters came in (#165)
const OLD_PROGRESS = execSync('git show da54dfd~1:js/progress.js', { cwd: ROOT });
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  try {
    const body = path === '/js/progress.js' ? OLD_PROGRESS : await readFile(join(ROOT, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const executablePath = existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
const browser = await chromium.launch({ executablePath });
let failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}

// 1. An older js/progress.js
{
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(u => !u.href.startsWith(url) || u.pathname === '/sw.js', r => r.abort());
  // Someone on the 3-chapter track who has learned 2 of today's chapters
  await page.addInitScript(() => {
    if (localStorage.getItem('chitas_v78')) return;
    const d = new Date(Date.now() - 4 * 3600e3), iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem('chitas_v78', JSON.stringify({ onboarded: true, rambamTrack: 3, lastDate: iso, done: { rambam_c1: true, rambam_c2: true }, days: { [iso]: { rambam_c1: true, rambam_c2: true } } }));
  });
  await page.goto(url);
  await page.waitForTimeout(4000);
  check('older progress.js: no "not defined" errors', errors.filter(e => /not defined/.test(e)), []);
  check('…and the day rings draw (where it stopped before)', await page.evaluate(() => {
    try { return _quarterRing({ rambam_c1: true }, 13, 10, 3.4).includes('circle'); } catch (e) { return e.message; }
  }), true);
  check('…and the stand-ins count chapters as progress.js does', await page.evaluate(() => [
    rambamChaptersDone({ rambam_c1: true, rambam_c2: true }), rambamChaptersDone({ rambam: true }),
    rambamChaptersDone({ rambam_c1: true, rambam_c2: true, rambam_c3: true }), rambamChapterDone({ rambam_c2: true }, 2),
    (() => { const d = { rambam_c1: true, rambam_c2: true }; setRambamChapter(d, 3, true); return d.rambam; })(),
  ]), [2, 3, 0, true, true]);
  await page.close();
}

// 2. "Connection to Indexed Database server lost"
{
  const page = await browser.newPage();
  await page.route(u => !u.href.startsWith(url) || u.pathname === '/sw.js', r => r.abort());
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto(url);
  await page.waitForTimeout(1000);
  const lost = () => page.evaluate(() => Promise.reject(new Error('Connection to Indexed Database server lost. Refresh the page to try again')).catch(() => {}) &&
    setTimeout(() => { Promise.reject(new Error('Connection to Indexed Database server lost. Refresh the page to try again')); }, 0));
  await lost();
  await page.waitForTimeout(2000);
  check('storage lost: the page reloads once', loads, 2);
  await lost();
  await page.waitForTimeout(2000);
  check('…and not again within 10 minutes', loads, 2);
  await page.evaluate(() => localStorage.removeItem('chitas_idb_reload'));
  await page.evaluate(() => window.__idbLost('some other error'));
  await page.waitForTimeout(1000);
  check('…other errors never reload', loads, 2);
  await page.close();
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll stale-files tests passed');
process.exit(failed ? 1 : 0);
