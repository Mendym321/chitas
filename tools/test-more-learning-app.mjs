/**
 * Browser test for "More learning" (beta): the Add learning sheet, the rows on
 * Today, the readers (Daf Yomi, Amud Yomi, Nach Yomi, Halacha Yomis, the week's Likkutei
 * Torah) and marking, on a fixed day: Friday 23 October 2026, 12 Cheshvan 5787,
 * the week of Lech Lecha. Sefaria is faked (the internet is blocked) and every
 * text request is recorded, so we check the app asks for the right piece.
 *
 * Run:  cd tools && npm run test:more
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
// The app's service worker would fetch Sefaria itself, out of the fake's reach
const context = await browser.newContext({ serviceWorkers: 'block' });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
await page.clock.setFixedTime(new Date('2026-10-23T10:00:00'));

// The internet is blocked, except a fake Sefaria that answers any text with
// numbered pieces (two chapters when the ref spans two)
const asked = [];
await page.route(u => !u.href.startsWith(url), r => r.abort());
await page.route(/sefaria\.org\/api\//, route => {
  const u = new URL(route.request().url());
  asked.push(decodeURIComponent(u.pathname.replace(/^\/api\/(v3\/)?texts\//, '').replace(/^\/api\//, '')) + u.search);
  if (u.pathname.startsWith('/api/links/')) {                    // one Rashi, on the 2nd line of amud beis
    const ref = decodeURIComponent(u.pathname.split('/links/')[1]);
    // as Sefaria does (since Dec 2026): with text, only one amud at a time
    if (/\d+a-\d+b$/.test(ref)) return route.fulfill({ json: { error: 'with_text=1 supports refs within one section, such as a chapter or one side of a daf.' } });
    const m = ref.match(/^(.+) (\d+)b$/);
    return route.fulfill({ json: m ? [{ collectiveTitle: { en: 'Rashi' }, anchorRef: m[1] + ' ' + m[2] + 'b:2', he: 'רש"י על ב', text: 'Rashi on b' }] : [] });
  }
  if (!u.pathname.includes('/texts/')) return route.fulfill({ json: [] });
  const ref = decodeURIComponent(u.pathname.split('/texts/')[1]);
  if (/\d+a-\d+b$/.test(ref)) {                                   // a daf: one list per amud
    if (u.pathname.startsWith('/api/v3/')) return route.fulfill({ json: { versions: [{ language: 'en', text: [['A 1', 'A 2', 'A 3'], ['B 1', 'B 2', 'B 3']] }] } });
    return route.fulfill({ json: { he: [['א 1', 'א 2', 'א 3'], ['ב 1', 'ב 2', 'ב 3']], text: [['A 1', 'A 2', 'A 3'], ['B 1', 'B 2', 'B 3']] } });
  }
  const he = n => Array.from({ length: n }, (_, i) => (i === 0 ? '<b>פתיחה של</b> ' : '') + 'טקסט ' + (i + 1));
  const en = n => Array.from({ length: n }, (_, i) => 'Text ' + (i + 1));
  const two = /\d+:\d+-\d+:\d+$/.test(ref);
  if (u.pathname.startsWith('/api/v3/')) return route.fulfill({ json: { versions: [{ language: 'en', text: en(3) }] } });
  route.fulfill({ json: two ? { he: [he(2), he(2)], text: [en(2), en(2)] } : { he: he(3), text: en(3) } });
});
await page.goto(url, { waitUntil: 'load' });

let failed = 0;
async function check(name, fn, expected, arg) {
  let actual;
  try { actual = await page.evaluate(fn, arg); } catch (e) { actual = 'THREW: ' + e.message.split('\n')[0]; }
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}
const wait = ms => new Promise(r => setTimeout(r, ms));

console.log('More learning (beta):');

await page.evaluate(() => { user.extraTracks = []; user.done = {}; user.pastDone = {}; dayOffset = 0; _syncMoreLearning(); });

// Is a track's row on Today marked learned (its circle filled)?
await page.evaluate(() => { window.__ticked = id => !!document.querySelector('#more-learning .ml-tile[data-id="' + id + '"] .check.on'); });

await check('with nothing added yet, Today has one row that says what you can add', () => {
  const box = document.getElementById('more-learning');
  return [box.style.display, box.textContent.trim(), box.querySelectorAll('.ml-r').length, !document.getElementById('extra-tracks-list')];
}, ['block', 'More learningBetaAdd Shnayim Mikra, Daf Yomi, Amud Yomi, Nach, Halacha or Likkutei Torah', 1, true]);

await check('the More learning sheet offers the six tracks, what each is, and today\'s piece, each with a switch', async () => {
  document.querySelector('#more-learning .ml-r').click();
  await new Promise(r => setTimeout(r, 300));
  return [...document.querySelectorAll('#extra-tracks-modal .ml-r')].map(r => r.querySelector('.ml-n').textContent + ' | ' + r.querySelector('.ml-p').textContent + ' | ' + r.querySelector('[role=switch]').getAttribute('aria-checked'));
}, [
  'Shnayim Mikra | The weekly parsha. Today: Parshas Lech Lecha | false',
  'Daf Yomi | A page of Gemara a day. Today: Bechoros 35 | false',
  'Amud Yomi | An amud of Gemara a day. Today: Sukkah 4a | false',
  'Nach Yomi | A chapter of Nach a day. Today: Yirmiyahu 41 | false',
  "Halacha Yomis | Kitzur Shulchan Aruch, a few se'ifim a day. Today: Siman 10:20–26 | false",
  "Likkutei Torah | The parsha's maamarim, once a week. Today: Parshas Lech Lecha · Torah Ohr | false",
]);

await check('Shnayim Mikra: the week\'s whole parsha, its seven aliyos; learned for the week; on Today on Friday only', () => {
  const p = _shnayimMikraPiece('2026-12-08');
  const r = [p.label, p.aliyot.length, p.aliyot[0].ref, p.aliyot[6].ref, _torahRange('Genesis 43:30-44:17'), WEEKLY_TRACKS.includes('shnayimMikra'), _scrollKey('extra_shnayimMikra', '2026-12-07') === _scrollKey('extra_shnayimMikra', '2026-12-11')];
  return r;
}, ['Parshas Miketz', 7, 'Genesis 41:1-41:14', 'Genesis 43:30-44:17', { book: 'Genesis', from: [43, 30], to: [44, 17] }, true, true]);

await check('Shnayim Mikra on Today: on a Friday (until it\'s learned that week), not on other days', () => {
  const keep = [user.extraTracks, user.pastDone, user.done];
  user.extraTracks = ['shnayimMikra']; localStorage.setItem('chitas_smk_friday', 'on');
  const fri = dateISO(appNow()), thu = (() => { const d = appNow(); d.setDate(d.getDate() - 1); return dateISO(d); })();
  const show = () => { _renderShnayimCard(); return document.getElementById('smk-card').style.display; };
  const r = [new Date(fri + 'T12:00:00').getDay(), show()];
  user.pastDone = { ...(user.pastDone || {}), [thu]: { shnayimMikra: true } };   // learned earlier in the week: no card
  r.push(show());
  user.extraTracks = []; r.push(show());                                         // not added: no card
  user.extraTracks = ['shnayimMikra']; user.pastDone = keep[1]; localStorage.setItem('chitas_smk_friday', 'off'); r.push(show());   // said no to Fridays: no card
  localStorage.removeItem('chitas_smk_friday');
  [user.extraTracks, user.pastDone, user.done] = keep;
  return r;
}, [5, 'block', 'none', 'none', 'none']);

await check('turning on Shnayim Mikra asks about Fridays on Today, then keeps it as a switch', async () => {
  const keep = user.extraTracks; user.extraTracks = []; localStorage.removeItem('chitas_smk_friday');
  _openExtraTracksMenu(); await new Promise(r => setTimeout(r, 100));
  const before = document.getElementById('ml-smk-fri').textContent;
  _toggleExtraTrack('shnayimMikra');
  const ask = document.querySelector('#ml-smk-fri .ml-ask .ml-n')?.textContent;
  document.querySelector('#ml-smk-fri .ml-ask-b .tz-opt').click();
  const after = [localStorage.getItem('chitas_smk_friday'), document.querySelector('#ml-smk-fri [role=switch]')?.getAttribute('aria-checked')];
  user.extraTracks = keep; localStorage.removeItem('chitas_smk_friday');
  _openExtraTracksMenu(); await new Promise(r => setTimeout(r, 100));   // (the sheet stays open for the next check)
  return [before, ask, after];
}, ['', 'Show on Fridays?', ['on', 'true']]);

await check('Shnayim Mikra haftoros: the parsha\'s own, then a special Shabbos\'s; Rosh Chodesh on Shabbos and Sunday adds Machar Chodesh', async () => {
  const realFetch = window.fetch;
  const ley = { };
  window.fetch = async (u) => {
    u = String(u);
    if (u.includes('hebcal.com/leyning')) return { ok: true, json: async () => ({ items: [ley.item] }) };
    if (u.includes('/data/haftaros.json')) return { ok: true, json: async () => ({ Miketz: ['I Kings 3:15-4:1'], Noach: ['Isaiah 54:1-54:10'] }) };
    if (u.includes('sefaria.org/api/texts/')) { const ref = decodeURIComponent(u.split('/api/texts/')[1].split('?')[0]); return { ok: true, json: async () => ({ heRef: 'he:' + ref, he: ['א', 'ב'] }) }; }
    return realFetch(u);
  };
  _haftData = null;
  const run = async item => { ley.item = { date: '2026-12-12', type: 'shabbat', ...item }; return (await _shnayimHaftoros('2026-12-08')).map(h => h.label + ' | ' + h.note); };
  const r = [
    await run({ name: { en: 'Miketz' }, hdate: '2 Tevet 5787', haft: { k: 'I Kings', b: '7:40', e: '7:50' }, reason: { haftara: 'Chanukah Day 8 (on Shabbat)' } }),
    await run({ name: { en: 'Noach' }, hdate: '30 Cheshvan 5787', haft: { k: 'Isaiah', b: '66:1', e: '66:24' }, reason: { haftara: 'Shabbat Rosh Chodesh' } }),
    await run({ name: { en: 'Noach' }, hdate: '3 Cheshvan 5787', haft: { k: 'Isaiah', b: '54:1', e: '55:5' }, seph: { k: 'Isaiah', b: '54:1', e: '54:10' } }),
  ];
  window.fetch = realFetch; _haftData = null;
  return r;
}, [
  ['he:I Kings 3:15-4:1 | ', 'he:I Kings 7:40-7:50 | Shabbos Chanukah'],
  ['he:Isaiah 54:1-54:10 | ', 'he:Isaiah 66:1-66:24 | Shabbos Rosh Chodesh', 'he:I Samuel 20:18-20:42 | Machar Chodesh'],
  ['he:Isaiah 54:1-54:10 | '],
]);

await check('a switch turns a track on (and off)', () => {
  ['dafYomi', 'nachYomi', 'kitzur', 'likkuteiTorah', 'nachYomi', 'nachYomi'].forEach(id => document.getElementById('ml-add-' + id).click());
  return [user.extraTracks, document.getElementById('ml-add-dafYomi').getAttribute('aria-checked')];
}, [['dafYomi', 'kitzur', 'likkuteiTorah', 'nachYomi'], 'true']);

await check('Today: a small tile for each, in its colour, with its name and today\'s piece (no network needed), and Edit', async () => {
  _closeExtraMenu();
  user.extraTracks = ['dafYomi', 'nachYomi', 'kitzur', 'likkuteiTorah']; _renderExtraTrackCards(_viewedISO(), true);
  await new Promise(r => setTimeout(r, 300));
  const box = document.getElementById('more-learning');
  return [[...box.querySelectorAll('.ml-tile')].map(r => r.querySelector('.ml-n').textContent + ' | ' + r.querySelector('.ml-p').textContent),
    getComputedStyle(box.querySelector('.ml-tile[data-id=kitzur] .ml-tile-bar')).backgroundColor, box.querySelector('.ml-label button').textContent];
}, [['Daf Yomi | Bechoros 35', 'Nach Yomi | Yirmiyahu 41', 'Halacha Yomis | Siman 10:20–26', 'Likkutei Torah | Lech Lecha'], 'rgb(47, 127, 134)', 'Edit']);

await check('a tile opens its reader', async () => {
  document.querySelector('#more-learning .ml-tile[data-id=nachYomi]').click();
  await new Promise(r => setTimeout(r, 300));
  const r = document.getElementById('chabad-panel-title').textContent;
  closeChabadPanel();
  return r;
}, 'Nach Yomi');
await check('the box in a tile\'s corner marks it learned, without opening it, and unmarks it', async () => {
  document.querySelector('#more-learning .ml-tile[data-id=kitzur] .check').click();
  await new Promise(r => setTimeout(r, 300));
  const r = [__ticked('kitzur'), document.querySelector('#more-learning .ml-tile[data-id=kitzur]').classList.contains('done'), document.getElementById('chabad-panel').style.display === 'flex'];
  document.querySelector('#more-learning .ml-tile[data-id=kitzur] .check').click();
  await new Promise(r => setTimeout(r, 300));
  return r.concat(__ticked('kitzur'));
}, [true, true, false, false]);
await check('someone who had added a reader that was taken out (Likkutei Sichos, Sha\'ar HaBitachon, Mishnah Yomi): it isn\'t shown, and opening it does nothing', async () => {
  const before = user.extraTracks.slice();
  user.extraTracks = before.concat(['likkuteiSichos', 'shaarHaBitachon', 'mishnahYomi']);
  _renderExtraTrackCards(_viewedISO(), true);
  const tiles = [...document.querySelectorAll('#more-learning .ml-tile')].map(t => t.dataset.id);
  await openExtraReader('likkuteiSichos');
  const opened = document.getElementById('chabad-panel').style.display === 'flex';
  user.extraTracks = before; _renderExtraTrackCards(_viewedISO(), true);
  return [tiles.some(id => ['likkuteiSichos', 'shaarHaBitachon', 'mishnahYomi'].includes(id)), opened];
}, [false, false]);
await check('the reader\'s menu: Hayom Yom (it\'s on Today for everyone), then the day\'s More learning, the one you\'re in marked, its piece', async () => {
  await openExtraReader('nachYomi'); await new Promise(r => setTimeout(r, 200));
  document.getElementById('reader-menu-btn').click();
  await new Promise(r => setTimeout(r, 300));
  const m = document.getElementById('reader-menu');
  return [!!m, [...m.querySelectorAll('.rm-row')].map(r => r.querySelector('.rm-n').textContent + ' | ' + r.querySelector('.rm-p').textContent + (r.classList.contains('rm-cur') ? ' | now' : '')),
    m.querySelector('[role=dialog]').getAttribute('aria-modal')];
}, [true, ['Hayom Yom | 12 Cheshvan', 'Daf Yomi | Bechoros 35', 'Nach Yomi | Yirmiyahu 41 | now', 'Halacha Yomis | Siman 10:20–26', 'Likkutei Torah | Lech Lecha'], 'true']);

await check('in the menu, Hayom Yom comes right after the four, before the More learning heading', () => {
  const items = [...document.querySelectorAll('#reader-menu .rm-list > *')].map(e => e.classList.contains('rm-label') ? '[' + e.textContent.replace(/ ·.*/, '') + ']' : e.querySelector('.rm-n').textContent);
  const hy = items.indexOf('Hayom Yom'), lastChitas = Math.max(-1, ...['Chumash', 'Tehillim', 'Tanya', 'Rambam'].map(n => items.indexOf(n)));
  return [hy > lastChitas, items[hy + 1]];
}, [true, '[More learning]']);
await check('picking another in the menu opens it, and the menu closes', async () => {
  document.querySelector('#reader-menu .rm-row[onclick*="dafYomi"]').click();
  await new Promise(r => setTimeout(r, 400));
  return [document.getElementById('chabad-panel-title').textContent, !document.getElementById('reader-menu'), _rv.sid];
}, ['Daf Yomi', true, 'extra_dafYomi']);
await check('the menus list Sotah during the Omer (as Today does), with its daf, and not outside it', () => {
  const d = new Date(2027, 2, 1, 12);
  while (!sotahDaf(omerDay(d))) d.setDate(d.getDate() + 1);
  const out = new Date(2027, 7, 1, 12);
  return [_menuDaily(d), _menuPiece('sotah', d), _menuDaily(out)];
}, [['hayomYom', 'sotah'], 'Daf 2', ['hayomYom']]);

