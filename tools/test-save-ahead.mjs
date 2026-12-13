/**
 * Browser test: saving the coming week for reading offline (index.html,
 * _saveAhead). When online, the next 7 days are fetched quietly and the
 * service worker keeps them, so a coming day opens with no internet.
 *
 * Above all: it must NEVER make the AI write anything. Every request it makes
 * to the routes that can call the AI (Tanya guide, Rambam split, Chumash line)
 * carries the header x-chitas-ahead: 1, and the server then only gives what's
 * already made (tested in test-api.mjs).
 *
 * Sefaria and Hebcal are stand-ins here (no internet needed). Takes about a
 * minute and a half: it pauses between days, as it does for real.
 *
 * Run:  cd tools && npm run test:ahead
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png', '.svg': 'image/svg+xml' };
const AI_ROUTES = /^\/api\/(tanya-enhance|rambam-paras|chumash-guide)$/;
const asked = [];   // our api/, as asked: { path, search, ahead }
const json = (res, code, body) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), path = decodeURIComponent(u.pathname);
  if (path.startsWith('/api/')) {
    asked.push({ path, search: u.search, ahead: req.headers['x-chitas-ahead'] || '' });
    if (path === '/api/tanya-boundary') return json(res, 200, { today: 'Tanya, Part I; Likkutei Amarim 4:1', todayUrl: 'Tanya,_Part_I;_Likkutei_Amarim.4.1',
      tomorrow: 'Tanya, Part I; Likkutei Amarim 4:3', tomorrowUrl: 'Tanya,_Part_I;_Likkutei_Amarim.4.3', isApproximate: false });
    if (path === '/api/sefaria-calendar') return json(res, 200, { calendar_items: [] });
    return json(res, 404, { error: 'nothing made yet' });
  }
  // No Chumash lines written ahead here, so the line already made is asked for
  if (path === '/data/guides/chumash.json') return json(res, 200, {});
  try { res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(await readFile(join(ROOT, path === '/' ? 'index.html' : path))); }
  catch { res.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });

let failed = 0;
const ok = (name, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', JSON.stringify(expected), '\n      got:     ', JSON.stringify(actual)); }
};

// Stand-ins for Sefaria and Hebcal (and nothing else from outside)
const outside = [];
const ctx = await browser.newContext();
await ctx.route(u => !u.href.startsWith(url), route => {
  const u = route.request().url();
  const reply = body => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  if (u.includes('hebcal.com/converter')) { outside.push(u); return reply({ hd: 20, hm: 'Kislev', hy: 5787 }); }
  if (u.includes('hebcal.com/hebcal')) { outside.push(u); return reply({ items: [{ category: 'dailyRambam3', date: '', title: 'Sales 1-3', refs: ['Mishneh Torah, Sales 1'] }] }); }
  if (u.includes('sefaria.org')) {
    outside.push(u);
    if (u.includes('/api/v3/texts/')) return reply({ versions: [{ language: 'en', text: ['A rule about sales.', 'Another rule.'] }] });
    if (u.includes('/api/texts/versions/')) return reply([]);
    return reply({ he: ['אחת', 'שתים', 'שלש', 'ארבע'], text: ['One.', 'Two.', 'Three.', 'Four.'], ref: 'x', versions: [] });
  }
  return route.abort();
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(url);
await page.evaluate(() => navigator.serviceWorker.ready);
await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });

console.log('Saving the coming week');
const days = await page.evaluate(() => Array.from({ length: 7 }, (_, k) => { const d = appNow(); d.setDate(d.getDate() + k + 1); return dateISO(d); }));
const a0 = asked.length, o0 = outside.length, t0 = Date.now();
await page.evaluate(() => _saveAhead());
const took = (Date.now() - t0) / 1000;
const ours = asked.slice(a0).filter(a => AI_ROUTES.test(a.path));
ok('it asked for the days\' guides (Tanya, Rambam split, Chumash line)', ['/api/tanya-enhance', '/api/rambam-paras', '/api/chumash-guide'].map(p => ours.some(a => a.path === p)), [true, true, true]);
ok('every one of those says "ahead" (so the server never starts the AI)', ours.filter(a => a.ahead !== '1'), []);
ok('the Tanya guide for each of the 7 days', days.map(d => ours.some(a => a.path === '/api/tanya-enhance' && a.search === '?date=' + d)), days.map(() => true));
ok('not faster than a pause between days (Sefaria limits how fast it is asked)', took > 7 * 3, true);
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('chitas_ahead')));
ok('each day is noted as saved', days.map(d => typeof saved[d]), days.map(() => 'number'));
const kept = await page.evaluate(async () => {
  const data = (await caches.keys()).find(n => n.startsWith('chitas-data-'));
  return (await (await caches.open(data)).keys()).map(r => r.url);
});
ok('the service worker kept each day\'s calendar and texts', days.map(d => { const [y, m, dd] = d.split('-').map(Number);
  return kept.some(k => k.includes('/api/sefaria-calendar?gy=' + y + '&gm=' + m + '&gd=' + dd)) && kept.some(k => k.includes('/api/tanya-boundary?date=' + d)); }), days.map(() => true));
ok('…with a sensible number of outside requests (about 20 a day at most)', outside.length - o0 <= 7 * 25, true);

console.log('Not again too soon');
const a1 = asked.length, o1 = outside.length;
await page.evaluate(() => _saveAhead());
ok('a second run within 6 hours asks for nothing', [asked.length - a1, outside.length - o1], [0, 0]);

console.log('Not in the phone apps (yet), nor on data saver');
const a2 = asked.length;
await page.evaluate(async () => {
  localStorage.removeItem('chitas_ahead');
  window.Capacitor = { isNativePlatform: () => true };
  await _saveAhead();
  delete window.Capacitor;
});
ok('in the phone app → nothing fetched', asked.length - a2, 0);

console.log('A coming day opens with no internet');
await ctx.unroute(() => true).catch(() => {});
await ctx.route(() => true, r => r.abort());
await ctx.setOffline(true);
server.closeAllConnections?.(); server.close();
const d3 = days[2];
const read = await page.evaluate(async iso => {
  const out = {};
  for (const [sid, load] of [['chumash', _loadChumashNative], ['tehillim', _loadTehillimNative], ['tanya', _loadTanyaNative], ['rambam', _loadRambamNative]]) {
    _dayTexts.delete(sid + '|' + iso);
    out[sid] = await load(null, true, iso).catch(() => false);
  }
  return out;
}, d3);
ok('Chumash, Tehillim, Tanya and Rambam all load from what was kept', read, { chumash: true, tehillim: true, tanya: true, rambam: true });
ok('no page errors', errors, []);

await browser.close();
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll save-ahead tests passed');
