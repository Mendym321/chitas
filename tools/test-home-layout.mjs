/**
 * Browser test for editing Home (js/home-layout.js): moving Home's blocks,
 * hiding them and adding them back from the + gallery, the corner handle for
 * sizes (Chitas, a Big More learning sefer), Compact, Reset Home layout, a
 * hold to start, and that taps on the blocks open nothing while editing.
 * The internet is blocked.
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
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 393, height: 852 }, hasTouch: true, reducedMotion: 'reduce' });   // (still blocks: the wiggle would never let a click land)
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

console.log('Edit Home:');
await check('Home starts in the usual order, with nothing saved', () => [order(), localStorage.getItem('chitas_home_layout')],
  [['week', 'chitas', 'friends', 'review', 'hayomYom', 'more'], null], undefined);

await page.click('#hm-open');
await check('Edit Home starts editing: + and Done at the top, a − on all but Chitas, Apple\'s corner handle on what has sizes', () => [
  document.documentElement.classList.contains('hm-arr'), !!document.querySelector('#hm-top .hm-plus'), !!document.querySelector('#hm-top .hm-done'),
  document.querySelectorAll('#hb-list .hb-hide').length, !document.querySelector('.hb[data-hb="chitas"] .hb-hide'),
  !!document.querySelector('.hb[data-hb="chitas"] > .hb-rs'), document.querySelectorAll('#more-learning .ml-tile > .hb-rs').length], [true, true, true, 5, true, true, 2]);

await page.click('.hb[data-hb="week"] .hb-hide');
await page.waitForTimeout(400);
await check('− hides a block, and it is saved', () => [order(), JSON.parse(localStorage.getItem('chitas_home_layout')).hidden],
  [['chitas', 'friends', 'review', 'hayomYom', 'more', 'week(hidden)'], ['week']]);
await page.click('#hm-top .hm-plus');
await check('+ opens the gallery, with the hidden block in it', () => [!!document.getElementById('hm-gallery'), [...document.querySelectorAll('#hm-gallery .hg-t b')].map(b => b.textContent)],
  [true, ['Your week']]);
await page.click('#hm-gallery .hg-card');
await page.waitForTimeout(300);
await check('tapping it puts it back, at the top', () => [order()[0], JSON.parse(localStorage.getItem('chitas_home_layout') || '{"hidden":[]}').hidden, document.querySelectorAll('#hm-gallery .hg-card').length], ['week', [], 0]);
await page.evaluate(() => document.getElementById('hm-gallery')?.remove());
await page.waitForTimeout(400);

await page.focus('.hb[data-hb="hayomYom"]');
for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
await check('arrow keys on a block move it (Hayom Yom to the top)', () => order().slice(0, 2), ['hayomYom', 'week']);

// Dragging (a mouse lifts at once; a finger after a short hold): More learning up above Chitas
const ml = await page.$('.hb[data-hb="more"] .ml-label');
await ml.scrollIntoViewIfNeeded();
const bb = await ml.boundingBox();
const target = await (await page.$('.hb[data-hb="chitas"]')).boundingBox();
await page.mouse.move(bb.x + 60, bb.y + bb.height / 2);
await page.mouse.down();
await page.waitForTimeout(60);
for (let i = 1; i <= 20; i++) { await page.mouse.move(bb.x + 60, bb.y + (target.y - 20 - bb.y) * i / 20); await page.waitForTimeout(25); }
await page.mouse.up();
await page.waitForTimeout(400);
await check('dragging a block moves it, and the order is saved', () => {
  const L = JSON.parse(localStorage.getItem('chitas_home_layout'));
  return [order().indexOf('more') < order().indexOf('chitas'), L.order.indexOf('more') < L.order.indexOf('chitas'), document.querySelector('.hb[data-hb="more"]').classList.contains('hb-lift')];
}, [true, true, false]);

await page.click('.hb[data-hb="chitas"] > .hb-rs');
await page.click('.ml-tile[data-id="nachYomi"] > .hb-rs');
await page.waitForTimeout(300);
await check('the corner handle: Chitas Small; Nach Yomi Big, first among More learning; nothing opened', () => [
  document.getElementById('tab-learn').classList.contains('hm-chitas-small'),
  [...document.querySelectorAll('#more-learning .ml-tile')].map(t => t.dataset.id + (t.classList.contains('big') ? ' big' : '')),
  document.getElementById('chabad-panel')?.style.display !== 'flex'], [true, ['nachYomi big', 'dafYomi'], true]);

await page.click('.ml-tile[data-id="dafYomi"] .ml-n', { force: true });
await page.waitForTimeout(300);
await page.click('.ml-tile[data-id="dafYomi"] .check', { force: true });
await check('a tap on a tile (or its box) while editing opens and marks nothing', () => [document.getElementById('chabad-panel')?.style.display !== 'flex',
  !!document.querySelector('.ml-tile[data-id="dafYomi"] .check.on')], [true, false]);

await page.click('#hm-top .hm-plus');
await page.click('#hm-gallery .hm-style button:last-child');
await check('Compact (in the gallery): Chitas small, Hayom Yom one line, More learning three across', () => ['hm-chitas-small', 'hm-hy-one', 'hm-ml3'].map(c => document.getElementById('tab-learn').classList.contains(c)), [true, true, true]);
await page.evaluate(() => document.getElementById('hm-gallery')?.remove());
await page.waitForTimeout(400);

await page.click('#hm-top .hm-done');
await check('Done ends editing and leaves the new Home', () => [document.documentElement.classList.contains('hm-arr'), !!document.getElementById('hm-top'),
  document.querySelectorAll('#hb-list .hb-ctl, #hb-list .hb-rs').length, order()[0]], [false, false, 0, 'hayomYom']);

const saved = await page.evaluate(() => localStorage.getItem('chitas_home_layout'));
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.evaluate(() => _syncMoreLearning());
await check('after the app opens again, Home is as arranged', () => [order(), document.getElementById('tab-learn').classList.contains('hm-ml3')],
  [JSON.parse(saved).order, true]);

await check('the layout goes to your other devices with your reading choices', () => _isPrefKey('chitas_home_layout'), true);
await check('…and one that comes from another device is used at once', () => {
  window._cloudPrefsIn({ chitas_home_layout: { v: JSON.stringify({ order: ['more', 'week', 'chitas', 'friends', 'review', 'hayomYom'], hidden: [], chitas: 'big', hy: 'few', ml3: false, big: [] }), t: Date.now() + 60000 } });
  return new Promise(r => setTimeout(() => r(order().slice(0, 3)), 100));
}, ['more', 'week', 'chitas']);

await page.click('#hm-open');
await page.click('#hm-top .hm-plus');
await page.click('#hm-gallery .hg-reset');
await page.click('#hm-gallery .hg-cancel');
await check('Reset Home layout asks first; Cancel keeps it', () => order().slice(0, 3), ['more', 'week', 'chitas']);
await page.click('#hm-gallery .hg-reset');
await page.click('#hm-gallery .hg-yes');
await check('…and Reset puts Home back the way it came, with nothing saved', () => [order(), localStorage.getItem('chitas_home_layout'), !document.querySelector('#hm-gallery .hg-reset')],
  [['week', 'chitas', 'friends', 'review', 'hayomYom', 'more'], null, true]);
await page.evaluate(() => document.getElementById('hm-gallery')?.remove());
await page.waitForTimeout(400);
await page.evaluate(() => switchTab('stats'));
await check('leaving Home ends editing', () => document.documentElement.classList.contains('hm-arr'), false);

// A finger: holding a block for half a second starts editing, and that hold opens nothing
await page.evaluate(() => switchTab('learn'));
const thought = await (await page.$('.hb[data-hb="more"] .ml-label')).boundingBox();
await page.evaluate(({ x, y }) => {
  const el = document.elementFromPoint(x, y);
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: x, clientY: y, pointerId: 7 }));
}, { x: thought.x + 60, y: thought.y + 8 });
await page.waitForTimeout(650);
await check('holding a block (a finger) starts editing', () => document.documentElement.classList.contains('hm-arr'), true);
await page.evaluate(() => { window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 7 })); closeArrangeHome(); });

await check('no errors on the page', () => window.__errs || [], []);
if (pageErrors.length) { failed++; console.log('  ✗ page errors:', pageErrors); }
await browser.close(); server.close();
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll Edit Home tests passed');