await check('Home in the menu closes the reader, even from inside a maamar', async () => {
  await openExtraReader('likkuteiTorah'); await new Promise(r => setTimeout(r, 200)); await _ltOpen(1);
  openReaderMenu(); await new Promise(r => setTimeout(r, 300));
  document.querySelector('#reader-menu .rm-home').click();
  await new Promise(r => setTimeout(r, 300));
  return [document.getElementById('chabad-panel').style.display, !document.getElementById('reader-menu'), _rv.sid];
}, ['none', true, null]);

await check('Escape (or tapping outside) closes the menu and leaves the text open', async () => {
  await openExtraReader('kitzur'); await new Promise(r => setTimeout(r, 200));
  openReaderMenu(); await new Promise(r => setTimeout(r, 100));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await new Promise(r => setTimeout(r, 300));
  openReaderMenu(); await new Promise(r => setTimeout(r, 100));
  document.querySelector('#reader-menu .rm-shade').click();
  await new Promise(r => setTimeout(r, 300));
  const r = [!document.getElementById('reader-menu'), document.getElementById('chabad-panel').style.display !== 'none'];
  closeChabadPanel();
  return r;
}, [true, true]);
if (asked.some(a => a.startsWith('calendars'))) { failed++; console.log('  ✗ a row asked Sefaria\'s calendar:', asked); }
else console.log('  ✓ no row asked Sefaria\'s calendar');

