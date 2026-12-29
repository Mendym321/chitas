/**
 * Browser test for editing Home (js/home-layout.js): moving Home's blocks,
 * removing them (asked first) and adding them back from the shelf or the +
 * gallery, a block's menu for its size (Chitas, a Big More learning sefer),
 * Compact, Reset Home layout, a hold to start, that taps on the blocks open
 * nothing while editing, and the add-ons (js/home-addons.js): Shabbos times
 * (Hebcal answered by the test), special days, Siyum HaRambam, Your year.
 * The rest of the internet is blocked.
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
// Hebcal's Shabbos times for Crown Heights, the week of 1 Jan 2027 (as hebcal.com gave them)
await page.route(u => u.href.startsWith('https://www.hebcal.com/shabbat'), r => r.fulfill({ json: { items: [
  { category: 'candles', date: '2027-01-01T16:18:00-05:00', memo: 'Parashat Vaera' },
  { category: 'havdalah', date: '2027-01-02T17:26:00-05:00' }] } }));
await page.route(u => u.href.includes('/api/sefaria-calendar?places='), r => r.fulfill({ json: [{ id: 5114252, value: 'Crown Heights, New York, USA' }] }));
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
await check('Edit Home starts editing: + and Done at the top, a − on all but Chitas, the add-ons on the shelf', () => [
  document.documentElement.classList.contains('hm-arr'), !!document.querySelector('#hm-top .hm-plus'), !!document.querySelector('#hm-top .hm-done'),
  document.querySelectorAll('#hb-list .hb-hide').length, !document.querySelector('.hb[data-hb="chitas"] .hb-hide'),
  [...document.querySelectorAll('#hm-bank .hm-chip')].map(c => c.dataset.id)], [true, true, true, 5, true, ['shabbos', 'days', 'siyum', 'year']]);

await page.click('.hb[data-hb="week"] .hb-hide');
await page.waitForTimeout(300);
await check('− asks first; Cancel keeps the block', async () => {
  const asked = document.querySelector('#hm-menu .hm-menu-t')?.textContent;
  document.querySelector('#hm-menu .hm-no').click();
  await new Promise(r => setTimeout(r, 300));
  return [asked, order()[0], !!document.getElementById('hm-menu')];
}, ['Remove Your week?', 'week', false]);
await page.click('.hb[data-hb="week"] .hb-hide');
await page.waitForTimeout(300);
await page.click('#hm-menu .hm-yes');
await page.waitForTimeout(500);
await check('…Remove takes it off Home, saved, and onto the shelf', () => [order(), JSON.parse(localStorage.getItem('chitas_home_layout')).hidden, document.querySelector('#hm-bank .hm-chip')?.dataset.id],
  [['chitas', 'friends', 'review', 'hayomYom', 'more', 'week(hidden)'], ['week'], 'week']);
await page.click('#hm-top .hm-plus');
await check('+ opens the gallery, with it and the add-ons in it', () => [!!document.getElementById('hm-gallery'), [...document.querySelectorAll('#hm-gallery .hg-t b')].map(b => b.textContent)],
  [true, ['Your week', 'Shabbos times', 'Special days', 'Siyum HaRambam', 'Your year']]);
await page.evaluate(() => document.getElementById('hm-gallery')?.remove());
await page.waitForTimeout(400);
await page.click('#hm-bank .hm-chip[data-id="week"]');
await page.waitForTimeout(400);
await check('tapping it on the shelf puts it back, at the top', () => [order()[0], JSON.parse(localStorage.getItem('chitas_home_layout') || '{"hidden":[]}').hidden, !!document.querySelector('#hm-bank .hm-chip[data-id="week"]')], ['week', [], false]);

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

await page.click('.hb[data-hb="chitas"]', { position: { x: 30, y: 30 }, force: true });
await page.waitForTimeout(300);
await check('tapping Chitas while editing opens its menu: Small / Big, and no Remove', () => [
  [...document.querySelectorAll('#hm-menu .hm-sizes button > span:last-child')].map(b => b.textContent), !!document.querySelector('#hm-menu .hm-menu-rm')], [['Small', 'Big'], false]);
await page.click('#hm-menu .hm-sizes button:first-child');
await page.evaluate(() => _hbMenuClose());
await page.waitForTimeout(300);
await page.click('.ml-tile[data-id="nachYomi"] .ml-n', { force: true });
await page.waitForTimeout(300);
await page.click('#hm-menu .hm-sizes button:last-child');
await page.evaluate(() => _hbMenuClose());
await page.waitForTimeout(300);
await check('the menus: Chitas Small; Nach Yomi Big, first among More learning; nothing opened', () => [
  document.getElementById('tab-learn').classList.contains('hm-chitas-small'),
  [...document.querySelectorAll('#more-learning .ml-tile')].map(t => t.dataset.id + (t.classList.contains('big') ? ' big' : '')),
  document.getElementById('chabad-panel')?.style.display !== 'flex'], [true, ['nachYomi big', 'dafYomi'], true]);

await page.click('.ml-tile[data-id="dafYomi"] .ml-n', { force: true });
await page.waitForTimeout(300);
await page.evaluate(() => _hbMenuClose());
await page.waitForTimeout(300);
await page.click('.ml-tile[data-id="dafYomi"] .check', { force: true });
await page.evaluate(() => _hbMenuClose());
await check('a tap on a tile (or its box) while editing opens and marks nothing', () => [document.getElementById('chabad-panel')?.style.display !== 'flex',
  !!document.querySelector('.ml-tile[data-id="dafYomi"] .check.on')], [true, false]);

await page.click('#hm-top .hm-plus');
await page.click('#hm-gallery .hm-style button:last-child');
await check('Compact (in the gallery): Chitas small, Hayom Yom one line, More learning three across', () => ['hm-chitas-small', 'hm-hy-one', 'hm-ml3'].map(c => document.getElementById('tab-learn').classList.contains(c)), [true, true, true]);
await page.evaluate(() => document.getElementById('hm-gallery')?.remove());
await page.waitForTimeout(400);

await page.click('#hm-top .hm-done');
await check('Done ends editing and leaves the new Home', () => [document.documentElement.classList.contains('hm-arr'), !!document.getElementById('hm-top'),
  document.querySelectorAll('#hb-list .hb-ctl').length + document.querySelectorAll('#hm-bank').length, order()[0]], [false, false, 0, 'hayomYom']);

const saved = await page.evaluate(() => localStorage.getItem('chitas_home_layout'));
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.evaluate(() => _syncMoreLearning());
await check('after the app opens again, Home is as arranged', () => [order(), document.getElementById('tab-learn').classList.contains('hm-ml3')],
  [JSON.parse(saved).order.filter(id => !['shabbos', 'days', 'siyum', 'year'].includes(id)), true]);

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
await check('holding a block (a finger) opens its menu, as the iPhone\'s long press: Edit Home and Remove, nothing else opened', () => [document.documentElement.classList.contains('hm-arr'),
  document.querySelector('#hm-menu .hm-menu-t')?.textContent, [...document.querySelectorAll('#hm-menu .hm-menu-row')].map(b => b.firstChild.nextSibling.textContent), document.getElementById('hb-list').classList.contains('hm-focus')],
  [false, 'More learning', ['Edit Home', 'Remove from Home'], true]);
await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 7 })));
await page.waitForTimeout(100);
await check('…letting go keeps the menu; Edit Home in it starts editing', async () => {
  const kept = !!document.getElementById('hm-menu');
  document.querySelector('#hm-menu .hm-menu-row').click();
  await new Promise(r => setTimeout(r, 200));
  return [kept, document.documentElement.classList.contains('hm-arr'), !!document.getElementById('hm-menu'), document.getElementById('hb-list').classList.contains('hm-focus')];
}, [true, true, false, false]);
await check('editing: a size button on what comes in sizes (Chitas, Hayom Yom)', () => [...document.querySelectorAll('#hb-list .hb-size')].map(b => b.closest('.hb').dataset.hb), ['chitas', 'hayomYom']);
await page.evaluate(() => closeArrangeHome());

console.log('Add-ons:');
await check('special days from 28 Dec 2026: Chof-Daled Teves (Sun 3 Jan), Yud Shvat (Mon 18 Jan), Purim in Adar II (Tue 23 Mar)', () =>
  wgNextDays(4, new Date(2026, 11, 28, 12)).map(d => [d.name, d.date.toDateString(), d.n]),
  [['Chof-Daled Teves', 'Sun Jan 03 2027', 6], ['Yud Shvat', 'Mon Jan 18 2027', 21], ['Purim', 'Tue Mar 23 2027', 85], ['Yud-Alef Nissan', 'Sun Apr 18 2027', 111]]);
await check('Siyum HaRambam on 28 Dec 2026, 3 chapters: Sefer Shoftim day 17 of 27, in 10 days (Thu 7 Jan)', () => {
  user.rambamTrack = '3';
  const s = wgSiyum(new Date(2026, 11, 28, 12));
  return [s.book, s.day, s.of, s.n, s.date.toDateString()];
}, ['Sefer Shoftim', 17, 27, 10, 'Thu Jan 07 2027']);
await check('Your year counts from Rosh Hashanah 5787 (12 Sep 2026): 108 days, 16 weeks', () => { const y = wgYear(new Date(2026, 11, 28, 12)); return [String(y.year), y.weeks.length]; }, ['5787', 16]);

await page.click('#hm-open');
for (const id of ['year', 'siyum', 'days', 'shabbos']) { await page.click('#hm-bank .hm-chip[data-id="' + id + '"]'); await page.waitForTimeout(300); }
await check('add-ons from the shelf go to the top; Shabbos and Special days side by side', () => [order().slice(0, 4),
  ['shabbos', 'days', 'siyum', 'year'].map(id => document.querySelector('.hb[data-hb="' + id + '"]').classList.contains('hb-half')), JSON.parse(localStorage.getItem('chitas_home_layout')).addons.length],
  [['shabbos', 'days', 'siyum', 'year'], [true, true, false, false], 4]);
await page.click('#hm-top .hm-done');
await page.waitForTimeout(500);
await page.click('#wg-shabbos');

await page.fill('#wg-place-q', 'Crown Heig');
await page.waitForSelector('#wg-place-list button');
await page.click('#wg-place-list button');
await page.waitForTimeout(500);
await check('Shabbos: pick your city, then the candle lighting time shows (never havdalah)', () => [document.getElementById('wg-place'), document.querySelector('#wg-shabbos .wg-big')?.textContent,
  document.getElementById('wg-shabbos').textContent.includes('Crown Heights'), document.getElementById('wg-shabbos').textContent.includes('5:26'), _isPrefKey('chitas_shabbos_place')],
  [null, '4:18PM', true, false, true]);

await check('a place saved finely before is rounded to 0.05° (not a precise location), and synced again', () => {
  localStorage.setItem('chitas_shabbos_place', JSON.stringify({ lat: 40.67, lng: -73.94, tzid: 'America/New_York', name: 'Where you are' }));
  const p = _wgPlace();
  return [p.lat, p.lng, JSON.parse(localStorage.getItem('chitas_shabbos_place')).lat];
}, [40.65, -73.95, 40.65]);
await page.click('#wg-shabbos');
await page.click('#wg-place .wg-here');
await page.waitForSelector('#wg-place-list .wg-none:not(:empty)');
await page.waitForTimeout(500);
await check('with no location allowed (the Android app asks for none), it says to type the city, and the box is still there', () => [document.querySelector('#wg-place-list .wg-none')?.textContent, !!document.getElementById('wg-place-q')],
  ['No location allowed. Type your city instead.', true]);
await page.evaluate(() => document.getElementById('wg-place')?.remove());

await check('no errors on the page', () => window.__errs || [], []);
if (pageErrors.length) { failed++; console.log('  ✗ page errors:', pageErrors); }
await browser.close(); server.close();
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll Edit Home tests passed');
