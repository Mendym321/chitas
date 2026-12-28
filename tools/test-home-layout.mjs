/**
 * Browser test for Arrange Home (js/home-layout.js): moving Home's blocks,
 * hiding and showing them, the sizes (Chitas, Hayom Yom, a Big More learning
 * sefer), Compact, "Back to how it was" and its Undo, and that taps on the
 * blocks open nothing while arranging. The internet is blocked.
 *
 * Run:  cd tools && npm run test:home
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  try {
    const body = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const executablePath = existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
const browser = await chromium.launch({ executablePath });
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 393, height: 852 }, hasTouch: true });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
await page.clock.setFixedTime(new Date('2026-10-23T10:00:00'));
await page.route(u => !u.href.startsWith(url), r => r.abort());
// A guest who has started, with two More learning sefarim, past the What's new pop-up
await page.addInitScript(() => {
  if (!localStorage.getItem('chitas_v78')) localStorage.setItem('chitas_v78', JSON.stringify({ uid: '', name: '', rambamTrack: '3', rambamTrackAsked: true, started: true, total: 5, done: {}, extraTracks: ['dafYomi', 'nachYomi'], signinPrompted: true }));
  localStorage.setItem('chitas_whatsnew', 'seen');
  window.order = () => [...document.querySelectorAll('#hb-list > .hb')].map(b => b.dataset.hb + (b.classList.contains('hb-off') ? '(hidden)' : ''));
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.evaluate(() => _syncMoreLearning());   // (with no Hebcal, Home's own drawing waits)

let failed = 0;
async function check(name, fn, expected, arg) {
  let actual;
  try { actual = await page.evaluate(fn, arg); } catch (e) { actual = 'THREW: ' + e.message.split('\n')[0]; }
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}

console.log('Arrange Home:');
await check('Home starts in the usual order, with nothing saved', () => [order(), localStorage.getItem('chitas_home_layout')],
  [['week', 'chitas', 'friends', 'review', 'hayomYom', 'more'], null], undefined);

await page.click('#hm-open');
await check('Arrange Home opens the editor: a grip on every block, a − on all but Chitas', () => [
  document.documentElement.classList.contains('hm-arr'), !!document.getElementById('hm-head'), !!document.getElementById('hm-bar'),
  document.querySelectorAll('#hb-list .hb-grip').length, document.querySelectorAll('#hb-list .hb-hide').length,
  !document.querySelector('.hb[data-hb="chitas"] .hb-hide')], [true, true, true, 6, 5, true]);

await page.click('.hb[data-hb="week"] .hb-hide');
await check('− hides a block: it goes to the Hidden tray, and is saved', () => [order(), JSON.parse(localStorage.getItem('chitas_home_layout')).hidden,
  [...document.querySelectorAll('#hm-tray button')].map(b => b.textContent)],
  [['chitas', 'friends', 'review', 'hayomYom', 'more', 'week(hidden)'], ['week'], ['+Your week']]);

await page.focus('.hb[data-hb="hayomYom"] .hb-grip');
for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
await check('arrow keys on a handle move the block (Hayom Yom to the top)', () => order().slice(0, 2), ['hayomYom', 'chitas']);

// Dragging with a finger-like pointer: More learning up above Chitas
const grip = await page.$('.hb[data-hb="more"] .hb-grip');
await grip.scrollIntoViewIfNeeded();
const bb = await grip.boundingBox();
const target = await (await page.$('.hb[data-hb="chitas"]')).boundingBox();
await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
await page.mouse.down();
for (let i = 1; i <= 20; i++) { await page.mouse.move(bb.x + bb.width / 2, bb.y + (target.y - bb.y) * i / 20); await page.waitForTimeout(20); }
await page.mouse.up();
await page.waitForTimeout(300);
await check('dragging a block by its handle moves it, and the order is saved', () => [order().indexOf('more') < order().indexOf('chitas'),
  JSON.parse(localStorage.getItem('chitas_home_layout')).order.indexOf('more') < JSON.parse(localStorage.getItem('chitas_home_layout')).order.indexOf('chitas'),
  document.querySelector('.hb[data-hb="more"]').style.transform], [true, true, '']);

await page.click('.hb[data-hb="chitas"] .hb-sz button:first-child');
await page.click('.ml-tile[data-id="nachYomi"] .hb-tsz button:last-child');
await check('sizes: Chitas Small; Nach Yomi Big, first among More learning, and nothing opened', () => [
  document.getElementById('tab-learn').classList.contains('hm-chitas-small'),
  [...document.querySelectorAll('#more-learning .ml-tile')].map(t => t.dataset.id + (t.classList.contains('big') ? ' big' : '')),
  document.getElementById('chabad-panel')?.style.display !== 'flex'], [true, ['nachYomi big', 'dafYomi'], true]);

await page.click('.ml-tile[data-id="dafYomi"] .ml-n', { force: true });
await page.waitForTimeout(300);
await page.click('.ml-tile[data-id="dafYomi"] .check', { force: true });
await check('a tap on a tile (or its box) while arranging opens and marks nothing', () => [document.getElementById('chabad-panel')?.style.display !== 'flex',
  !!document.querySelector('.ml-tile[data-id="dafYomi"] .check.on')], [true, false]);

await page.click('.hm-style button:last-child');
await check('Compact: Chitas small, Hayom Yom one line, More learning three across', () => ['hm-chitas-small', 'hm-hy-one', 'hm-ml3'].map(c => document.getElementById('tab-learn').classList.contains(c)), [true, true, true]);

await page.click('#hm-bar .hm-done');
await check('Done closes the editor and leaves the new Home', () => [document.documentElement.classList.contains('hm-arr'), !!document.getElementById('hm-bar'),
  document.querySelectorAll('#hb-list .hb-ctl, #hb-list .hb-sz, .hb-tsz').length, order()[0]], [false, false, 0, 'hayomYom']);

const saved = await page.evaluate(() => localStorage.getItem('chitas_home_layout'));
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.evaluate(() => _syncMoreLearning());
await check('after the app opens again, Home is as arranged', () => [order(), document.getElementById('tab-learn').classList.contains('hm-ml3')],
  [JSON.parse(saved).order.filter(x => x !== 'week').concat('week(hidden)'), true]);

await check('the layout goes to your other devices with your reading choices', () => _isPrefKey('chitas_home_layout'), true);
await check('…and one that comes from another device is used at once', () => {
  window._cloudPrefsIn({ chitas_home_layout: { v: JSON.stringify({ order: ['more', 'week', 'chitas', 'friends', 'review', 'hayomYom'], hidden: [], chitas: 'big', hy: 'few', ml3: false, big: [] }), t: Date.now() + 60000 } });
  return new Promise(r => setTimeout(() => r(order().slice(0, 3)), 100));
}, ['more', 'week', 'chitas']);

await page.click('#hm-open');
await page.click('#hm-reset');
await check('Back to how it was: the usual Home, nothing saved, and the button says Undo', () => [order(), localStorage.getItem('chitas_home_layout'), document.getElementById('hm-reset').textContent],
  [['week', 'chitas', 'friends', 'review', 'hayomYom', 'more'], null, 'Undo']);
await page.click('#hm-reset');
await check('Undo brings the arranged Home back', () => order().slice(0, 3), ['more', 'week', 'chitas']);
await page.evaluate(() => switchTab('stats'));
await check('leaving Home ends arranging', () => document.documentElement.classList.contains('hm-arr'), false);

await check('no errors on the page', () => window.__errs || [], []);
if (pageErrors.length) { failed++; console.log('  ✗ page errors:', pageErrors); }
await browser.close(); server.close();
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll Arrange Home tests passed');