asked.length = 0;
await check('Nach Yomi opens the day\'s chapter, in Koren, with verse numbers', async () => {
  await openExtraReader('nachYomi');
  return [document.getElementById('chabad-panel-sub').textContent,
          document.querySelector('#native-reader-content .seg-n')?.textContent,
          document.getElementById('native-reader-content').textContent.includes('טקסט 1')];
}, ['Yirmiyahu 41', '1', true]);
if (!asked.some(a => a.startsWith('Jeremiah 41') && a.includes('Koren'))) { failed++; console.log('  ✗ Nach asked for', asked); }

asked.length = 0;
await check('Halacha Yomis opens Kitzur 10:20–26, numbered from seif 20', async () => {
  closeChabadPanel();
  await openExtraReader('kitzur');
  return [document.getElementById('chabad-panel-sub').textContent, document.querySelector('#native-reader-content .seg-n')?.textContent];
}, ['Siman 10:20–26', '20']);
if (!asked.some(a => a.startsWith('Kitzur Shulchan Arukh 10:20-26'))) { failed++; console.log('  ✗ Kitzur asked for', asked); }

asked.length = 0;
await check('Daf Yomi opens both sides of Bechoros 35', async () => {
  closeChabadPanel();
  await openExtraReader('dafYomi');
  return [document.getElementById('chabad-panel-sub').textContent, document.getElementById('native-reader-content').textContent.includes('Talmud Bavli')];
}, ['Bechoros 35', true]);
if (!asked.some(a => a.startsWith('Bekhorot 35a-35b'))) { failed++; console.log('  ✗ Daf asked for', asked); }

