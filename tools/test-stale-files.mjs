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
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
// js/progress.js as it was before the Rambam chapters came in (#165)
const OLD_PROGRESS = await readFile(join(ROOT, 'tools/fixtures/progress-before-rambam-chapters.js'));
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

// 3. The storage-lost error is not sent to the error list when the reload
//    fixes it; only when it comes back within 10 minutes of that reload.
//    (Reports are never sent from localhost, so this page is "chitas.test".)
{
  const port = server.address().port, testUrl = `http://chitas.test:${port}/`;
  const b2 = await chromium.launch({ executablePath, args: [`--host-resolver-rules=MAP chitas.test 127.0.0.1`] });
  const page = await b2.newPage();
  const sent = [];
  await page.route(u => !u.href.startsWith(testUrl) || u.pathname === '/sw.js', r => r.abort());
  await page.route('**/api/error-report', r => { sent.push(JSON.parse(r.request().postData()).message); r.fulfill({ status: 204 }); });
  await page.goto(testUrl);
  await page.waitForTimeout(1000);
  const before = sent.length;
  const lost = () => page.evaluate(() => { setTimeout(() => { Promise.reject(new Error('Connection to Indexed Database server lost. Refresh the page to try again')); }, 0); });
  await lost();
  await page.waitForTimeout(2000);
  check('storage lost the first time: not sent (the reload fixes it)', sent.slice(before).filter(m => /Indexed/.test(m)), []);
  await lost();                                    // after the reload, within 10 minutes
  await page.waitForTimeout(1000);
  check('…but sent, marked, if it comes back right after the reload', sent.filter(m => /Indexed/.test(m)),
    ['Promise: Connection to Indexed Database server lost. Refresh the page to try again (again, after the automatic reload)']);
  await page.evaluate(() => { setTimeout(() => { Promise.reject(new Error('something else broke')); }, 0); });
  await page.waitForTimeout(500);
  check('…and other errors are still sent', sent.some(m => /something else broke/.test(m)), true);
  await b2.close();
}

// 4. A file that doesn't arrive (Dec 2026: "dayNote is not defined"): the
//    page fetches it once more before the app starts; if that fails too,
//    the report names the file.
{
  const html = await readFile(join(ROOT, 'index.html'), 'utf8');
  const tags = [...html.matchAll(/<script src="\/js\/([\w-]+)\.js"><\/script>/g)].map(m => m[1]);
  const listed = Object.keys(eval('(' + html.match(/window\.__jsFiles = (\{[\s\S]*?\});/)[1] + ')'));
  check('every <script src="/js/…"> has a line in __jsFiles', tags.filter(t => !listed.includes(t)), []);

  for (const always of [false, true]) {
    const port = server.address().port, testUrl = `http://chitas.test:${port}/`;
    const b2 = await chromium.launch({ executablePath, args: [`--host-resolver-rules=MAP chitas.test 127.0.0.1`] });
    const page = await b2.newPage();
    const errors = [], sent = [];
    let tries = 0, loads = 0;
    page.on('load', () => loads++);
    page.on('pageerror', e => errors.push(e.message));
    await page.route(u => !u.href.startsWith(testUrl) || u.pathname === '/sw.js', r => r.abort());
    await page.route('**/api/error-report', r => { sent.push(JSON.parse(r.request().postData()).message); r.fulfill({ status: 204 }); });
    await page.route('**/js/day-note.js*', r => (tries++ === 0 || always) ? r.abort() : r.continue());
    await page.goto(testUrl);
    await page.waitForTimeout(always ? 7000 : 4000);
    if (!always) {
      check('day-note.js lost once: fetched again', tries, 2);
      check('…and no "not defined" errors', errors.filter(e => /not defined/.test(e)), []);
      check('…and the day line is drawn', await page.evaluate(() => typeof dayNote), 'function');
    } else {
      check('day-note.js never arrives: the page reloads once, quietly', loads, 2);
      check('…then the report names the file, marked as after the reload', sent.filter(m => /Could not load|not defined/.test(m)),
        ['Could not load js/day-note.js (again, after the automatic reload)']);
    }
    await b2.close();
  }
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll stale-files tests passed');
process.exit(failed ? 1 : 0);
