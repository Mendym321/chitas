/**
 * Browser test of the Tehillim reader and the Personal Tehillim sheet: the
 * personal chapters are there with the day's (even when they arrive slowly)
 * and stay through every language change; Both is side by side; the gear and
 * the page agree; birthdays are saved as picked, English dates included.
 * The internet is blocked; Sefaria's texts are stand-ins.
 *
 * Run:  cd tools && npm run test:tehillim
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

// Wednesday 28 Oct 2026 = 17 Cheshvan 5787: Psalms 83–87. The Rebbe says 125, the Rebbetzin 126.
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const errors = [];
page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
await page.clock.install({ time: new Date('2026-10-28T10:00:00') });
const HE = 'לַמְנַצֵּחַ מִזְמוֹר לְדָוִד {פ}', EN = 'For the leader. A psalm of David.';
const asked = [];
await page.route(u => !u.href.startsWith(url), async r => {
  const u = r.request().url(), H = { 'Access-Control-Allow-Origin': '*' };
  if (u.includes('hebcal.com')) return r.fulfill({ headers: H, json: { items: [] } });
  if (!u.includes('sefaria.org/api/texts/Psalms')) return r.abort();
  const ref = u.replace(/^.*texts\//, '').split('?')[0], range = ref.includes('-');
  asked.push(ref);
  if (!range) await new Promise(res => setTimeout(res, 1200));   // a person's chapter comes slowly
  const ch = Array(3).fill(HE), ce = Array(3).fill(EN);
  return r.fulfill({ headers: H, json: range ? { he: Array(5).fill(ch), text: Array(5).fill(ce) } : { he: ch, text: ce } }).catch(() => {});
});
await page.addInitScript(() => {
  try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1');
    localStorage.setItem('chitas_v78', JSON.stringify({ uid: '', name: 'M', rambamTrack: '3', started: true, lastDate: '2026-10-28', done: {},
      tehillimPeople: [{ label: 'Devorah', heDay: 3, heMonth: 'Kislev', heYear: 5750 }] })); } } catch {}
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => typeof schedule !== 'undefined' && schedule && schedule.tehillim, null, { timeout: 8000 }).catch(() => {});
const personal = () => page.evaluate(() => [...document.querySelectorAll('#tehillim-personal .th-chapter')].map(c => c.querySelector('.th-day')?.textContent + (c.querySelector('.th-text, .th-en') ? '' : ' (waiting)')));

console.log('Personal Tehillim in the reader:');
await page.evaluate(() => openChabadPanel('tehillim'));
await page.waitForFunction(() => document.querySelector('#native-reader-content .th-chapter'), null, { timeout: 5000 });
ok('the people are there with the day\'s chapters, while theirs download', await personal(), ['Rebbe (waiting)', 'Rebbetzin (waiting)', 'Devorah (waiting)']);
await page.waitForFunction(() => document.querySelectorAll('#tehillim-personal .th-text').length === 3, null, { timeout: 5000 }).catch(() => {});
ok('and their chapters fill in when they arrive, without reopening', await personal(), ['Rebbe', 'Rebbetzin', 'Devorah']);
ok('chapters 125, 126 and 37', await page.evaluate(() => [...document.querySelectorAll('#tehillim-personal .th-ch-num')].map(e => e.textContent)), ['קכה.', 'קכו.', 'לז.']);
ok('the personal chapters come first, before the day\'s', await page.evaluate(() => { const c = document.getElementById('native-reader-content'), p = document.getElementById('tehillim-personal'), day = c.querySelector('.th-chapter:not(#tehillim-personal *)');
  return [!!(p.compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING), c.querySelector('.th-day-head')?.textContent, !!(p.compareDocumentPosition(c.querySelector('.th-day-head')) & Node.DOCUMENT_POSITION_FOLLOWING)]; }), [true, 'Daily Tehillim', true]);
ok('a "Jump to" row on top goes to the day\'s chapters', await page.evaluate(async () => {
  const b = document.querySelector('.th-jump button'), r = document.getElementById('native-reader');
  b.click(); await new Promise(res => setTimeout(res, 100));
  return [b.textContent, Math.round(document.getElementById('th-daily').getBoundingClientRect().top - r.getBoundingClientRect().top)]; }), ['Daily Tehillim', 12]);
ok('each downloaded once, in Koren', [asked.filter(a => a === 'Psalms.125').length, asked.filter(a => a === 'Psalms.37').length], [1, 1]);
ok('no {פ} marks anywhere', await page.evaluate(() => document.getElementById('native-reader-content').textContent.includes('{')), false);

console.log('The short intro above each chapter:');
await page.waitForFunction(() => document.querySelector('.th-intro'), null, { timeout: 5000 }).catch(() => {});
const intros = () => page.evaluate(() => [...document.querySelectorAll('#native-reader-content .th-chapter')].map(c => c.querySelector('.th-ch-num')?.textContent + (c.querySelector('.th-ch-num + .th-intro') ? ' +' : '')));
ok('right under the number; 125 has none in the old Tehillim, 126 and 37 do', (await intros()).slice(0, 3), ['קכה.', 'קכו. +', 'לז. +']);
ok('the 1912 wording (126)', await page.evaluate(() => document.querySelector('#tehillim-personal .th-intro')?.textContent.startsWith('ידבר על העתיד')), true);

console.log('Languages:');
ok('the gear\'s switch agrees with the page\'s (Hebrew)', await page.evaluate(() => { const top = document.querySelector('#native-reader-content .tz-seg .on')?.textContent; openReaderSettings(); const gear = document.querySelector('#rs-section-opts .tz-seg .on')?.textContent; closeReaderSettings(); return [top, gear]; }), ['עברית', 'עברית']);
await page.evaluate(() => _setTehillimLang('en'));
ok('English: the people stay', await personal(), ['For Rebbe', 'For Rebbetzin', 'For Devorah']);
ok('English: no Hebrew intro', await page.evaluate(() => document.querySelectorAll('.th-intro').length), 0);
ok('English: our English of the intro instead (126), under the number', await page.evaluate(() => { const e = document.querySelector('#tehillim-personal .th-ch-num + .th-intro-en'); return e && e.textContent.slice(0, 30); }), "It speaks of the future, and c");
await page.evaluate(() => _setReaderLang('tehillim', 'both'));
ok('Both from the gear: the people stay', (await personal()).length, 3);
ok('Both: the Hebrew intro, then our English of it', await page.evaluate(() => !!document.querySelector('#tehillim-personal .th-intro + .th-intro-en')), true);
await page.evaluate(() => document.querySelector('#native-reader-content .th-chapter:not(#tehillim-personal *)')?.scrollIntoView()); await page.waitForTimeout(400);
await page.screenshot({ path: new URL('./.look/tehillim-both.png', import.meta.url).pathname }).catch(() => {});
ok('Both is side by side: English left, Hebrew right', await page.evaluate(() => { const r = document.querySelector('.th-row'); const [en, he] = r.children; return [getComputedStyle(r).display, en.getBoundingClientRect().left < he.getBoundingClientRect().left, en.classList.contains('th-en')]; }), ['grid', true, true]);

console.log('The people sheet:');
await page.evaluate(() => _openTehillimPeopleManager());
ok('the list: switches and today\'s chapters', await page.evaluate(() => [...document.querySelectorAll('.tpm-who p:last-child')].map(p => p.textContent)), ['Chapter 125', 'Chapter 126', '3 Kislev 5750 · Chapter 37']);
await page.click('text=Add a person');
ok('Add waits for a name and a whole date', await page.evaluate(() => document.getElementById('tpm-save').disabled), true);
await page.fill('#tpm-name', 'Shmuel');
await page.selectOption('#tpm-year', '5784');
ok('a leap year offers Adar I and Adar II', await page.evaluate(() => [...document.querySelectorAll('#tpm-month option')].map(o => o.value).filter(v => v.startsWith('Adar'))), ['Adar I', 'Adar II']);
await page.selectOption('#tpm-month', 'Adar II'); await page.selectOption('#tpm-day', '14');
ok('it says what the date means', await page.textContent('#tpm-result'), 'Hebrew birthday 14 Adar II 5784. Says chapter 3 now.');
await page.selectOption('#tpm-year', '5785');
ok('an ordinary year turns Adar II into Adar', await page.evaluate(() => _tpm.he.month), 'Adar');
await page.selectOption('#tpm-year', '5660');
ok('years go back to 5660 (1899)', await page.evaluate(() => _tpm.he.year), 5660);
await page.selectOption('#tpm-year', '5784'); await page.selectOption('#tpm-month', 'Adar II'); await page.selectOption('#tpm-day', '14');
await page.click('#tpm-save');
await page.click('text=Add a person');
await page.fill('#tpm-name', 'Baby');
await page.click('text=English date');
await page.fill('#tpm-en', '2024-03-24');
await page.click('.tpm-sunset .ml-sw');
await page.click('#tpm-save');   // at once: nothing to wait for
ok('saved as picked, the English date after sunset the next Hebrew day', await page.evaluate(() => user.tehillimPeople.slice(1)),
  [{ label: 'Shmuel', heDay: 14, heMonth: 'Adar II', heYear: 5784 }, { label: 'Baby', heDay: 15, heMonth: 'Adar II', heYear: 5784, enDate: '2024-03-24', afterSunset: true }]);
ok('the reader shows them straight away', (await personal()).length, 5);
await page.click('#tpm-people >> text=Baby');
ok('editing reopens on the English date', await page.evaluate(() => [_tpm.tab, document.getElementById('tpm-en').value]), ['en', '2024-03-24']);
await page.click('.tpm-remove');
ok('Remove offers Undo', [await page.textContent('.tpm-undo'), await page.evaluate(() => user.tehillimPeople.length)], ['Baby removed. Undo', 2]);
await page.click('.tpm-undo button');
ok('Undo puts them back in their place', await page.evaluate(() => user.tehillimPeople.map(p => p.label)), ['Devorah', 'Shmuel', 'Baby']);
await page.click('[aria-label="Rebbe\'s chapter"]');
ok('turning the Rebbe off takes his chapter out of the reader', [await page.evaluate(() => user.tehillimFixedOpts.rebbe), (await personal()).length], [false, 4]);
ok('with nobody left on the list, Personal Tehillim moves to the end', await page.evaluate(() => {
  user.tehillimFixedOpts.rebbetzin = false; const keep = user.tehillimPeople; user.tehillimPeople = []; _renderPersonalPsalms();
  const p = document.getElementById('tehillim-personal'), day = document.querySelector('#native-reader-content .th-chapter:not(#tehillim-personal *)');
  const atEnd = !!(day.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING);
  user.tehillimPeople = keep; _renderPersonalPsalms();
  const back = document.getElementById('tehillim-personal'), day2 = document.querySelector('#native-reader-content .th-chapter:not(#tehillim-personal *)');
  return [atEnd, !!(back.compareDocumentPosition(day2) & Node.DOCUMENT_POSITION_FOLLOWING)]; }), [true, true]);
ok('no errors', errors, []);

// Elul: a fresh page on 2 Elul 5787 (Sat 4 Sep 2027), then on Yom Kippur (Mon 11 Oct 2027)
async function openOn(iso, q = '', vp = { width: 390, height: 844 }) {
  const p = await browser.newPage({ viewport: vp, serviceWorkers: 'block' });
  p.__errors = []; p.on('pageerror', e => p.__errors.push(e.message.split('\n')[0]));
  await p.clock.install({ time: new Date(iso + 'T10:00:00') });
  await p.route(u => !u.href.startsWith(url), r => {
    const u = r.request().url(), H = { 'Access-Control-Allow-Origin': '*' };
    if (u.includes('hebcal.com')) return r.fulfill({ headers: H, json: { items: [] } });
    if (!u.includes('sefaria.org/api/texts/Psalms')) return r.abort();
    const m = u.match(/Psalms\.(\d+)(?:[:\d]*-(\d+))?/), n = m[2] ? +m[2] - +m[1] + 1 : 1;
    const ch = Array(2).fill(HE), ce = Array(2).fill(EN);
    return r.fulfill({ headers: H, json: n > 1 ? { he: Array(n).fill(ch), text: Array(n).fill(ce) } : { he: ch, text: ce } });
  });
  await p.addInitScript(d => { try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1');
    localStorage.setItem('chitas_v78', JSON.stringify({ uid: '', name: 'M', rambamTrack: '3', started: true, lastDate: d, done: {}, tehillimFixedOpts: { rebbe: false, rebbetzin: false } })); } } catch {} }, iso);
  await p.goto(url + q, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof schedule !== 'undefined' && schedule && schedule.tehillim, null, { timeout: 8000 }).catch(() => {});
  await p.evaluate(() => openChabadPanel('tehillim'));
  await p.waitForFunction(() => document.querySelector('#native-reader-content .th-chapter'), null, { timeout: 5000 }).catch(() => {});
  return p;
}
const elulPart = p => p.evaluate(() => {
  const e = document.querySelector('.th-elul');
  return e && [e.querySelector('.th-personal-head p').textContent, [...e.querySelectorAll('.th-ch-num')].length, [...e.querySelectorAll('.th-day')].map(x => x.textContent)];
});

console.log('Elul:');
{
  const p = await openOn('2027-09-04');
  ok('Today\'s line says the Elul chapters too', await p.evaluate(() => schedule.tehillim.subtitle), 'Chapters 10–17 + Elul 4–6');
  ok('the reader has the three after the day\'s', await elulPart(p), ['Elul Tehillim', 3, []]);
  ok('chapters 4, 5, 6 (ד ה ו)', await p.evaluate(() => [...document.querySelectorAll('.th-elul .th-ch-num')].map(e => e.textContent)), ['ד.', 'ה.', 'ו.']);
  ok('they come before Personal Tehillim', await p.evaluate(() => !!(document.querySelector('.th-elul').compareDocumentPosition(document.getElementById('tehillim-personal')) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
  await p.evaluate(() => _setTehillimLang('both'));
  ok('and stay through a language change', (await elulPart(p))[1], 3);
  await p.evaluate(() => { document.getElementById('app-loader')?.remove(); document.querySelector('.th-elul').scrollIntoView(); });
  await p.screenshot({ path: new URL('./.look/tehillim-elul.png', import.meta.url).pathname }).catch(() => {});
  ok('no errors', p.__errors, []);
  await p.close();
}
{
  const p = await openOn('2027-10-11');
  ok('Yom Kippur: 36 chapters in four nines, each under when it\'s said', await elulPart(p), ['Yom Kippur Tehillim', 36, ['Before Kol Nidrei', 'Before going to sleep', 'After Musaf', 'After Ne\'ilah']]);
  ok('Today\'s line', await p.evaluate(() => schedule.tehillim.subtitle), 'Chapters 55–59 + Yom Kippur 115–150');
  ok('no errors', p.__errors, []);
  await p.close();
}
{
  const p = await openOn('2027-10-12');
  ok('the day after: no Elul part', await elulPart(p), null);
  await p.close();
}

// Translation: our own by default, then Rabbi Silverstein (Rashi's explanation in light
// brackets, "L rd" mended to "L-rd"), Koren from the gear. Sefaria's real text.
console.log('Translation:');
{
  const FX = JSON.parse(await readFile(new URL('./fixtures/psalms-83-87.json', import.meta.url), 'utf8'));
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  p.__errors = []; p.on('pageerror', e => p.__errors.push(e.message.split('\n')[0]));
  await p.clock.install({ time: new Date('2026-10-28T10:00:00') });
  const vens = [];
  await p.route(u => !u.href.startsWith(url), r => {
    const u = decodeURIComponent(r.request().url()), H = { 'Access-Control-Allow-Origin': '*' };
    if (u.includes('hebcal.com')) return r.fulfill({ headers: H, json: { items: [] } });
    if (!u.includes('sefaria.org/api/texts/Psalms')) return r.abort();
    const ven = (u.match(/ven=([^&]+)/) || [])[1] || ''; vens.push(ven);
    const tr = /Silverstein/.test(ven) ? 'silverstein' : 'koren';
    const m = u.match(/Psalms\.(\d+)(?:-(\d+))?/), from = +m[1], to = +(m[2] || m[1]);
    const chs = Array.from({ length: to - from + 1 }, (_, k) => FX[from + k] || { he: ['א'], [tr]: ['x'] });
    const one = to === from;
    return r.fulfill({ headers: H, json: { he: one ? chs[0].he : chs.map(c => c.he), text: one ? chs[0][tr] : chs.map(c => c[tr]) } });
  });
  await p.addInitScript(() => { try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1');
    localStorage.setItem('chitas_lang_tehillim', 'both');
    localStorage.setItem('chitas_v78', JSON.stringify({ uid: '', name: 'M', rambamTrack: '3', started: true, lastDate: '2026-10-28', done: {}, tehillimFixedOpts: { rebbe: false, rebbetzin: false } })); } } catch {} });
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof schedule !== 'undefined' && schedule && schedule.tehillim, null, { timeout: 8000 }).catch(() => {});
  await p.evaluate(() => openChabadPanel('tehillim'));
  await p.waitForFunction(() => document.querySelector('#native-reader-content .th-row'), null, { timeout: 5000 }).catch(() => {});
  const v3 = () => p.evaluate(() => { const r = document.querySelectorAll('#native-reader-content .th-chapter')[1]?.querySelectorAll('.th-row')[2]; return r && [r.querySelector('.th-en').textContent, [...r.querySelectorAll('.th-rashi')].map(x => x.textContent + ':' + getComputedStyle(x).fontWeight), r.querySelector('.th-sv') ? getComputedStyle(r.querySelector('.th-sv')).fontWeight : null]; });
  // Ours by default (28 Dec 2026): Sefaria's Hebrew, our English from data/kapitel, supplied words grey
  const our84 = JSON.parse(await readFile(new URL('../data/kapitel/84.json', import.meta.url), 'utf8')).en[2];
  await p.waitForFunction(() => document.querySelector('#native-reader-content .th-add'), null, { timeout: 5000 }).catch(() => {});
  ok('ours first: 84:3 is our English', (await v3())?.[0], '3' + our84.replace(/[\[\]]/g, ''));
  ok('ours: the words it supplies are grey, without brackets', await p.evaluate(() => { const a = document.querySelector('#native-reader-content .th-en .th-add'); return !!a && !/[\[\]]/.test(document.querySelector('#native-reader-content .th-en').textContent) && getComputedStyle(a).color !== getComputedStyle(a.closest('.th-en')).color; }), true);
  ok('ours: the gear lists it first, chosen', await p.evaluate(() => { openReaderSettings(); const b = [...document.querySelectorAll('#rs-section-opts button')].find(b => b.querySelector('svg polyline') && /Chitas|Koren|Silverstein/.test(b.textContent)); return b?.textContent; }), 'ChitasPlain English, following Rashi');
  await p.evaluate(() => { closeReaderSettings?.(); _setTehillimTranslation('silverstein'); });
  await p.waitForFunction(() => /destroyed courts/.test(document.getElementById('native-reader-content').textContent), null, { timeout: 5000 }).catch(() => {});
  ok('Silverstein from the gear', /Silverstein/.test(vens.at(-1) || ''), true);
  ok('84:3: the verse bold, Rashi\'s words regular without brackets, "L-rd", "G-d" mended', await v3(),
    ['3My soul desires and longs for the destroyed courts of the L-rd. My heart and flesh sing i.e., pray for their restoration to the living G-d.', ['destroyed:400', 'i.e., pray for their restoration:400'], '700']);
  await p.evaluate(() => { document.getElementById('app-loader')?.remove(); document.querySelectorAll('#native-reader-content .th-chapter')[1].scrollIntoView(); });
  await p.waitForTimeout(400);
  await p.screenshot({ path: new URL('./.look/tehillim-silverstein.png', import.meta.url).pathname }).catch(() => {});
  await p.evaluate(() => setTheme('dark', false));
  await p.waitForTimeout(300);
  await p.screenshot({ path: new URL('./.look/tehillim-silverstein-dark.png', import.meta.url).pathname }).catch(() => {});
  await p.evaluate(() => setTheme('light', false));
  const headSize = () => p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#native-reader-content .th-ch-num')).fontSize));
  const h0 = await headSize();
  await p.evaluate(() => { localStorage.setItem('chitas_fontsize_tehillim', '5'); _applyReaderFontSize('tehillim'); });
  ok('the chapter number grows with the text size', Math.round(await headSize() / h0 * 100), 128);   // the largest step, 1.64, against the default 1.28
  await p.evaluate(() => document.querySelectorAll('#native-reader-content .th-chapter')[1].scrollIntoView()); await p.waitForTimeout(300);
  await p.screenshot({ path: new URL('./.look/tehillim-large.png', import.meta.url).pathname }).catch(() => {});
  await p.evaluate(() => { localStorage.removeItem('chitas_fontsize_tehillim'); _applyReaderFontSize('tehillim'); });
  ok('the English is in the main ink, not grey', await p.evaluate(() => getComputedStyle(document.querySelector('.th-row .th-en')).color === getComputedStyle(document.querySelector('.th-row .th-text')).color), true);
  await p.evaluate(() => { openReaderSettings(); });
  await p.waitForTimeout(300);
  await p.screenshot({ path: new URL('./.look/tehillim-translation-gear.png', import.meta.url).pathname }).catch(() => {});
  await p.evaluate(() => _setTehillimTranslation('koren'));
  await p.waitForFunction(() => /dwelling places/.test(document.getElementById('native-reader-content').textContent), null, { timeout: 5000 }).catch(() => {});
  ok('Koren from the gear: the text comes again in Koren, not bold', [(await v3())?.[0].slice(0, 30), (await v3())?.[2]], ['3My soul longs, indeed, it fai', null]);
  ok('the gear shows Koren chosen', await p.evaluate(() => [...document.querySelectorAll('#rs-section-opts button')].find(b => b.querySelector('svg polyline') && /Koren|Silverstein/.test(b.textContent))?.textContent), 'KorenThe Koren Jerusalem Bible');
  ok('no errors', p.__errors, []);
  await p.close();
}

// Silverstein, tapped before ours was the default, moves to ours once, with a note; Koren and a later pick stay
console.log('Moving to our English:');
for (const [saved, t, want, note] of [['silverstein', 5, 'chitas', true], ['silverstein', Date.parse('2026-12-29T09:00:00Z'), 'silverstein', false], ['koren', 5, 'koren', false]]) {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  p.__errors = []; p.on('pageerror', e => p.__errors.push(e.message.split('\n')[0]));
  await p.route(u => !u.href.startsWith(url), r => r.request().url().includes('hebcal') ? r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { items: [] } }) : r.abort());
  await p.addInitScript(([v, t]) => { try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1');
    localStorage.setItem('chitas_lang_tehillim', 'en');
    localStorage.setItem('chitas_tehillim_translation', v);
    localStorage.setItem('chitas_prefs_known', JSON.stringify({ chitas_tehillim_translation: { v, t } }));
    localStorage.setItem('chitas_v78', JSON.stringify({ uid: '', name: 'M', rambamTrack: '3', started: true, done: {} })); } } catch {} }, [saved, t]);
  await p.goto(url, { waitUntil: 'load' });
  const got = await p.evaluate(() => [localStorage.getItem('chitas_tehillim_translation'), _thHintHTML().includes('plain English')]);
  ok(saved + (t > 5 ? ' picked after the change' : '') + ': ' + want + (note ? ', with the note' : ''), got, [want, note]);
  if (note) {
    ok('the move is dated at the change, so a later pick elsewhere wins', await p.evaluate(() => JSON.parse(localStorage.getItem('chitas_prefs_known')).chitas_tehillim_translation), { v: 'chitas', t: Date.parse('2026-12-28T18:35:00Z') });
    await p.evaluate(() => _thOursNoteOff());
    ok('Got it: the note is gone for good', await p.evaluate(() => _thHintHTML().includes('plain English')), false);
  }
  ok('no errors', p.__errors, []);
  await p.close();
}

console.log('The Personal Tehillim card:');
{
  const p = await openOn('2026-11-20');
  await p.waitForSelector('#th-hint', { timeout: 5000 }).catch(() => {});
  ok('no one added yet: the card shows, with its way in', await p.evaluate(() => [!!document.getElementById('th-hint'), !!document.querySelector('.th-hint-add')]), [true, true]);
  await p.click('.th-hint-no');
  ok('Not now: gone, and stays gone', await p.evaluate(() => { const gone = !document.getElementById('th-hint'); _renderTehillimContent(); return [gone, !document.getElementById('th-hint'), !!localStorage.getItem('chitas_th_hint_off')]; }), [true, true, true]);
  ok('no errors', p.__errors, []);
  await p.close();
}

console.log('Learning a personal chapter (birthday, Rosh Chodesh, any day):');
{
  const chaya = [{ label: 'Chaya', heDay: 13, heMonth: 'Teves', heYear: 5761 }];   // 27 from 13 Teves 5787 (23 Dec 2026)
  const setUp = async p => { await p.evaluate(ps => { user.tehillimPeople = ps; _renderPersonalPsalms(); }, chaya);
    await p.waitForFunction(() => document.querySelector('#tehillim-personal .kp-in, #tehillim-personal .kp-rc, #tehillim-personal .kp-more'), null, { timeout: 5000 }).catch(() => {}); };
  let p = await openOn('2026-12-23'); await setUp(p);
  ok('her birthday: "Learn this chapter" under Mazal tov', await p.evaluate(() => [...document.querySelectorAll('#tehillim-personal .th-bd .kp-in button')].map(b => b.textContent + ' ' + b.dataset.n)), ['Learn this chapter 27']);
  await p.evaluate(() => document.querySelector('#tehillim-personal .kp-in button').click());
  await p.waitForFunction(() => document.querySelector('#kp-content .kp-v'), null, { timeout: 5000 }).catch(() => {});
  ok('the page: Chapter 27, Explained, what it is about, each verse in Hebrew and English',
    await p.evaluate(() => [document.querySelector('.kp-title').textContent, document.querySelector('.kp-tabs .on').textContent, !!document.querySelector('.kp-about'), document.querySelectorAll('.kp-v .kp-vh').length, document.querySelectorAll('.kp-v .kp-ve').length]),
    ['Chapter 27', 'Explained', true, 2, 2]);
  ok('notes under the verses, each named', await p.evaluate(() => [...document.querySelectorAll('.kp-note b')].map(b => b.textContent)), ['Malbim', 'Radak']);
  await p.evaluate(() => _kpTab('meforshim'));
  await p.waitForFunction(() => document.querySelector('#kp-content .kp-wait, #kp-content .kp-v'), null, { timeout: 5000 }).catch(() => {});
  ok('Meforshim: offline, it names what didn\'t load, and each verse is still there in Hebrew and English',
    await p.evaluate(() => [/Couldn't load Rashi, Metzudas David, Metzudas Tziyon, Radak, Ibn Ezra, Malbim/.test(document.getElementById('kp-content').textContent), document.querySelectorAll('.kp-v .kp-vh').length, document.querySelectorAll('.kp-v .kp-ve').length]),
    [true, 2, 2]);
  await p.evaluate(() => { _kp.mef = {}; window._kpLoadMef = (n, k) => Promise.resolve({ rashi: [['רש"י א.'], []], md: [['מצודת דוד א.'], ['מצודת דוד ב.']], radak: [[], ['רד"ק ב.']] }[k] || [[], []]); _kpSavePrefs({ on: ['rashi', 'md'] }); _kpTab('meforshim'); });
  await p.waitForFunction(() => document.querySelector('#kp-content .kp-pills'), null, { timeout: 5000 }).catch(() => {});
  const mef = () => p.evaluate(() => [...document.querySelectorAll('#kp-content .kp-v')].map(v => [[...v.querySelectorAll('.kp-pills button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')).join(','), [...v.querySelectorAll('.kp-src .kp-mef-n')].map(b => b.textContent).join(',')]));
  ok('under each verse, only the meforshim on it; Rashi and Metzudas David open', await mef(), [['Rashi*,Metzudas David*', 'Rashi,Metzudas David'], ['Metzudas David*,Radak', 'Metzudas David']]);
  await p.evaluate(() => document.querySelectorAll('#kp-content .kp-v')[1].querySelectorAll('.kp-pills button')[1].click());
  ok('tap Radak: open, and remembered', [await mef(), await p.evaluate(() => _kpPrefs().on)], [[['Rashi*,Metzudas David*', 'Rashi,Metzudas David'], ['Metzudas David*,Radak*', 'Metzudas David,Radak']], ['rashi', 'md', 'radak']]);
  await p.keyboard.press('Escape');
  ok('Esc closes it, back in the reader', await p.evaluate(() => [getComputedStyle(document.getElementById('kp-panel')).display, document.getElementById('chabad-panel').style.display !== 'none']), ['none', true]);
  ok('no errors', p.__errors, []);
  await p.close();

  p = await openOn('2027-01-09'); await setUp(p);   // 1 Shvat 5787
  ok('Rosh Chodesh: this month\'s verse of her chapter', await p.evaluate(() => document.querySelector('#tehillim-personal .kp-rc')?.textContent), 'Rosh Chodesh Shvat · this month, verse 1 of this chapterLearn');
  await p.evaluate(() => document.querySelector('#tehillim-personal .kp-rc button').click());
  await p.waitForFunction(() => document.querySelector('#kp-content .kp-v'), null, { timeout: 5000 }).catch(() => {});
  ok('…opens with that verse marked', await p.evaluate(() => [document.querySelector('.kp-month')?.textContent, [...document.querySelectorAll('.kp-v.kp-mark')].map(v => v.dataset.v)]), ['Rosh Chodesh Shvat · verse 1 of this chapter, marked below', ['1']]);
  ok('no errors', p.__errors, []);
  await p.close();

  p = await openOn('2027-01-10'); await setUp(p);
  ok('any other day: nothing to learn under her name (only birthdays and Rosh Chodesh)', await p.evaluate(() => [!!document.querySelector('#tehillim-personal .th-who'), document.querySelectorAll('#tehillim-personal .kp-in, #tehillim-personal .kp-rc, #tehillim-personal .kp-more').length]), [true, 0]);
  ok('no errors', p.__errors, []);
  await p.close();
}

console.log('A link straight to a chapter (?kapitel=N):');
{
  const p = await openOn('2027-01-10', '?kapitel=24');
  await p.waitForFunction(() => document.querySelector('#kp-panel .kp-about'), null, { timeout: 8000 }).catch(() => {});
  ok('opens Chapter 24, Explained, with its overview', await p.evaluate(() => [document.querySelector('.kp-title')?.textContent, document.querySelector('.kp-tabs .on')?.textContent, /Beis Hamikdash/.test(document.querySelector('.kp-about')?.textContent || '')]), ['Chapter 24', 'Explained', true]);
  await p.close();
  const q = await openOn('2027-01-10', '?kapitel=151');
  ok('a chapter that doesn\'t exist opens nothing', await q.evaluate(() => !document.getElementById('kp-panel') || !document.documentElement.classList.contains('kp-open')), true);
  await q.close();
}

console.log('On a computer, beside the day pane:');
{
  const p = await openOn('2027-01-10', '?kapitel=24', { width: 1290, height: 800 });
  await p.waitForFunction(() => document.querySelector('#kp-panel .kp-about'), null, { timeout: 8000 }).catch(() => {});
  const box = s => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; }, s);
  ok('the page sits beside the pane, with its X and title in view', [(await box('#kp-panel'))[0], (await box('.kp-x'))[0] > 280, (await box('.kp-title'))[1] > 0], [280, true, true]);
  ok('the verses are as wide as the reader (900px)', (await box('.kp-v'))[1], 900);
  await p.click('.tabbar >> text=Chumash');
  await p.waitForTimeout(400);
  ok('tapping a section in the pane closes the chapter', await p.evaluate(() => document.documentElement.classList.contains('kp-open')), false);
  await p.close();
}

await browser.close(); server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll Tehillim app tests passed');
process.exit(failed ? 1 : 0);