asked.length = 0;
await check('Amud Yomi opens the one amud, Sukkah 4a, in the Gemara reader, headed "דף ד ע״א"', async () => {
  closeChabadPanel();
  await openExtraReader('amudYomi');
  const r = [document.getElementById('chabad-panel-title').textContent, document.getElementById('chabad-panel-sub').textContent,
    document.querySelector('#native-reader-content .g-head p')?.textContent.endsWith('דף ד ע״א'), _rv.sid];
  closeChabadPanel(); await openExtraReader('dafYomi');
  return r;
}, ['Amud Yomi', 'Sukkah 4a', true, 'extra_amudYomi']);
if (!asked.some(a => a.startsWith('Sukkah 4a')) || asked.some(a => a.startsWith('Sukkah 4a-'))) { failed++; console.log('  ✗ Amud asked for', asked); }

await check('Rashi on amud beis sits beside amud beis (not amud aleph)', () =>
  [_dafData.allHe.length, _dafData.rashiHe.indexOf('רש"י על ב'), _dafData.allHe[4]], [6, 4, 'ב 2']);

await check('Rashi with English: two columns; without English: all the way across', () => {
  localStorage.setItem('chitas_lang_extra_dafYomi', 'both'); localStorage.setItem('chitas_daf_commentary', 'rashi');
  _rerenderDaf();
  const grid = () => [...document.querySelectorAll('#native-reader-content div')].filter(d => d.textContent.startsWith('רש"י') && d.querySelector('div[style*="grid"]')).length;
  const withEn = grid();
  _dafData.rashiEn = _dafData.rashiEn.map(() => ''); _rerenderDaf();
  const withoutEn = grid();
  const full = [...document.querySelectorAll('#native-reader-content p')].some(p => p.textContent === 'רש"י על ב' && p.style.width === '100%');
  localStorage.removeItem('chitas_daf_commentary');
  return [withEn, withoutEn, full];
}, [1, 0, true]);

