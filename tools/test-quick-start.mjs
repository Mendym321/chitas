/**
 * Opening the app again: Today without the loading screen.
 * Someone back again starts at once from what's saved on this phone (not
 * waiting for the account), and today's calendar is kept for the day, so a
 * second open the same day needs no internet before showing Today.
 *
 * Run:  cd tools && npm run test:quickstart
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
let offline = false, slowScript = 0;
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  // A stand-in for our api/ (Sefaria's list of today's learning)
  if (path === '/api/sefaria-calendar') return offline ? res.writeHead(503).end() : res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"calendar_items":[]}');
  if (path === '/js/chumash-data.js') await new Promise(r => setTimeout(r, slowScript));   // a slow connection
  let body;
  try { body = await readFile(join(ROOT, path === '/' ? 'index.html' : path)); } catch { return res.writeHead(404).end(); }
  res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });

let failed = 0;
const ok = (name, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', JSON.stringify(expected), '\n      got:     ', JSON.stringify(actual)); }
};

const ctx = await browser.newContext();
// Firebase never answers (the slowest account there is); Hebcal is real until "offline"
await ctx.route(() => true, r => {
  const u = new URL(r.request().url());
  if (u.href.startsWith(url) ? u.pathname !== '/sw.js' : (/hebcal\.com$/.test(u.hostname) && !offline)) return r.continue();
  return r.abort();
});
await ctx.addInitScript(() => {
  window.__loaderSeen = false; window.__welcomeSeen = false;
  // Each frame drawn: was the welcome on screen?
  const look = () => { const ob = document.getElementById('onboarding'); if (ob && getComputedStyle(ob).display !== 'none') window.__welcomeSeen = true; if (!window.__stopLook) requestAnimationFrame(look); };
  requestAnimationFrame(look);
  new MutationObserver(() => { if (document.getElementById('app-loader')?.classList.contains('visible')) window.__loaderSeen = true; })
    .observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));

console.log('New visitor:');
await page.goto(url);
await page.waitForTimeout(800);
ok('the welcome, no loading screen', await page.evaluate(() => [getComputedStyle(document.getElementById('onboarding')).display !== 'none', window.__loaderSeen]), [true, false]);
console.log('Signing out:');
await page.evaluate(() => { localStorage.setItem('chitas_v78', JSON.stringify({ started: true, rambamTrack: '3' })); });
await page.goto(url);
await page.waitForFunction(() => typeof signOut === 'function');
await page.evaluate(() => signOut());
ok('the welcome comes back', await page.evaluate(() => getComputedStyle(document.getElementById('onboarding')).display !== 'none'), true);
await page.evaluate(() => localStorage.clear());

console.log('Back again, the account not answering:');
await page.evaluate(() => localStorage.setItem('chitas_v78', JSON.stringify({ started: true, rambamTrack: '3', rambamTrackAsked: true })));
const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => document.getElementById('main-app').classList.contains('ready') && document.getElementById('sections-list').children.length > 0, null, { timeout: 10000 }).catch(() => {});
const took = Date.now() - t0;
ok('Today shows without waiting for the account (under 2.5 s, was 3 s or more)', took < 2500, true);
ok('the day\'s calendar is kept on the phone', await page.evaluate(() => JSON.parse(localStorage.getItem('chitas_day_cal') || '{}').iso === dateISO(appNow())), true);

console.log('Back again, on a slow connection (the app\'s code still loading):');
slowScript = 1500;
await page.goto(url);
await page.waitForFunction(() => document.getElementById('main-app').classList.contains('ready'), null, { timeout: 10000 }).catch(() => {});
ok('the welcome never flashes up before Today', await page.evaluate(() => window.__welcomeSeen), false);
slowScript = 0;

console.log('Again the same day, with no internet at all:');
offline = true;
await page.goto(url);
await page.waitForFunction(() => document.getElementById('main-app').classList.contains('ready'), null, { timeout: 5000 }).catch(() => {});
await page.waitForTimeout(600);
ok('Today at once: no loading screen, no "Schedule unavailable"', await page.evaluate(() => [
  window.__loaderSeen,
  getComputedStyle(document.getElementById('api-error')).display,
  document.getElementById('progress-title').textContent !== 'Schedule unavailable',
]), [false, 'none', true]);
ok('nothing went wrong on the way', errors, []);

await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll quick-start tests passed');
process.exit(failed ? 1 : 0);
