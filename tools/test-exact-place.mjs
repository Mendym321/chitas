/**
 * Browser test: landing on the exact line. Your place is the first letter of
 * the first line you see, so it comes back on the same line on any screen:
 * from the laptop to the phone and back, with a bigger text size, an iPad,
 * and turning the phone on its side and back (again and again). A line counts
 * as the same when it's the first one you see, in full (lines wrap
 * differently on every screen, so the pixels never match; the letter does).
 * Chumash (Genesis 19–21 fixture) in English, Hebrew and both, offline.
 * And switching language (Hebrew, Both, English) in the middle of the text,
 * from the gear and from the switch at the top: the same words on top.
 *
 * Run:  cd tools && npm run test:exactplace
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const FIX = JSON.parse(await readFile(new URL('./fixtures/genesis-19-21.json', import.meta.url), 'utf8'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.otf': 'font/otf' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  let body;
  try { body = await readFile(join(ROOT, path === '/' ? 'index.html' : path)); } catch { return res.writeHead(404).end(); }
  res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });

let failed = 0;
const ok = (name, pass, detail) => { if (pass) console.log('  ✓', name); else { failed++; console.log('  ✗', name, '\n      got:', JSON.stringify(detail)); } };

const cloud = { places: {} };
const T0 = Date.now(), now = () => new Date(Date.parse('2026-10-28T10:00:00') + Date.now() - T0);

// A device: its own storage and screen, signed in to the same pretend account
async function device({ w, h, mobile = false, step = 3 }) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.__errors = []; page.on('pageerror', e => page.__errors.push(e.message.split('\n')[0]));
  await page.clock.install({ time: now() });
  await page.exposeFunction('__savePlaces', (uid, places, drop) => { Object.assign(cloud.places, places); drop.forEach(k => delete cloud.places[k]); });
  await page.route(u => !u.href.startsWith(url), r => {
    const u = decodeURIComponent(r.request().url()), H = { 'Access-Control-Allow-Origin': '*' };
    if (u.includes('hebcal.com')) return r.fulfill({ headers: H, json: { items: [] } });
    if (u.includes('/api/texts/versions/')) return r.fulfill({ headers: H, json: [{ language: 'en', versionTitle: 'Metsudah' }] });
    const m = u.match(/api\/texts\/(Rashi on )?Genesis (\d+)(?::(\d+)-(\d+))?\?/);
    if (!m) return r.abort();
    const [, rashi, ch, a, b] = m, t = (rashi ? FIX.rashi : FIX.torah)[ch];
    if (!t) return r.abort();
    return r.fulfill({ headers: H, json: { versionTitle: 'x', text: t.en.slice(a ? a - 1 : 0, b ? +b : undefined), he: t.he.slice(a ? a - 1 : 0, b ? +b : undefined) } });
  });
  await page.addInitScript(step => { try { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1');
    localStorage.setItem('chitas_v78', JSON.stringify({ uid: '', name: 'M', rambamTrack: '3', started: true, lastDate: '2026-10-28', done: {} }));
    localStorage.setItem('chitas_fontsize_chumash', String(step)); } } catch {}
    // Measuring: the top of the text you can see (under a floating top bar), and the letters
    window.__vt = () => { const rd = document.getElementById('native-reader'), hd = document.getElementById('reader-head');
      const t = rd.getBoundingClientRect().top, hb = hd ? hd.getBoundingClientRect().bottom : 0; return hb > t && hb < t + rd.clientHeight / 2 ? hb : t; };
    window.__nodes = () => { const w = document.createTreeWalker(document.getElementById('native-reader-content'), NodeFilter.SHOW_TEXT), o = []; let n; while ((n = w.nextNode())) o.push(n); return o; };
    window.__box = (n, i) => { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); return [...r.getClientRects()].find(b => b.height > 0) || null; };
    // The first letter you see: its number in the whole text, counting every letter
    window.__first = () => { const vt = __vt(); let g = 0;
      for (const n of __nodes()) { const s = n.data; for (let i = 0; i < s.length; i++) { if (/\s/.test(s[i])) continue; const b = __box(n, i); if (b && b.top + b.height / 2 > vt) return { g: g + i, words: s.slice(i, i + 30) }; } g += s.length; }
      return null; };
    // How many lines below the top of what you see letter g is now (0 = the first line)
    window.__lines = G => { const vt = __vt(); let g = 0;
      for (const n of __nodes()) { if (G < g + n.data.length) { const b = __box(n, G - g); return b ? +((b.top - vt) / b.height).toFixed(2) : null; } g += n.data.length; }
      return null; };
  }, step);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof schedule !== 'undefined' && schedule && schedule.chumash, null, { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => { user.uid = 'u1'; window._fb = { ...(window._fb || {}), saveUser: async () => {}, savePlaces: (uid, p, d) => window.__savePlaces(uid, p, d) }; document.getElementById('app-loader')?.remove(); });
  return page;
}
const setLang = (p, l) => p.evaluate(l => localStorage.setItem('chitas_lang_chumash', l), l);
async function open(p) {
  await p.evaluate(places => window._cloudPlacesIn(places), cloud.places);
  await p.evaluate(() => openChabadPanel('chumash'));
  await p.waitForFunction(() => document.querySelector('#native-reader-content .rd-vn'), null, { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(1200);
}
const close = async p => { await p.evaluate(() => closeChabadPanel()); await p.waitForTimeout(200); };
// Scrolls like a person, to a share of the way down
async function scrollTo(p, frac) {
  const { st, max } = await p.evaluate(() => { const r = document.getElementById('native-reader'); return { st: r.scrollTop, max: r.scrollHeight - r.clientHeight }; });
  const vp = p.viewportSize(); await p.mouse.move(vp.width / 2, vp.height / 2);
  for (let left = Math.round(frac * max - st); Math.abs(left) > 2;) { const s = Math.sign(left) * Math.min(Math.abs(left), 400); await p.mouse.wheel(0, s); left -= s; await p.waitForTimeout(25); }
  await p.waitForTimeout(600);
}
const sameLine = n => n != null && n >= -0.3 && n < 1;

const laptop = await device({ w: 1280, h: 860 });
const phone = await device({ w: 390, h: 844, mobile: true });
const bigText = await device({ w: 390, h: 844, mobile: true, step: 5 });
const ipad = await device({ w: 820, h: 1180, mobile: true });

for (const lang of ['en', 'he', 'both']) {
  console.log(`From one device to another (${lang}):`);
  for (const [from, to, label] of [[laptop, phone, 'laptop → phone'], [phone, laptop, 'phone → laptop'], [bigText, ipad, 'phone with big text → iPad'], [laptop, bigText, 'laptop → phone with big text']]) {
    for (const f of [0.25, 0.6]) {
      await setLang(from, lang); await setLang(to, lang);
      await open(from); await scrollTo(from, f);
      const first = await from.evaluate(() => __first());
      await close(from);
      await open(to);
      const lines = await to.evaluate(g => __lines(g), first.g);
      await close(to);
      ok(`${label}, ${Math.round(f * 100)}% down: the same line on top ("${first.words.slice(0, 22)}…")`, sameLine(lines), { lines });
    }
  }
}

console.log('Turning the phone on its side and back:');
for (const lang of ['en', 'both']) {
  await setLang(phone, lang);
  await phone.setViewportSize({ width: 390, height: 844 });
  await open(phone); await scrollTo(phone, 0.45);
  const first = await phone.evaluate(() => __first());
  const seen = [];
  for (let k = 0; k < 3; k++) {
    await phone.setViewportSize({ width: 844, height: 390 }); await phone.waitForTimeout(500);
    seen.push(await phone.evaluate(g => __lines(g), first.g));
    await phone.setViewportSize({ width: 390, height: 844 }); await phone.waitForTimeout(500);
    seen.push(await phone.evaluate(g => __lines(g), first.g));
  }
  ok(`${lang}: three turns there and back, the same line on top every time`, seen.every(sameLine), seen);
  // Read on sideways, then turn upright: the new place goes with you
  await phone.setViewportSize({ width: 844, height: 390 }); await phone.waitForTimeout(500);
  await scrollTo(phone, 0.7);
  const there = await phone.evaluate(() => __first());
  await phone.setViewportSize({ width: 390, height: 844 }); await phone.waitForTimeout(500);
  ok(`${lang}: read on sideways, turn upright: where you got to`, sameLine(await phone.evaluate(g => __lines(g), there.g)), there);
  await close(phone);
}

console.log('Opening on a phone on its side:');
{
  await setLang(laptop, 'en');
  await open(laptop); await scrollTo(laptop, 0.5);
  const first = await laptop.evaluate(() => __first());
  await close(laptop);
  await setLang(phone, 'en'); await phone.setViewportSize({ width: 844, height: 390 });
  await open(phone);
  const r = await phone.evaluate(g => ({ lines: __lines(g), barsAway: document.getElementById('chabad-panel').classList.contains('bars-away') }), first.g);
  ok('the same line, just under the top bar (the bars stay put while it lands)', sameLine(r.lines) && !r.barsAway, r);
  await close(phone);
  await phone.setViewportSize({ width: 390, height: 844 });
}

console.log('Resizing the window on a computer:');
{
  await setLang(laptop, 'en');
  await open(laptop); await scrollTo(laptop, 0.5);
  const first = await laptop.evaluate(() => __first());
  const seen = [];
  for (const w of [900, 1600, 1280]) { await laptop.setViewportSize({ width: w, height: 860 }); await laptop.waitForTimeout(400); seen.push(await laptop.evaluate(g => __lines(g), first.g)); }
  ok('narrower, wider and back: the same line on top', seen.every(sameLine), seen);
  await close(laptop);
}

console.log('Switching language in the middle of the text:');
// Where words are now (the nearest place they're found), in lines from the top
const wordsAt = (p, words) => p.evaluate(words => { const vt = __vt(), skip = c => /[\u0591-\u05C7\s0-9\u05BE]/.test(c);
  const need = [...words].filter(c => !skip(c)).join('').slice(0, 12), flat = [];
  __nodes().forEach(n => { for (let i = 0; i < n.data.length; i++) if (!skip(n.data[i])) flat.push([n, i]); });
  const str = flat.map(([n, i]) => n.data[i]).join(''); let best = null;
  for (let f = str.indexOf(need); f >= 0; f = str.indexOf(need, f + 1)) { const b = __box(...flat[f]); if (!b) continue; const l = (b.top - vt) / b.height; if (best == null || Math.abs(l) < Math.abs(best)) best = l; }
  return best == null ? null : +best.toFixed(2); }, words);
// The first letter you see in one language (he or en)
const firstIn = (p, S) => p.evaluate(S => { const vt = __vt(), he = s => /[\u05D0-\u05EA]/.test(s);
  for (const n of __nodes()) { if (n.data.trim().length < 4 || n.parentElement.closest('.rd-vn, .tz-seg') || he(n.data) !== (S === 'he')) continue;
    const s = n.data; for (let i = 0; i < s.length; i++) { if (/\s/.test(s[i])) continue; const b = __box(n, i); if (b && b.top + b.height / 2 > vt) return s.slice(i, i + 30); } }
  return null; }, S);
for (const [dev, label] of [[phone, 'phone'], [laptop, 'laptop']]) {
  for (const [a, b, S] of [['he', 'both', 'he'], ['both', 'he', 'he'], ['en', 'both', 'en'], ['both', 'en', 'en']]) {
    const seen = [];
    for (const [f, how] of [[0.3, 'gear'], [0.65, 'top']]) {
      await setLang(dev, a); await open(dev); await scrollTo(dev, f);
      const words = await firstIn(dev, S);
      await dev.evaluate(([l, how]) => how === 'gear' ? _setReaderLang('chumash', l) : _setChumashLang(l), [b, how]);
      await dev.waitForTimeout(600);
      const end = await dev.evaluate(() => { const r = document.getElementById('native-reader'); return r.scrollTop >= r.scrollHeight - r.clientHeight - 2; });
      seen.push(end ? 'end' : await wordsAt(dev, words));
      await close(dev);
    }
    // Into Both: the very line. Out of Both: the same line, or (the other column
    // ran shorter there, so nothing in it was beside you) its last line, just
    // above the words that were next (a few lines: a verse's end, a Rashi's)
    const most = b === 'both' ? 1 : 6;
    ok(`${label}: ${a} → ${b}, the same words on top`, seen.every(n => n === 'end' || (n != null && n >= -0.3 && n < most)), seen);
  }
}

const errs = [laptop, phone, bigText, ipad].flatMap(p => p.__errors);
ok('no errors', errs.length === 0, errs);
await browser.close(); server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll exact-place tests passed');
process.exit(failed ? 1 : 0);