await check('the Gemara\'s English looks like every other reader\'s (same font and size as Nach)', async () => {
  const enStyle = () => { const p = [...document.querySelectorAll('#native-reader-content p')].find(e => /^(A|Text) \d/.test(e.textContent.replace(/^\d+\s*/, '')));
    const c = p && getComputedStyle(p); return c && [c.fontFamily.split(',')[0], c.fontSize, c.lineHeight]; };
  localStorage.setItem('chitas_lang_extra_dafYomi', 'both'); _rerenderDaf();
  const daf = enStyle();
  closeChabadPanel(); localStorage.setItem('chitas_lang_extra_nachYomi', 'both');
  await openExtraReader('nachYomi');
  const nach = enStyle();
  closeChabadPanel(); await openExtraReader('dafYomi');
  return [daf, daf && daf[0] === nach[0] && daf[1] === nach[1] && daf[2] === nach[2]];
}, [['"Crimson Pro"', '19.2px', '34.944px'], true]);

await check('Nach in Vilna like Chumash (21px), Halacha in Vilna like Rambam (19px)', async () => {
  const heStyle = () => { const p = [...document.querySelectorAll('#native-reader-content p')].find(e => e.textContent.includes('טקסט'));
    const c = getComputedStyle(p); return [c.fontFamily.split(',')[0], c.fontSize]; };
  closeChabadPanel(); await openExtraReader('nachYomi'); const nach = heStyle();
  closeChabadPanel(); await openExtraReader('kitzur'); const kitzur = heStyle();
  closeChabadPanel(); await openExtraReader('dafYomi');
  return [nach, kitzur];
  // at the default text size (1.28 of the base sizes)
}, [['Vilna', '26.88px'], ['Vilna', '24.32px']]);

await check('the daf heads like a page of Shas, with each amud marked', () =>
  [_dafData.head.startsWith('דף לה') || _dafData.head.includes('דף לה'), [...document.querySelectorAll('.g-amud')].map(e => e.textContent)], [true, ['דף לה ע״א', 'דף לה ע״ב']]);

await check('tapping a line opens its Rashi under it (and only its), tapping again closes it', () => {
  localStorage.setItem('chitas_lang_extra_dafYomi', 'he'); localStorage.removeItem('chitas_daf_commentary');
  _rerenderDaf();
  const chips = document.querySelectorAll('.g-chips').length;
  _dafTap(4);
  const opened = [...document.querySelectorAll('#native-reader-content .g-seg')].filter(d => d.textContent.includes('רש"י על ב')).length;
  _dafTap(4);
  const closed = document.getElementById('native-reader-content').textContent.includes('רש"י על ב');
  return [chips, opened, closed];
}, [1, 1, false]);

asked.length = 0;
await check('Me\'ilah 22 (in March): the Gemara, then Kinnim\'s first perek under its own heading', async () => {
  closeChabadPanel();
  dayOffset = Math.round((Date.parse('2027-03-12T12:00:00') - Date.parse('2026-10-23T12:00:00')) / 864e5);
  await openExtraReader('dafYomi');
  const c = document.getElementById('native-reader-content').textContent;
  const r = [document.getElementById('chabad-panel-sub').textContent, c.includes('Talmud Bavli and Mishnah'), c.includes('Mishnah Kinnim'), c.includes('all of its first perek')];
  closeChabadPanel(); dayOffset = 0;
  return r;
}, ["Me'ilah 22", true, true, true]);
if (!asked.some(a => a.startsWith('Meilah 22a?')) || !asked.some(a => a.startsWith('Mishnah Kinnim 1:1-4'))) { failed++; console.log('  ✗ Me\'ilah 22 asked for', asked); }

await check('ticking Halacha Yomis marks it, says so, and leaves the day\'s four rings alone', async () => {
  closeChabadPanel();
  _toggleTrack('kitzur');
  await new Promise(r => setTimeout(r, 50));
  return [user.done.kitzur, document.getElementById('toast').textContent, sectionsDone(user.done),
          __ticked('kitzur')];
}, [true, 'Nice! Halacha Yomis done.', 0, true]);

await check('ticking it again unmarks it', () => { _toggleTrack('kitzur'); return [!!user.done.kitzur, __ticked('kitzur')]; }, [false, false]);

asked.length = 0;
await check('Likkutei Torah opens the week\'s maamarim: Torah Ohr on Lech Lecha', async () => {
  await openExtraReader('likkuteiTorah');
  return [document.getElementById('chabad-panel-sub').textContent, document.querySelectorAll('.lt-m').length,
          document.querySelectorAll('.lt-m-t')[1].textContent, document.querySelector('.lt-m-d').textContent, document.querySelector('.tz-ch')?.textContent, document.querySelectorAll('.lt-ring').length];
}, ['Parshas Lech Lecha', 6, 'אנכי מגן לך', '15 min', 'פרשת לך לך', 0]);
if (asked.length) { failed++; console.log('  ✗ the list should need no network:', asked); }

await check('tapping a maamar opens it like the printed sefer (title, drop-cap first word, opening words, Heilig), with a way back', async () => {
  await _ltOpen(1);
  const c = document.getElementById('native-reader-content');
  return [c.querySelector('.lt-title')?.textContent.startsWith('פרשת') && c.querySelector('.lt-body .lt-drop')?.textContent === 'פתיחה' && getComputedStyle(c.querySelector('.lt-drop')).float === 'right' && c.querySelector('.lt-body .lt-open')?.textContent === 'של' && !c.querySelector('.lt-body b') && getComputedStyle(c.querySelector('.lt-open')).fontWeight === '400' ? 'אנכי מגן לך' : c.innerHTML.slice(0, 300), !!c.querySelector('.lt-back'), getComputedStyle(c.querySelector('.lt-body')).fontFamily.startsWith('DachHeilig')];
}, ['אנכי מגן לך', true, true]);
if (!asked.some(a => a.startsWith('Torah Ohr, Lech Lecha 2'))) { failed++; console.log('  ✗ the maamar asked for', asked); }

await check('the gear: Paragraphs (Classic: one only at a bold opening word / In parts)', async () => {
  const fake = '<b>פתיחה של</b> טקסט 1';
  const joined = _ltJoin([_ltHtml(fake), _ltHtml('טקסט 2'), _ltHtml('<b>והנה</b> טקסט 3')]).length;
  openReaderSettings(); await new Promise(r => setTimeout(r, 100));
  const lbls = [...document.querySelectorAll('#rs-section-opts .lbl')].map(x => x.textContent);
  closeReaderSettings();
  return [joined, lbls.includes('Paragraphs')];
}, [2, true]);
await check('the Sources chip (as Guide, Rashi) turned off gives the classic page (tags hidden, printed sources plain), and is kept', async () => {
  const d = document.createElement('div'); d.id = 'srctest';
  d.innerHTML = 'מלה <span class="ts-tags lt-tags">(<span class="ts-src" data-ref="Psalms 84:12">תהלים</span>)</span> <span class="ts-src" id="srcin" data-ref="Genesis 1:1">(Bereishis 1:1)</span> <button class="ts-if-off">1</button>';
  document.body.appendChild(d);
  const st = () => [getComputedStyle(d.querySelector('.lt-tags')).display, getComputedStyle(d.querySelector('#srcin')).pointerEvents, getComputedStyle(d.querySelector('.ts-if-off')).display];
  d.insertAdjacentHTML('beforeend', _srcChip());
  const on = st(); d.querySelector('.src-chip').click(); const off = st(); const kept = localStorage.getItem('chitas_sources'), chip = d.querySelector('.src-chip').classList.contains('on'); _setSources('on');
  d.remove();
  return [on, off, kept, chip, localStorage.getItem('chitas_sources')];
}, [['inline', 'auto', 'none'], ['none', 'none', 'inline-block'], 'off', false, null]);
await check('back goes to the list', () => { _ltBack(); return document.querySelectorAll('.lt-m').length; }, 6);
await check('a maamar\'s sources (Kehot\'s, as Sefaria has them) are small tags right after its words', async () => {
  const src = await _ltSources('Torah Ohr, Lech Lecha 2');
  const p3 = '<b>והנה</b> נודע כי מגן נק\' דבר המכסה. והנה כתיב כי שמש ומגן ה\' אלקים שכמו שהשמש. וזהו לעתיד לבא הקב"ה מוציא חמה מנרתקה וצדיקים מתהנים בה.';
  const d = document.createElement('div'); d.innerHTML = _ltSrcMark(_ltHtml(p3), src, 3);
  const tags = [...d.querySelectorAll('.lt-tags')].map(t => [t.previousSibling?.textContent.trim().split(' ').slice(-2).join(' '), [...t.querySelectorAll('.ts-src')].map(x => x.dataset.ref)]);
  // (words ending in an apostrophe, shown as &#39;: the tag after the whole mark, not inside it — Shemos 49b)
  const apos = _ltSrcMark(_ltHtml("וכמארז\"ל מוטב דלידייני' כו':"), { p: [[1, "מוטב דלידייני'", [['Chagigah 15b', 'חגיגה טו, ב']]]] }, 1);
  return [tags, _ltSrcMark('אחר', src, 3), /דלידייני&#39;<span class="ts-tags lt-tags"> \(/.test(apos)];
}, [[['שמש ומגן', ['Psalms 84:12']], ['לבא הקב"ה', ['Nedarim 8b', 'Avodah Zarah 3b', 'Zohar, Vayikra 42:286-290']]], 'אחר', true]);

await check('the list shows how far you got in every maamar, says which one you were in last, and learned when read to the end', async () => {
  const view = document.getElementById('native-reader').clientHeight, key = n => 'scroll_extra_likkuteiTorah:Torah Ohr, Lech Lecha ' + n + '_2026-10-24';
  localStorage.setItem(key(1), JSON.stringify({ y: view, h: view * 5, t: 2 }));        // 40%, the last one you were in
  localStorage.setItem(key(4), JSON.stringify({ y: view, h: view * 4, t: 1 }));        // 50%, earlier
  localStorage.setItem(key(2), JSON.stringify({ y: view * 2, h: view * 3, t: 3 }));    // to the end
  _ltShowList();
  const r = [document.querySelector('.lt-head').textContent, [...document.querySelectorAll('.lt-m .lt-m-d')].map(e => e.textContent),
    [...document.querySelectorAll('.lt-m')].map(b => b.className.replace('lt-m', '').trim())];
  [1, 2, 4].forEach(n => localStorage.removeItem(key(n)));
  _ltShowList();
  r.push(document.querySelectorAll('.lt-m.last').length, document.querySelector('.lt-head').textContent);
  return r;
}, ['6 maamarim · 1 of 6 learned',
    ['Last read: 40% · 9 min left', 'Learned', '10 min', '50% · 8 min left', '5 min', '5 min'],
    ['going last', 'done', '', 'going', '', ''], 0, '6 maamarim · learn one or more this week']);

await check('the header is the track\'s one name, Likkutei Torah, also on Bereishis and Shemos', () => document.getElementById('chabad-panel-title').textContent, 'Likkutei Torah');

await check('X in a maamar goes back to the week\'s maamarim; X there closes the reader', async () => {
  await _ltOpen(2);
  closeChabadPanel();
  const r = [document.querySelectorAll('.lt-m').length, document.getElementById('chabad-panel').style.display !== 'none'];
  closeChabadPanel();
  r.push(document.getElementById('chabad-panel').style.display !== 'none');
  await openExtraReader('likkuteiTorah');
  return r;
}, [6, true, false]);

await check('your place in a maamar is kept for the whole week (by its Shabbos)', async () => {
  await _ltOpen(1);
  return [_rv.sid, _rv.iso];
}, ['extra_likkuteiTorah:Torah Ohr, Lech Lecha 2', '2026-10-24']);

await check('Likkutei Torah marked on Wednesday counts for the week, here on Friday', async () => {
  closeChabadPanel();
  dayOffset = -2; _toggleTrack('likkuteiTorah');                 // Wednesday
  dayOffset = 0; _renderExtraTrackCards(_viewedISO(), true);     // back to Friday
  return [user.pastDone['2026-10-21']?.likkuteiTorah, !!user.done.likkuteiTorah,
          __ticked('likkuteiTorah')];
}, [true, false, true]);

await check('and the reader says it\'s learned this week', async () => {
  await openExtraReader('likkuteiTorah');
  return [document.getElementById('chabad-mark-btn').dataset.state, document.getElementById('chabad-mark-label').textContent];
}, ['done', 'Learned this week']);

await check('unticking it on Friday removes Wednesday\'s mark', () => {
  closeChabadPanel();
  _toggleTrack('likkuteiTorah');
  return [!!user.pastDone['2026-10-21']?.likkuteiTorah, __ticked('likkuteiTorah')];
}, [false, false]);

await check('next week is a new week: Vayera', async () => {
  dayOffset = 2;
  const p = await _trackPiece('likkuteiTorah', _viewedISO());
  dayOffset = 0;
  return [p.parsha, p.books];
}, ['Vayera', 'Torah Ohr']);

// Hebcal's date converter, faked from the computer's own Hebrew calendar
await page.route(/hebcal\.com\/converter/, route => {
  const q = new URL(route.request().url()).searchParams;
  const d = new Date(+q.get('gy'), +q.get('gm') - 1, +q.get('gd'), 12);
  const parts = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long' }).formatToParts(d);
  const m = parts.find(p => p.type === 'month').value;
  route.fulfill({ json: { hd: +parts.find(p => p.type === 'day').value, hm: { Heshvan: 'Cheshvan', Tishri: 'Tishrei' }[m] || m }, headers: { 'Access-Control-Allow-Origin': '*' } });
});

await check('Hayom Yom on Today follows the day you look at (yesterday: 11 Cheshvan)', async () => {
  user.extraTracks = ['hayomYom', 'dafYomi', 'likkuteiTorah'];
  const el = document.getElementById('thought');
  dayOffset = -1; await _renderThought();
  const r = [el.style.display, el.querySelector('.thought-k')?.textContent];
  dayOffset = 0; await _renderThought();
  return r.concat(el.querySelector('.thought-k')?.textContent);
}, ['block', 'Hayom Yom · 11 Cheshvan', 'Hayom Yom · 12 Cheshvan']);

await check('Hayom Yom\'s reader has the day bar, and the day before shows that day', async () => {
  await openExtraReader('hayomYom');
  const bar = document.getElementById('reader-daybar').style.display;
  _readerGoDay(-1); await new Promise(r => setTimeout(r, 1200));
  const r = [bar, document.getElementById('chabad-panel-title').textContent, document.getElementById('chabad-panel-sub').textContent, document.getElementById('rd-label').textContent.startsWith('Today')];
  _readerGoDay(1); await new Promise(r => setTimeout(r, 1200));
  return r.concat(document.getElementById('chabad-panel-sub').textContent);
}, ['flex', 'Hayom Yom', '11 Cheshvan', false, '12 Cheshvan']);

await check('Hayom Yom reads like the printed page: the day\'s line (the book\'s own weekday and year, 5704), the Hebrew in Heilig, no bracketed additions', async () => {
  window._hayomYomLang = 'he'; await openExtraReader('hayomYom'); await new Promise(r => setTimeout(r, 800));
  const head = document.querySelector('#native-reader-content .hy-head')?.textContent || '';
  const he = [...document.querySelectorAll('#native-reader-content .hy-he')];
  const r = [/יום רביעי/.test(head), /י״ב חשון/.test(head), /ה׳תש״ד/.test(head), he.length > 0, he.every(p => !p.textContent.includes('[')), getComputedStyle(he[0]).fontFamily.includes('DachHeilig')];
  window._hayomYomLang = null; closeChabadPanel();
  return r;
}, [true, true, true, true, true, true]);

const wasSize = page.viewportSize(); await page.setViewportSize({ width: 390, height: 844 });   // a phone
await check('Hayom Yom in Both: side by side on a phone too, English left and Hebrew right, as in every reader', async () => {
  window._hayomYomLang = 'both'; await openExtraReader('hayomYom'); await new Promise(r => setTimeout(r, 800));
  const pair = document.querySelector('#native-reader-content .hy-pair');
  const he = pair?.querySelector('.hy-he'), en = pair?.querySelector('.hy-en');
  const r = pair ? [getComputedStyle(pair).display, window.innerWidth < 700, Math.round(en.getBoundingClientRect().left) < Math.round(he.getBoundingClientRect().left), Math.abs(en.getBoundingClientRect().top - he.getBoundingClientRect().top) < 4] : null;
  window._hayomYomLang = null; closeChabadPanel();
  return r;
}, ['grid', true, true, true]);
await check('Hayom Yom\'s own brackets are tappable sources (14 Cheshvan: Tehillim 37:23, Bereishis 18:19)', async () => {
  window._hayomYomLang = 'en'; await openExtraReader('hayomYom');
  _readerGoDay(2); await new Promise(r => setTimeout(r, 1500));
  const r = [...document.querySelectorAll('#native-reader-content .hy-en .ts-src')].map(e => [e.textContent, e.dataset.ref]);
  _readerGoDay(-2); await new Promise(r => setTimeout(r, 800));
  window._hayomYomLang = null; closeChabadPanel();
  return r.sort();
}, [['Bereishis 18:19', 'Genesis 18:19'], ['Tehillim 37:23', 'Psalms 37:23']]);
await check('Hayom Yom quotes that print no source get one, checked (20 Cheshvan: Tehillim 60:6, after the Hebrew\'s words and the English\'s)', async () => {
  window._hayomYomLang = 'both'; await openExtraReader('hayomYom');
  _readerGoDay(8); await new Promise(r => setTimeout(r, 1500));
  const t = s => [s?.textContent, s?.dataset.ref, (s?.previousSibling?.previousSibling?.textContent || '').trim().slice(-8)];   // (before the tag's space)
  const he = [...document.querySelectorAll('#native-reader-content .hy-he .ts-tag')], en = [...document.querySelectorAll('#native-reader-content .hy-en .ts-tag')];
  const r = [he.length, t(he[0]), en.length, t(en[0])];
  _readerGoDay(-8); await new Promise(r => setTimeout(r, 800));
  window._hayomYomLang = null; closeChabadPanel();
  return r;
}, [1, ['(תהלים ס, ו)', 'Psalms 60:6', 'קושט סלה'], 1, ['(Tehillim 60:6)', 'Psalms 60:6', 'et Selah']]);
await page.setViewportSize(wasSize || { width: 1280, height: 720 });

await check('a text that doesn\'t load says why, and Try again opens it again', async () => {
  const real = window._loadDailyText;
  window._loadDailyText = async () => { throw new Error('no answer'); };
  await openExtraReader('nachYomi'); await new Promise(r => setTimeout(r, 200));
  const box = document.querySelector('#native-reader-content .rd-fail');
  const r = [!!box, /Sefaria|offline/.test(box?.textContent || ''), box?.querySelector('button')?.textContent];
  window._loadDailyText = real;
  box?.querySelector('button')?.click(); await new Promise(r2 => setTimeout(r2, 600));
  r.push(!document.querySelector('#native-reader-content .rd-fail'));
  closeChabadPanel();
  return r;
}, [true, true, 'Try again', true]);
await check('while a text loads, it says which one', async () => {
  const p = openExtraReader('kitzur');
  const t = document.getElementById('native-reader-loading-t').textContent;
  await p; closeChabadPanel();
  return t;
}, 'Opening Halacha Yomis…');

await check('Daf Yomi too: the day before is the daf before', async () => {
  closeChabadPanel();
  await openExtraReader('dafYomi');
  const before = document.getElementById('chabad-panel-sub').textContent;
  _readerGoDay(-1); await new Promise(r => setTimeout(r, 1200));
  const after = document.getElementById('chabad-panel-sub').textContent;
  _readerGoDay(1); await new Promise(r => setTimeout(r, 1200));
  closeChabadPanel();
  return [before, after];
}, ['Bechoros 35', 'Bechoros 34']);

await check('the week\'s Likkutei Torah has no day bar, and a swipe doesn\'t change the day', async () => {
  await openExtraReader('likkuteiTorah');
  const bar = document.getElementById('reader-daybar').style.display;
  _readerGoDay(-1); await new Promise(r => setTimeout(r, 600));
  const off = dayOffset; closeChabadPanel(); closeChabadPanel();
  return [bar, off];
}, ['none', 0]);

await check('more than 7 days back is read only', async () => {
  dayOffset = -9;
  _toggleTrack('nachYomi');
  const t = document.getElementById('toast').textContent;
  await openExtraReader('nachYomi');
  const label = document.getElementById('chabad-mark-label').textContent;
  closeChabadPanel(); dayOffset = 0;
  return [Object.values(user.pastDone).some(d => d.nachYomi), t, label];
}, [false, 'Read only. You can mark today and the last 7 days.', 'Read only']);

await page.unroute(/sefaria\.org\/api\//);
await check('when Sefaria can\'t be reached, the reader says so', async () => {
  await openExtraReader('nachYomi');
  const t = document.getElementById('native-reader-content').textContent;
  closeChabadPanel();
  return t;
}, 'Sefaria, where this text comes from, didn\'t answer. It may be busy for a moment.Try again');

if (pageErrors.length) { failed++; console.log('  ✗ page errors:', pageErrors); }
await browser.close();
server.close();
if (failed) { console.log('\n' + failed + ' failed'); process.exit(1); }
console.log('\nAll passed');
