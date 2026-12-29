/**
 * Browser smoke test: opens the real index.html in headless Chromium (with the
 * internet blocked, so results don't depend on Sefaria/Hebcal being up) and
 * checks that key functions work and don't crash.
 *
 * Run:  cd tools && npm run test:app
 * First time on a new computer:  npx playwright install chromium
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };

// Tiny static file server for the repo folder
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  if (path === '/api/quiz' && req.method === 'GET') return res.writeHead(200, { 'Content-Type': 'image/png' }).end(await readFile(join(ROOT, 'icons/icon-32.png')));   // a shared card's picture
  try {
    const body = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

// Use the pre-installed Chromium in cloud sessions, Playwright's own elsewhere
const executablePath = existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
const browser = await chromium.launch({ executablePath });
// Midday of today's date: these tests are about features, not the 4 am rule
// (test-midnight.mjs has that); run between midnight and 4 am, "today" by the
// plain clock and the app's learning day differ. Time still flows from there.
// (11 am on 24 Dec: from noon that day the Nittel chess pop-up would cover Home)
const noonToday = () => { const d = new Date(); d.setHours(d.getMonth() === 11 && d.getDate() === 24 ? 11 : 12, 0, 0, 0); return d; };
const page = await browser.newPage();
await page.clock.install({ time: noonToday() });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
await page.route(u => !u.href.startsWith(url), r => r.abort()); // block the internet
await page.goto(url, { waitUntil: 'load' });

let failed = 0;
async function check(name, fn, expected, arg) {
  let actual;
  try { actual = await page.evaluate(fn, arg); } catch (e) { actual = 'THREW: ' + e.message.split('\n')[0]; }
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name); // compares contents, so lists work too
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}

console.log('App smoke tests:');

await check('a known Touger mistake is fixed, with a note saying so (Nazariteship 5:8 wine)', () => {
  const raw = ['one', 'two', 'three', 'four', 'five', 'six', 'seven',
    'and drinks an olive-sized portion of wine - even if he squeezed a cluster of grapes and drank [their juice]<sup class="footnote-marker">20</sup><i class="footnote">Touger note.</i> - he'];
  const notes = [];
  const out = _cleanHtml(_rambamEnFixed('Mishneh Torah, Nazariteship 5', raw)[7], notes);
  return [out.includes("drinks a revi'it of wine") && out.includes("drank a revi'it [of their juice]") && !out.includes('olive-sized portion of wine'),
    notes.length === 2 && notes[0].startsWith('Corrected in Chitas') && notes[1] === 'Touger note.',
    _rambamEnFixed('Mishneh Torah, Nazariteship 6', raw)[7] === raw[7]];
}, [true, true, true]);

await check('_refreshUI() updates the screen without crashing', () => {
  user.streak = 12; _refreshUI();
  return document.getElementById('streak-pill-num').textContent;
}, '12');

await check('when the schedule can\'t load, the error message shows', async () => {
  await init(); // internet is blocked, so this takes the error path
  return document.getElementById('api-error').style.display;
}, 'flex');

await check('the sign-in sheet says what continuing means, with the privacy policy', () => {
  openSignIn('save');
  const l = document.querySelector('#signin-sheet .signin-legal');
  const r = [l?.textContent.trim(), l?.querySelector('a')?.getAttribute('href'), getComputedStyle(l).display !== 'none'];
  closeSignIn();
  return r;
}, ['By continuing, you agree to our Privacy Policy.', '/privacy.html', true]);
await check('sign out finishes and shows a message', async () => {
  await signOut();
  return document.getElementById('toast').textContent;
}, 'Signed out');

await check('Rebbe toggle in Personal Tehillim turns him off', () => {
  user.tehillimFixedOpts = { rebbe: true, rebbetzin: true };
  _openTehillimPeopleManager();
  document.querySelector('[aria-label="Rebbe\'s chapter"]').click();
  _tpmClose();
  return user.tehillimFixedOpts.rebbe;
}, false);

await check('the Chumash header knows each parsha\'s Hebrew name, double ones too', () =>
  ['Vayera', 'Chayei Sara', 'Vayakhel-Pekudei'].map(p => { const k = _PARSHA_KEY[p]; return (Array.isArray(k) ? k : [k]).map(x => _PARSHA_HE[x]).join('–'); }),
  ['וירא', 'חיי שרה', 'ויקהל–פקודי']);

await check('Mark Done in the reader saves it and offers the next section of the day', () => {
  const sec = (id, color) => ({ id, label: id[0].toUpperCase() + id.slice(1), icon: 'book', color, xp: 25, subtitle: '', chabadUrl: '' });
  schedule = { chumash: sec('chumash', '#F0A500'), tehillim: sec('tehillim', '#4A9EFF'),
               tanya: sec('tanya', '#A855F7'), rambam: sec('rambam', '#1DB954') };
  user.done = {}; user.pastDone = {}; dayOffset = 0;
  document.getElementById('chabad-panel').style.display = 'flex';
  showConfirm('tehillim', true); // what the reader's Mark Done button calls
  return [user.done.tehillim === true, document.getElementById('chabad-panel').style.display,
          document.querySelector('#reader-next .rn-go')?.textContent];
}, [true, 'flex', 'Next: Tanya']);

await check('ticking a section: its tick pops with a ring of its ink, after the list is drawn again', async () => {
  user.done = {}; user.pastDone = {}; dayOffset = 0;
  document.getElementById('chabad-panel').style.display = 'none';
  showConfirm('chumash', false);                      // the tick on Today
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  const tick = document.getElementById('tick-chumash');
  return [tick.style.animation.includes('checkPop'), !!tick.querySelector('.tick-ring'),
          document.getElementById('today-seg-0').classList.contains('on'), document.getElementById('toast').textContent];
}, [true, true, true, 'Nice! Chumash done.']);

await check('the line under the greeting says what kind of day it is', () => {
  switchTab('learn'); dayOffset = 0; setGreeting();
  const today = document.getElementById('day-note').textContent;
  const heb = document.getElementById('heb-chip').textContent;
  switchTab('stats'); const title = document.getElementById('greeting').textContent;
  switchTab('learn');
  return [today.length > 0, today === dayNote(new Date(), getParshaForDate(new Date())).map(t => t.replace(/^Parshas /, '')).join(' · '), /\d+ \w+/.test(heb), title];
}, [true, true, true, 'Progress']);

await check('finishing a week of Chumash celebrates the parsha, once', () => {
  const iso = d => dateISO(d);
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const fri = new Date(today); fri.setDate(today.getDate() - today.getDay() - 2);   // last week's Friday
  user.done = {}; user.pastDone = {}; user.milestones = []; dayOffset = 0;
  for (let back = 5; back >= 1; back--) { const d = new Date(fri); d.setDate(fri.getDate() - back); user.pastDone[iso(d)] = { chumash: true }; }
  const seen = []; const real = window.celebrateLearning; window.celebrateLearning = m => seen.push(m.title);
  markDonePast('chumash', iso(fri));
  unmarkDonePast('chumash', iso(fri)); markDonePast('chumash', iso(fri));
  window.celebrateLearning = real;
  return [seen.length, /^Parshas /.test(seen[0] || '')];
}, [1, true]);

await check('catching up: after yesterday\'s Chumash, next is today\'s Chumash', () => {
  user.done = {}; user.pastDone = {}; dayOffset = -1;
  showConfirm('chumash', true);
  const r = document.querySelector('#reader-next .rn-go')?.textContent;
  dayOffset = 0;
  return r;
}, "Next: Today's Chumash");

await check('reader day bar: yesterday can go back or forward; from today you can read ahead', () => {
  dayOffset = -1; _updateReaderDayBar('chumash');
  const y = [document.getElementById('rd-label').textContent.startsWith('Yesterday'), document.getElementById('rd-next').disabled, document.getElementById('rd-next-label').textContent];
  dayOffset = 0; _updateReaderDayBar('chumash');
  return [...y, document.getElementById('rd-next').disabled, document.getElementById('rd-label').textContent];
}, [true, false, 'Today', false, 'Today']);

await check('finishing all 4 sections makes today a Chitas day; unmarking one takes it back', () => {
  user = { ...user, done: {}, pastDone: {}, streak: 0 };
  ['chumash', 'tehillim', 'tanya', 'rambam'].forEach(markDone);
  const streakFull = user.streak;
  unmarkDone('rambam');
  return [streakFull, user.streak, 'xp' in user && user.xp !== 0];
}, [1, 0, false]);

await check('catching up yesterday restores a 2-day streak', () => {
  const y = new Date(); y.setDate(y.getDate() - 1);
  user = { ...user, pastDone: {}, done: { chumash: true, tehillim: true, tanya: true, rambam: true } };
  dayOffset = -1;
  ['chumash', 'tehillim', 'tanya', 'rambam'].forEach(id => markDonePast(id, dateISO(y)));
  dayOffset = 0;
  return [user.streak, user.total];
}, [2, 2]);

await check('week strip shows 7 days', () => document.querySelectorAll('#week-strip button').length, 7);

await check('a malicious name is shown as text, not run (header + profile)', async () => {
  window.__hacked = false;
  user = { ...user, uid: 'u1', name: '<img src=x onerror="window.__hacked=true">', city: '<b onmouseover=x>NYC</b>' };
  updateHeader(); switchTab('profile');
  await new Promise(r => setTimeout(r, 100));
  closeProfileSheet();
  return [window.__hacked, document.querySelectorAll('#avatar-tab img, #profile-sheet img, #profile-sheet b[onmouseover]').length];
}, [false, 0]);

await check('Personal Tehillim: who is said, with their chapters, worked out offline', () => {
  user.tehillimFixedOpts = { rebbe: true, rebbetzin: false };
  user.tehillimPeople = [{ label: 'Savta', heDay: 5, heMonth: 'Nissan', heYear: 5700 }];
  return _personalPsalms(new Date('2026-10-28T12:00:00')).map(p => p.label + ' ' + p.chapter);
}, ['Rebbe 125', 'Savta 87']);

await check('Progress: what you learned, how each section is going lately, and no nudges about what you missed', () => {
  const pastDone = {};
  for (let i = 1; i <= 10; i++) { const d = new Date(); d.setDate(d.getDate() - i); pastDone[dateISO(d)] = { chumash: true, tehillim: true, tanya: true, rambam: i <= 2 }; }
  user = { ...user, rambamTrack: '3', done: {}, pastDone, quizDone: {}, pastQuizDone: {} };
  renderStats();
  const c = document.getElementById('stats-content').textContent;
  return [document.getElementById('learned-grid').textContent.includes('halachos of Rambam'),
          [...document.querySelectorAll('#learned-grid .ttile-r')].map(e => e.textContent),
          /slips|miss/i.test(c), !!document.querySelector('#stats-content .pg-top #learning-cal'), !!document.querySelector('.pg-rv')];
}, [true, ['10 days in a row', '10 days in a row', '10 days in a row', '2 of the last 30 days'], false, true, false]);

await check('Progress: the top line never says 0; after a break it counts this month\'s full days', () => {
  const pastDone = {}, d = n => { const x = new Date(); x.setDate(x.getDate() - n); return dateISO(x); };
  pastDone[d(5)] = { chumash: true, tehillim: true, tanya: true, rambam: true };
  user = { ...user, done: {}, pastDone };
  renderStats();
  const lead = document.querySelector('.pg-lead').textContent;
  user = { ...user, done: {}, pastDone: {} };
  renderStats();
  return [/^\d+ full days? (this|in) /.test(lead) || /in a row/.test(lead), /\b0\b/.test(lead), document.querySelector('.pg-lead').textContent];
}, [true, false, 'Every day you learn shows here']);

await check('Progress: a run going never shows "0 full days" under it (Rosh Chodesh, the first days of a month)', () => {
  const pastDone = {};
  for (let i = 1; i <= 12; i++) { const x = new Date(); x.setDate(x.getDate() - i); pastDone[dateISO(x)] = { chumash: true, tehillim: true, tanya: true, rambam: true }; }
  user = { ...user, done: {}, pastDone };
  renderStats();
  const r = [document.querySelector('.pg-lead').textContent.includes('in a row'), /\b0 full/.test(document.querySelector('.pg-sub').textContent)];
  user = { ...user, pastDone: {} };
  return r;
}, [true, false]);

await check('Progress: Reviews are one row; tapping it opens the details', () => {
  const y = new Date(); y.setDate(y.getDate() - 1);
  user = { ...user, pastQuizDone: { [dateISO(y)]: { tanya: { quick: { r: 3, n: 4 }, deep: { r: 5, n: 6 } } } } };
  renderStats();
  const row = document.querySelector('.pg-rv b')?.textContent;
  document.querySelector('.pg-rv').click();
  const sheet = document.getElementById('review-sheet');
  const r = [row, !!sheet, sheet && [...sheet.querySelectorAll('.rv-3 b')].map(b => b.textContent)];
  sheet?.remove(); user = { ...user, pastQuizDone: {} };
  return r;
}, ['2 reviews · 8 answers right', true, ['2', '8', '1']]);

const wide = page.viewportSize();
await page.setViewportSize({ width: 390, height: 844 });   // pop-ups are pulled on a phone only
await check('Calendar dates: English, or Hebrew in letters as in a luach; the choice is kept for both calendars', () => {
  localStorage.removeItem('chitas_cal_dates');
  openDayPicker();
  const en = [document.querySelector('#day-picker .cal-m').textContent.includes('20'), !document.querySelector('#day-picker .cal-he')];
  _setCalDates('he');
  const cell = document.querySelector('#day-picker .cal-he')?.textContent || '';
  const he = [/^[\u05D0-\u05EA]{1,2}$/.test(cell), /57\d\d/.test(document.querySelector('#day-picker .cal-m').textContent), localStorage.getItem('chitas_cal_dates'), _PREF_KEYS.includes('chitas_cal_dates')];
  document.getElementById('day-picker').remove();
  const progress = /57\d\d/.test(new DOMParser().parseFromString(_learningMonthHTML(), 'text/html').querySelector('.cal-m').textContent);
  _setCalDates('en'); localStorage.removeItem('chitas_cal_dates');
  return [...en, ...he, progress];
}, [true, true, true, true, 'he', true, true]);
await check('Pop-ups follow your finger: a short pull comes back, a long pull closes, scrolled content and text fields don\'t pull', async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  if (window.matchMedia('(min-width:1000px)').matches) return 'needs a phone-width page';
  openDayPicker();
  const sheet = document.querySelector('#day-picker .dp-sheet'), title = document.getElementById('dp-title');
  _sheetDragStart(title, 100, 400); _sheetDragMove(100, 440);
  const moved = sheet.style.transform;
  _sheetDragEnd(); await wait(300);
  const back = [sheet.style.transform, !!document.getElementById('day-picker')];
  _sheetDragStart(title, 100, 400); _sheetDragMove(100, 380);            // upward: not a pull
  const up = sheet.style.transform; _sheetDragEnd();
  sheet.insertAdjacentHTML('beforeend', '<input id="sd-in">');
  _sheetDragStart(document.getElementById('sd-in'), 100, 400);
  const field = _sheetDragMove(100, 460); _sheetDragEnd();
  _sheetDragStart(title, 100, 400); _sheetDragMove(100, 420); _sheetDragMove(100, 600);
  _sheetDragEnd(); await wait(400);
  return [moved, back, up, field, !!document.getElementById('day-picker')];
}, ['translateY(40px)', ['', true], '', false, false]);
await page.setViewportSize(wide);

await check('While a text loads: soft lines in its place (no spinner), and the words fade in', () => {
  const l = document.getElementById('native-reader-loading');
  return [l.querySelectorAll('.rd-sk u').length > 5, !!l.querySelector('.spinner'), getComputedStyle(document.getElementById('native-reader-content')).animationName];
}, [true, false, 'rdArrive']);

await check('Rambam translator\'s notes become tappable numbers that open in place', () => {
  // The shape Sefaria sends: a marker <sup> followed by the note in <i class="footnote"> (which can nest <i>)
  const notes = [];
  const en = _cleanHtml('<b>One must</b> [rest]<sup class="footnote-marker">1</sup><i class="footnote">See <i>Shabbos</i> 2a.</i> on the seventh day.<sup class="footnote-marker">2</sup><i class="footnote">&lt;b&gt;<img src=x onerror="window.__hacked=true"></i>', notes);
  window._rambamData = { chapters: [{ ref: 'Mishneh Torah, Sabbath 1', title: 'Shabbos 1', chapter: 1, en: [en], he: ['שבת'], notes }] };
  localStorage.setItem('chitas_lang_rambam', 'en');
  (_rv.sid = 'rambam', _renderRambamContent());
  const btns = document.querySelectorAll('#native-reader-content .rambam-fn');
  btns[0].click();
  const popup = document.getElementById('rambam-note-popup');
  const first = [popup.style.display, popup.querySelector('.rn-text').textContent];
  btns[0].click(); // tap again → closes
  const closed = popup.style.display;
  return [btns.length, notes, first, closed, !!window.__hacked, document.getElementById('native-reader-content').textContent.includes('on the seventh day')];
}, [2, ['See Shabbos 2a.', '<b>'], ['block', 'See Shabbos 2a.'], 'none', false, true]);

// Keeping your place in the reader: see test-reader-place.mjs (npm run test:place)

await check('Tanya: guide labeled and shown as text; headings, opening word, hagahah, footnotes', () => {
  const N = '\uE000' + '0' + '\uE001';
  window._tanyaData = { chapterSlug: 'Tanya,_Part_I;_Likkutei_Amarim.41', chapterLabel: 'Likkutei Amarim · Chapter 41', chapterNum: 41, isFirstSegment: true,
    guide: { intro: 'About <img src=x onerror="window.__hacked=true">', recap: '', summary: 'Today the Alter Rebbe explains.' },
    notes: ['Jeremiah 23:24.'],
    blocks: [{ he: 'בְּרַם, צָרִיךְ', en: 'One must' + N, isHagahah: false, heading: 'The root' },
             { he: 'הגהה טקסט', en: 'A note', isHagahah: true }] };
  window.__hacked = false;
  localStorage.setItem('chitas_lang_tanya', 'both');
  localStorage.removeItem('chitas_tanya_guide'); localStorage.removeItem('chitas_tanya_nikud');
  (_rv.sid = 'tanya', _renderTanyaContent());
  const c = document.getElementById('native-reader-content');
  const on = [c.textContent.includes('AI-written'), c.textContent.includes('<img'), !!window.__hacked, c.querySelector('.tz-ch')?.textContent,
    c.querySelector('.tz-h')?.textContent, c.querySelector('.tz-open')?.textContent, !!c.querySelector('.tz-hag .tz-he'), c.querySelectorAll('.tanya-fn').length];
  c.querySelector('.tanya-fn').click();
  const note = document.getElementById('rambam-note-popup').querySelector('.rn-text')?.textContent;
  _toggleReaderOpt('tanya', 'guide');   // (nekudos are always on now: no switch)
  const off = [!!c.querySelector('.tz-guide'), !!c.querySelector('.tz-h'), c.querySelector('.tz-open')?.textContent];
  localStorage.removeItem('chitas_tanya_guide'); localStorage.removeItem('chitas_tanya_nikud');
  return [on, note, off];
}, [[true, true, false, 'פרק מא', 'The root', 'בְּרַם,', true, 1], 'Jeremiah 23:24.', [false, false, 'בְּרַם,']]);

// Real Sefaria text (Touger translation) — see tools/fixtures/rambam-touger.json
const RAMBAM = JSON.parse(await readFile(new URL('./fixtures/rambam-touger.json', import.meta.url), 'utf8'));
await check('Rambam (real Sefaria text): sentences don\'t run together; transliterations stay italic', ({ robbery }) => {
  const en = _cleanHtml(robbery, []);
  return [en.includes('take it." Even if'), en.includes('<i>p\'rutah</i>'), en.includes('<br')];
}, [true, true, false], { robbery: RAMBAM.robbery_13_1 });

await check('Rambam (real Sefaria text): [bracketed] translator\'s words lighter, the Rambam\'s words bold, footnotes tappable', ({ sabbath }) => {
  const notes = [];
  const en = _cleanHtml(sabbath, notes);
  window._rambamData = { chapters: [{ title: 'Shabbos 1', chapter: 1, en: [en], he: ['ש'], notes }] };
  localStorage.setItem('chitas_lang_rambam', 'en');
  (_rv.sid = 'rambam', _renderRambamContent());
  const root = document.querySelector('#native-reader-content .rb-en');
  const add = root.querySelector('.rb-add'), bold = root.querySelector('b');
  return [add.textContent, +getComputedStyle(add).fontWeight < 600, +getComputedStyle(bold).fontWeight >= 700,
          root.textContent.includes('['), notes.length, notes[1].includes('Maggid Mishneh'),
          document.querySelectorAll('#native-reader-content .rambam-fn').length];
}, ['for performing such an act.', true, true, false, 2, true, 2], { sabbath: RAMBAM.sabbath_sample });

await check('Rambam (real Sefaria text, Ishus 1:2): added words lighter, footnotes tappable, transliterations italic', ({ ishus }) => {
  const notes = [];
  window._rambamData = { chapters: [{ title: 'Ishus 1', chapter: 1, en: [_cleanHtml(ishus, notes)], he: ['א'], notes }] };
  (_rv.sid = 'rambam', _renderRambamContent());
  const root = document.querySelector('#native-reader-content .rb-en');
  const adds = [...root.querySelectorAll('.rb-add')].map(e => e.textContent);
  return [adds.slice(0, 3), notes.length, document.querySelectorAll('#native-reader-content .rambam-fn').length,
          !!root.querySelector('b i, i'), root.textContent.includes('[')];
}, [['one of', 'the transfer of', 'the transfer of a'], 2, 2, true, false], { ishus: RAMBAM.marriage_1_2 });

await check('Rambam (real Sefaria text): a book with no brackets is shown in regular weight, not all bold', ({ robbery }) => {
  window._rambamData = { chapters: [{ title: 'Robbery 13', chapter: 13, en: [_cleanHtml(robbery, [])], he: ['א'], notes: [] }] };
  (_rv.sid = 'rambam', _renderRambamContent());
  const root = document.querySelector('#native-reader-content .rb-en');
  return [root.classList.contains('rb-plain'), +getComputedStyle(root).fontWeight < 600];
}, [true, true], { robbery: RAMBAM.robbery_13_1 });

await check('Rambam: in a chapter that marks its additions, a paragraph with none is all bold (not plain among bold ones); the introduction\'s paragraphs have no numbers', () => {
  localStorage.setItem('chitas_lang_rambam', 'en');
  const intro = { title: 'Transmission of the Oral Law 1-21', chapter: null, he: ['א', 'ב'], notes: [],
    en: ['Moses [our teacher] wrote', 'Achiah of Shiloh received the tradition'],
    opening: { en: 'Introduction', from: 1, to: 21, part: 1, sections: false, numbered: false, heads: [] } };
  window._rambamData = { chapters: [intro] };
  (_rv.sid = 'rambam', _renderRambamContent());
  const paras = [...document.querySelectorAll('#native-reader-content .rb-en')];
  const second = paras[1];
  const r = [second.classList.contains('rb-plain'), +getComputedStyle(second.querySelector('b')).fontWeight >= 700,
    document.querySelectorAll('#native-reader-content .rd-vn').length];
  // The mitzvos keep their numbers
  window._rambamData = { chapters: [{ ...intro, title: 'Positive Mitzvot 84-166', opening: { ...intro.opening, en: 'Positive mitzvos', from: 84, to: 166, numbered: true } }] };
  _renderRambamContent();
  r.push([...document.querySelectorAll('#native-reader-content .rd-vn')].map(e => e.textContent).join());
  return r;
}, [false, true, 0, '84,85']);

await check('the new guides: Tanya\'s guiding notes (older guides keep headings); the Rambam\'s parts, a word on the difference, and takeaways', () => {
  const keep = [_rv.sid, window._tanyaData, window._rambamData, _guides.rambam];
  localStorage.setItem('chitas_lang_tanya', 'en'); localStorage.removeItem('chitas_tanya_guide');
  const tanya = flow => { window._tanyaData = { blocks: [{ he: 'א', en: 'One' }, { he: 'ב', en: 'Two', heading: 'Before answering, some background.' }], notes: [],
    guide: { intro: 'About it.', summary: 'So.', flow }, chapterLabel: 'x', isFirstSegment: false };
    _rv.sid = 'tanya'; _renderTanyaContent(); const el = document.getElementById('native-reader-content');
    return [el.querySelectorAll('.tz-note').length, el.querySelectorAll('.tz-h').length]; };
  const r = [tanya('notes'), tanya('headings')];
  window._tanyaData.guide.flow = 'bridges'; _renderTanyaContent();
  r.push(document.querySelectorAll('#native-reader-content .tz-bridge').length);
  _guides.rambam = { 'Sales 9': { about: 'What it decides.', parts: ['First', 'Second'], why: { 2: 'Because.' }, takeaways: ['One', 'Two'] } };
  window._rambamData = { chapters: [{ title: 'Sales 9', chapter: 9, en: ['a', 'b'], he: ['א', 'ב'], notes: [] }] };
  _rv.sid = 'rambam'; _renderRambamContent();
  const el = document.getElementById('native-reader-content');
  r.push([...el.querySelectorAll('.tz-gl')].map(e => e.textContent), el.querySelectorAll('.rb-map li').length,
    el.querySelector('.rb-why')?.textContent, el.querySelectorAll('.rb-take li').length);
  [_rv.sid, window._tanyaData, window._rambamData, _guides.rambam] = keep; el.innerHTML = '';
  return r;
}, [[1, 0], [0, 1], 1, ['This chapter', 'In two parts', 'Takeaways'], 2, 'The difference Because.', 2]);

await check('the Guide: one chip turns all of it on and off; nothing about it in the gear; the tip shows once', () => {
  const keep = [_rv.sid, window._rambamData, _guides.rambam];
  ['chitas_rambam_guide', 'chitas_tip_guide'].forEach(k => localStorage.removeItem(k));
  _guides.rambam = { 'Sales 9': { about: 'What it decides.', why: { 2: 'Because.' }, takeaways: ['One'] } };
  window._rambamData = { chapters: [{ title: 'Sales 9', chapter: 9, en: ['a', 'b'], he: ['א', 'ב'], notes: [] }] };
  _rv.sid = 'rambam'; _renderRambamContent();
  const el = document.getElementById('native-reader-content');
  const look = () => [el.querySelectorAll('.tz-guide').length, !!el.querySelector('.rb-why'), !!el.querySelector('#tz-tip')];
  const r = [look()];
  _buildSettingsSectionOpts('rambam');
  r.push(/Guide|summary/i.test(document.getElementById('rs-section-opts').textContent));
  _toggleReaderOpt('rambam', 'guide');            // the chip: everything off, and the tip gone for good
  r.push(look());
  _toggleReaderOpt('rambam', 'guide');
  r.push(look());
  ['chitas_rambam_guide', 'chitas_tip_guide'].forEach(k => localStorage.removeItem(k));
  [_rv.sid, window._rambamData, _guides.rambam] = keep; el.innerHTML = '';
  return r;
}, [[2, true, true], false, [0, false, false], [2, true, false]]);

await check('Rambam: Classic, each halacha one paragraph; or (in the gear) In parts, the long ones numbered', () => {
  const keep = [_rv.sid, window._rambamData];
  localStorage.setItem('chitas_lang_rambam', 'he'); localStorage.removeItem('chitas_rambam_parts');
  const long = 'מלה '.repeat(20);
  window._rambamData = { chapters: [{ title: 'Sales 9', chapter: 9, en: ['word '.repeat(20) + '\uE00A' + 'word '.repeat(20)], he: [long + long], notes: [], paras: { 0: { he: [long, long], en: [1, 1] } } }] };
  _rv.sid = 'rambam'; _renderRambamContent();
  const el = document.getElementById('native-reader-content');
  const look = () => [el.querySelectorAll('.rb-hn sub').length, el.querySelectorAll('[data-u^="r"]').length];
  const r = [look()];
  _setRbLayout('parts');
  r.push(look(), [...document.querySelectorAll('#rs-section-opts .tz-seg button')].filter(b => /Classic|In parts/.test(b.textContent)).map(b => b.textContent + (b.classList.contains('on') ? '*' : '')).join());
  localStorage.removeItem('chitas_rambam_parts'); localStorage.setItem('chitas_lang_rambam', 'en');
  [_rv.sid, window._rambamData] = keep; el.innerHTML = '';
  return r;
}, [[0, 1], [2, 2], 'Classic,In parts*']);

await check('Rambam: the translation\'s own paragraph breaks (<br> on Sefaria) show as paragraphs, not run together', () => {
  localStorage.setItem('chitas_rambam_parts', 'on');   // the parts view (Classic is one paragraph)
  localStorage.setItem('chitas_lang_rambam', 'en');
  const en = _cleanHtml(_keepParas('A rule.<br>What is implied? A case.<br><br>Different rules apply.<br>'), []);
  window._rambamData = { chapters: [{ title: 'Sales 9', chapter: 9, en: [en], he: ['א'], notes: [] }] };
  _rv.sid = 'rambam'; _renderRambamContent();
  const el = document.getElementById('native-reader-content');
  const r = [el.querySelectorAll('.rb-para').length, [...el.querySelectorAll('.rb-en')].map(e => e.textContent)];
  el.innerHTML = '';
  return r;
}, [2, ['A rule.', 'What is implied? A case.', 'Different rules apply.']]);

await check('Rambam "Both": the Hebrew split to match the English paragraphs, each pair in its own row; a split that doesn\'t fit this text is ignored', async () => {
  localStorage.setItem('chitas_rambam_parts', 'on');   // the parts view (Classic is one paragraph)
  localStorage.setItem('chitas_lang_rambam', 'both');
  const en = [_cleanHtml(_keepParas('A rule.<br>What is implied? A case.<br>And more.'), []), _cleanHtml(_keepParas('One.<br>Two.'), [])];
  const he = ['כְּלָל. כֵּיצַד? מַעֲשֶׂה. וְעוֹד.', 'אחת. שתים.'];
  const answer = { halachot: { 1: { he: ['כְּלָל.', 'כֵּיצַד? מַעֲשֶׂה. וְעוֹד.'], en: [1, 2] }, 2: { he: ['אחת.', 'לא זה הטקסט'], en: [1, 1] } } };
  const { paras, guide } = await _rambamParas(Promise.resolve({ ...answer, guide: { about: 'AI line', heads: [[1, 'AI heading']], notes: { 1: { text: 'Plain words.', term: 'A term: its meaning.' } } } }), en, he);
  window._rambamData = { chapters: [{ title: 'No Written Guide 9', chapter: 9, en, he, notes: [], paras, aiGuide: guide }] };
  _rv.sid = 'rambam'; _renderRambamContent();
  const el = document.getElementById('native-reader-content');
  const rows = [...el.querySelectorAll('.rf-body.rd-he')].map(p => { const c = p.cloneNode(true); c.querySelectorAll('.rd-vn').forEach(n => n.remove()); return c.textContent.trim(); });
  const r = [Object.keys(paras), rows, el.querySelectorAll('.rf-body:not(.rd-he) .rb-para').length,
    el.querySelector('.tz-gt')?.textContent, el.querySelector('.rb-h')?.textContent, el.querySelector('.rb-pw')?.textContent, !!el.querySelector('.rb-pw-ai')];
  el.innerHTML = '';
  return r;
}, [['0'], ['כְּלָל.', 'כֵּיצַד? מַעֲשֶׂה. וְעוֹד.', 'אחת. שתים.'], 2, 'AI line', 'AI heading', 'Plain words.A term: its meaning.', true]);

await check('Rambam note with only a term and a source: the source comes after the term, not on a line above it', () => {
  localStorage.setItem('chitas_lang_rambam', 'en');
  const notes = { 1: { text: '', term: 'A protest: told beforehand.', src: 'Steinsaltz', ref: 'Steinsaltz on Mishneh Torah, Testimony 3:8:1' },
                  2: { text: 'Plain words.', term: '', src: 'Steinsaltz', ref: 'Steinsaltz on Mishneh Torah, Testimony 3:7:3' } };
  window._rambamData = { chapters: [{ title: 'No Written Guide 9', chapter: 9, en: ['One.', 'Two.'], he: ['אחת.', 'שתים.'], notes: [], aiGuide: { notes } }] };
  _rv.sid = 'rambam'; _renderRambamContent();
  const el = document.getElementById('native-reader-content');
  const r = [...el.querySelectorAll('.rb-pw')].map(b => b.textContent);
  el.innerHTML = '';
  return r;
}, ['A protest: told beforehand. Steinsaltz', 'Plain words. Steinsaltz']);

await check('Rambam word notes sit on their words: a dotted line in the English and Hebrew, a tap opens the meaning; words not found stay in the box', () => {
  const notes = {
    1: { text: 'Why he stays pure.', term: "S'gan: the deputy. Anointed for war: the kohen of the army.", src: 'Steinsaltz', ref: 'Steinsaltz on Mishneh Torah, Mourning 3:9:5',
      at: [{ en: "s'gan", he: 'סגן', term: "S'gan: the deputy." }, { en: 'the priest anointed to lead the army', he: 'משוח מלחמה', term: 'Anointed for war: the kohen of the army.' }] },
    2: { text: '', term: 'Nasi: the head of the Sanhedrin.', at: [{ en: 'nasi', he: 'נשיא' }] },
    3: { text: '', term: 'Miggo: believed, since he could have said more.', at: [{ en: 'not in this text' }] },
  };
  const en = ['When a <i>s’gan</i> and [the] priest anointed to lead the army meet.', 'When a <i>nasi</i> dies.', 'He is believed.'];
  const he = ['וְסְגָן עִם מְשׁוּחַ מִלְחָמָה שֶׁפָּגְעוּ', 'נָשִׂיא שֶׁמֵּת', 'נאמן'];
  const run = lang => {
    localStorage.setItem('chitas_lang_rambam', lang);
    window._rambamData = { chapters: [{ title: 'No Written Guide 9', chapter: 9, en, he, notes: [], aiGuide: { notes } }] };
    _rv.sid = 'rambam'; _renderRambamContent();
    const el = document.getElementById('native-reader-content');
    // a phrase across the translator's additions is in several pieces: one word note, one line
    const words = [];
    el.querySelectorAll('.rb-w').forEach(w => { const k = (w.closest('.rd-he') ? 'he' : 'en') + w.dataset.w, t = w.textContent.replace(/[\u0591-\u05C7]/g, ''), x = words.find(z => z.k === k); x ? x.t += t : words.push({ k, t }); });
    words.forEach((x, i) => words[i] = x.k.slice(0, 2) + ':' + x.t.trim());
    const boxes = [...el.querySelectorAll('.rb-pw')].map(b => b.textContent);
    return { el, words, boxes };
  };
  const both = run('both');
  both.el.querySelector('.rd-he .rb-w').click();   // the Hebrew word opens the same meaning
  const pop = document.getElementById('rambam-note-popup');
  const shown = [pop.querySelector('.rn-label')?.textContent, pop.querySelector('.rn-text')?.textContent, both.el.querySelectorAll('.rb-w.on').length];
  _hideRambamNote();
  const heOnly = run('he');
  heOnly.el.innerHTML = '';
  return [both.words, both.boxes, shown, heOnly.words.length, heOnly.boxes];
}, [['en:s\u2019gan', 'en:the priest anointed to lead the army', 'he:וסגן', 'he:משוח מלחמה', 'en:nasi', 'he:נשיא'],
    ['Why he stays pure. Steinsaltz', 'Miggo: believed, since he could have said more.'],
    ["S'gan", 'The deputy.', 2], 3, ['Why he stays pure. Steinsaltz', 'Miggo: believed, since he could have said more.']]);

await check('Rambam explanations sit on the words they explain: a dotted line, a tap opens the question and answer; not found stays in the box', () => {
  const notes = {
    '1': { q: "Isn't the later date a lie?", text: 'A later date is allowed.', term: '', on: { en: 'the document is acceptable', he: 'השטר כשר' }, src: 'Steinsaltz', ref: 'Steinsaltz on Mishneh Torah, Testimony 19:3:1' },
    '2': { q: 'Why?', text: 'Stays in the box.', term: '', on: { en: 'not in this text', he: 'אין כאן' } },
  };
  localStorage.setItem('chitas_lang_rambam', 'he');
  window._rambamData = { chapters: [{ title: 'No Written Guide 9', chapter: 9, en: ['So the document is acceptable.', 'He is believed.'], he: ['הַשְּׁטָר כָּשֵׁר', 'נאמן'], notes: [], aiGuide: { notes } }] };
  _rv.sid = 'rambam'; _renderRambamContent();
  const el = document.getElementById('native-reader-content');
  const words = [...el.querySelectorAll('.rb-w')].map(w => w.textContent.replace(/[\u0591-\u05C7]/g, ''));
  const boxes = [...el.querySelectorAll('.rb-pw')].map(b => b.textContent);
  el.querySelector('.rb-w').click();
  const pop = document.getElementById('rambam-note-popup');
  const shown = [pop.querySelector('.rn-label')?.textContent, pop.querySelector('.rn-text')?.textContent, pop.querySelector('.rb-src')?.textContent];
  _hideRambamNote(); el.innerHTML = '';
  return [words, boxes, shown];
}, [['השטר כשר'], ['Stays in the box.'], ["Isn't the later date a lie?", 'A later date is allowed.', 'Steinsaltz']]);

await check('Chumash: a day with no line written ahead → the line made on the spot (/api/chumash-guide), kept on the phone, asked for once', async () => {
  const iso = '2026-12-28', day = getChumashDay(new Date(iso + 'T12:00:00'));
  localStorage.removeItem('chitas_chguide_' + day.ref);
  const realFetch = window.fetch, asked = [];
  window.fetch = u => { if (String(u).includes('chumash-guide')) asked.push(String(u)); return Promise.resolve(new Response(JSON.stringify({ ref: day.ref, line: 'A line made on the spot.' }))); };
  const keepGuides = _guides.chumash;
  _guides.chumash = {};   // nothing written for this day
  window._chumashData = { torahChunks: [{ ref: day.ref, chapter: 1, startVerse: 1, en: ['In the beginning.'], he: ['בראשית'] }], rashiMap: {} };
  _rv.sid = 'chumash'; _rv.iso = iso; _renderChumashContent();
  const el = document.getElementById('native-reader-content');
  const before = el.querySelector('.tz-gt')?.textContent || '';
  await new Promise(r => setTimeout(r, 50));
  const after = el.querySelector('.tz-gt')?.textContent;
  _renderChumashContent();
  const r = [before, after, asked.length, asked[0]?.includes(encodeURIComponent(day.ref)) && asked[0]?.includes('parsha=' + encodeURIComponent(day.parsha)), localStorage.getItem('chitas_chguide_' + day.ref)];
  window.fetch = realFetch; _guides.chumash = keepGuides; el.innerHTML = '';
  return r;
}, ['', 'A line made on the spot.', 1, true, 'A line made on the spot.']);

await check('Rambam guides written ahead (data/guides/rambam-ai.json): the Hebrew cut at the written starts (vowels ignored), the line, headings and notes used', () => {
  const ch = { title: 'Test Laws 1', chapter: 1, notes: [],
    en: [_cleanHtml(_keepParas('A rule.<br>What is implied? A case.<br>And more.'), [])],
    he: ['כְּלָל בִּשְׁבוּעוֹת. כֵּיצַד? מַעֲשֶׂה. וְעוֹד דָּבָר.'] };
  _rambamWritten(ch, { about: 'Written line', heads: [[1, 'Written heading']], notes: { 1: { text: 'Plain.', term: '' } }, splits: { 1: ['כיצד', 'ועוד דבר'] } });
  const missing = { title: 'Test Laws 2', chapter: 2, notes: [], en: [_cleanHtml(_keepParas('One.<br>Two.'), [])], he: ['אחת. שתים.'] };
  _rambamWritten(missing, { about: 'x', splits: { 1: ['לא כאן'] } });
  return [ch.paras[0], ch.aiGuide.about, ch.aiGuide.heads, ch.aiGuide.notes[1].text, Object.keys(missing.paras)];
}, [{ he: ['כְּלָל בִּשְׁבוּעוֹת.', 'כֵּיצַד? מַעֲשֶׂה.', 'וְעוֹד דָּבָר.'], en: [1, 1, 1] }, 'Written line', [[1, 'Written heading']], 'Plain.', []]);

await check('Tehillim "Both": each passuk side by side, English and Hebrew, no rules between', () => {
  window._tehillimData = { chapters: [{ psalmNum: 18, startVerse: 1, he: ['לַמְנַצֵּחַ', 'וַיֹּאמַר'], en: ['For the leader', 'And he said'] }], psalmLabel: 'Psalms 18–22', dayNum: 3 };
  localStorage.setItem('chitas_lang_tehillim', 'both');
  (_rv.sid = 'tehillim', _renderTehillimContent());
  const rows = [...document.querySelectorAll('#native-reader-content .th-chapter:not(#tehillim-personal *) .th-row')];
  return rows.map(r => [r.querySelector('.th-text .th-v').textContent, r.querySelector('.th-en').textContent, getComputedStyle(r).borderBottomStyle]);
}, [['א', '1For the leader', 'none'], ['ב', '2And he said', 'none']]);

await check('Tehillim looks like a printed Tehillim: chapter "יח.", day "יום ג", Hebrew verse letters', () => {
  window._tehillimData = { chapters: [{ psalmNum: 18, startVerse: 1, he: ['לַמְנַצֵּחַ', 'וַיֹּאמַר', 'יְהוָה'], en: [] }], psalmLabel: 'Psalms 18–22', dayNum: 3 };
  localStorage.setItem('chitas_lang_tehillim', 'he');
  (_rv.sid = 'tehillim', _renderTehillimContent());
  const c = document.querySelector('#native-reader-content .th-chapter:not(#tehillim-personal *)');   // the day's (personal chapters come first)
  return [c.querySelector('.th-ch-num').textContent, c.querySelector('.th-day').textContent,
          [...c.querySelectorAll('.th-v')].map(e => e.textContent), getComputedStyle(c.querySelector('.th-text')).textAlign];
}, ['יח.', 'יום ג', ['א', 'ב', 'ג'], 'justify']);

// Pretend /api/quiz: remembers what the app sent, answers with 4 questions
let quizRequest = null;
await page.route('**/api/quiz', route => {
  quizRequest = { body: route.request().postDataJSON(), auth: route.request().headers().authorization };
  route.fulfill({ json: { level: 'quick', questions: [
    { q: 'Q1 <img src=x onerror="window.__hacked=true">', options: ['a', 'b', 'c', 'd'], answer: 2, explanation: 'Because of c.', quote: 'the line about c' },
    { q: 'Q2', options: ['a', 'b', 'c', 'd'], answer: 0, explanation: 'E2', quote: 'q2' },
    { q: 'Q3', options: ['a', 'b', 'c', 'd'], answer: 1, explanation: 'E3', quote: 'q3' },
    { q: 'Q4', options: ['a', 'b', 'c', 'd'], answer: 3, explanation: 'E4', quote: 'q4' },
  ] } });
});

await check('quiz: pick a level, answer 4, see explanations and a review of misses', async () => {
  window.__hacked = false;
  window._fb = { saveUser: async () => {}, ...(window._fb || {}), getIdToken: async () => 'tok123' };
  user = { ...user, xp: 0, quizDone: {}, quizTotal: 0, quizCorrect: 0 };
  dayOffset = 0;
  openQuiz('chumash');
  const levels = document.querySelectorAll('#quiz-body .quiz-level').length;
  await _startQuiz('quick');
  selectAnswer(2);                                    // right
  const explained = document.getElementById('quiz-feedback').textContent.includes('Because of c.');
  nextQuestion(); selectAnswer(1);                    // wrong (answer is 0)
  nextQuestion(); selectAnswer(1);                    // right
  nextQuestion(); selectAnswer(3);                    // right
  nextQuestion();
  // Results: the score, every answer with its line, "Read it again" only on the missed one
  const ring = document.querySelector('.rv-ring b')?.textContent;
  const learned = [...document.querySelectorAll('.rv-item')].map(e => [e.querySelector('.rv-dot').classList.contains('ok'), e.querySelector('.rv-quote')?.textContent, !!e.querySelector('.rv-again')]);
  const first = [user.quizTotal, user.quizCorrect];
  await _startQuiz('quick'); [2, 0, 1, 3].forEach((a, i) => { selectAnswer(a); nextQuestion(); }); // a retry is for learning; not counted again
  return [levels, explained, ring, learned, first, [user.quizTotal, user.quizCorrect], user.quizDone.chumash, !!window.__hacked];
}, [2, true, '3/4', [[true, '“the line about c”', false], [false, '“q2”', true], [true, '“q3”', false], [true, '“q4”', false]], [4, 3], [4, 3], { quick: { r: 3, n: 4 } }, false]);

await check('Review on Today: a learned tile is ready to review, then says how it went', () => {
  closeQuiz(); dayOffset = 0;
  user.done = { chumash: true, tanya: true }; user.quizDone = { chumash: { quick: { r: 3, n: 4 } } };
  renderSectionsForOffset(dateISO(new Date()));
  const chip = id => document.querySelector('#card-' + id + ' .stile-rv')?.textContent || null;
  const ready = document.getElementById('review-ready');
  return [chip('chumash'), chip('tanya'), chip('tehillim'), chip('rambam'), ready.style.display, [...ready.querySelectorAll('.rr-t p:first-child')].map(p => p.textContent)];
}, ['Reviewed 3/4', 'Review · 4', null, null, 'block', ['Tanya is ready to review']]);

await check('the reader\'s Review button: "Review", then how it went', async () => {
  user.done = {}; user.quizDone = {};
  openChabadPanel('tanya'); await new Promise(r => setTimeout(r, 100));
  const label = () => document.getElementById('chabad-quiz-label').textContent + ' | ' + document.getElementById('chabad-quiz-btn').dataset.state;
  const r = [label()];
  _closeReaderNow();
  user.quizDone = { tanya: { quick: { r: 3, n: 4 }, deep: { r: 5, n: 6 } } };
  openChabadPanel('tanya'); await new Promise(r => setTimeout(r, 100));
  r.push(label()); _closeReaderNow();
  return r;
}, ['Review | todo', 'Reviewed 8/10 | done']);

await check('a quick review and a deep dive both count on the tile (3/4 + 5/6 = 8/10, not 3/4)', () => {
  user.done = { chumash: true }; user.quizDone = { chumash: { quick: { r: 3, n: 4 }, deep: { r: 5, n: 6 } } };
  renderSectionsForOffset(dateISO(new Date()));
  return document.querySelector('#card-chumash .stile-rv')?.textContent;
}, 'Reviewed 8/10');

await check('Review right after you learn: marking it in the reader offers the review', () => {
  user.done = {}; user.quizDone = {}; dayOffset = 0;
  document.getElementById('chabad-panel').style.display = 'flex';
  showConfirm('rambam', true);
  const box = document.getElementById('reader-next');
  const r = [box.querySelector('.rv-fresh h3')?.textContent, [...box.querySelectorAll('.rn-row button')].map(b => b.textContent)];
  closeChabadPanel();
  return r;
}, ['4 questions on what you just learned', ['Deep dive · 6', 'Home']]);

await check('quiz request sends today\'s exact Chumash ref and the sign-in token',
  () => getChumashAliyaRef(new Date()).split('|'), quizRequest && quizRequest.body.refs);
console.log(quizRequest.auth === 'Bearer tok123' && quizRequest.body.section === 'chumash' && quizRequest.body.level === 'quick'
  ? '  ✓ …with section, level and token' : (failed++, '  ✗ quiz request was ' + JSON.stringify(quizRequest)));

await check('the reader\'s menu lists today\'s four (what\'s done ticked) and moves from one to another', async () => {
  user = { ...user, done: { chumash: true } };
  openChabadPanel('tehillim'); await new Promise(r => setTimeout(r, 150));
  openReaderMenu(); await new Promise(r => setTimeout(r, 250));
  const rows = [...document.querySelectorAll('#reader-menu .rm-row')].slice(0, 4).map(r => r.querySelector('.rm-n').textContent + (r.querySelector('[aria-label=Learned]') ? ' ✓' : '') + (r.classList.contains('rm-cur') ? ' (now)' : ''));
  const label = document.querySelector('#reader-menu .rm-label').textContent;
  _readerMenuGo('tanya'); await new Promise(r => setTimeout(r, 300));
  const r = [rows, label, document.getElementById('chabad-panel-title').textContent, !document.getElementById('reader-menu')];
  _closeReaderNow();
  return r;
}, [['Chumash ✓', 'Tehillim (now)', 'Tanya', 'Rambam'], 'Chitas · 1 of 4 learned', 'Tanya', true]);

await check('the streak is a plain "N days in a row" (not a button), and not there at 0', () => {
  const sp = document.getElementById('streak-pill'), r = [sp.tagName];
  user.streak = 3; updateHeader(); r.push(sp.textContent, sp.style.display);
  user.streak = 1; updateHeader(); r.push(sp.textContent);
  user.streak = 0; updateHeader(); r.push(sp.style.display);
  return r;
}, ['SPAN', '3 days in a row', '', '1 day in a row', 'none']);

let feedbackSent = null;
await page.route('**/api/feedback', route => { feedbackSent = route.request().postDataJSON(); route.fulfill({ json: { sent: true } }); });
const fbCheck = (name, got, expected) => { if (JSON.stringify(got) === JSON.stringify(expected)) console.log('  ✓', name); else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', got); } };
let thanks = await page.evaluate(async () => {
  openFeedback('feedback');
  document.getElementById('fb-msg').value = 'Love it';
  document.getElementById('fb-email').value = 'me@example.com';
  await _sendFeedback('feedback');
  const t = document.querySelector('#feedback-modal #fb-body').textContent;
  document.getElementById('feedback-modal').remove();
  return t.startsWith('Thank you') && t.includes('will answer');
});
fbCheck('Send feedback (Profile): the message and email go to /api/feedback, then a thank-you',
  [feedbackSent?.kind, feedbackSent?.message, feedbackSent?.email, feedbackSent && 'context' in feedbackSent, thanks], ['feedback', 'Love it', 'me@example.com', false, true]);
await page.evaluate(async () => {
  openChabadPanel('tanya'); await new Promise(r => setTimeout(r, 200));
  document.querySelector('#reader-settings-popover .rs-report').click();
  document.getElementById('fb-msg').value = 'A word is missing';
  await _sendFeedback('mistake');
  document.getElementById('feedback-modal').remove(); _closeReaderNow();
});
fbCheck('Report a mistake (reader\'s gear): sends what was being read and the day',
  [feedbackSent?.kind, feedbackSent?.context?.reading.startsWith('Tanya'), /^\d{4}-\d{2}-\d{2}$/.test(feedbackSent?.context?.day)], ['mistake', true, true]);
feedbackSent = null;
const short = await page.evaluate(async () => {
  openFeedback('feedback'); document.getElementById('fb-msg').value = 'a';
  await _sendFeedback('feedback');
  const e = document.getElementById('fb-err').textContent; document.getElementById('feedback-modal').remove(); return e;
});
fbCheck('too short: says so and sends nothing', [feedbackSent, short], [null, 'Please write a few words.']);

// ── Light and dark: Automatic follows the phone ───────────────────────────
console.log('Appearance:');
const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
const pressed = () => page.evaluate(() => [...document.querySelectorAll('.th-seg')].map(g => g.querySelector('[aria-pressed=true]')?.dataset.th));
await page.evaluate(() => setThemePref('auto'));
// (the phone's change reaches the app as an event: waited for, up to 2 s, not a fixed 100 ms that a busy machine can miss)
const themeIs = dark => page.waitForFunction(d => document.documentElement.classList.contains('dark') === d, dark, { timeout: 2000 }).catch(() => {});
await page.emulateMedia({ colorScheme: 'dark' }); await themeIs(true);
let th = [await isDark(), await pressed()];
await page.emulateMedia({ colorScheme: 'light' }); await themeIs(false);
th.push(await isDark());
if (JSON.stringify(th) !== JSON.stringify([true, ['auto', 'auto'], false])) { failed++; console.log('  ✗ Automatic: got', th); }
else console.log('  ✓ Automatic follows the phone, also when it changes while the app is open');
await check('Light stays light when the phone goes dark, and is kept; both controls (Profile, reader) show it', async () => {
  setThemePref('light');
  return [localStorage.getItem('chitas_theme'), document.documentElement.classList.contains('light')];
}, ['light', true]);
await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(100);
th = [await isDark(), await pressed()];
await page.evaluate(() => setThemePref('auto'));
th.push(await isDark(), await page.evaluate(() => localStorage.getItem('chitas_theme')));
if (JSON.stringify(th) !== JSON.stringify([false, ['light', 'light'], true, null])) { failed++; console.log('  ✗ Light / back to Automatic: got', th); }
else console.log('  ✓ …and Automatic again forgets the choice and follows the phone');
await page.emulateMedia({ colorScheme: 'light' });

// ── A brand-new visitor, in a fresh page ───────────────────────────────────
console.log('New visitor (signed out):');
const page2 = await browser.newPage();
await page2.clock.install({ time: noonToday() });
page2.on('pageerror', e => pageErrors.push(e.message));
await page2.route(u => !u.href.startsWith(url), r => r.abort());
await page2.goto(url, { waitUntil: 'load' });
async function check2(name, fn, expected) {
  let actual;
  try { actual = await page2.evaluate(fn); } catch (e) { actual = 'THREW: ' + e.message.split('\n')[0]; }
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}

await check2('first visit shows ONE welcome screen (no forced sign-in)', () => {
  const vis = id => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none'; };
  return [vis('onboarding'), vis('ob-welcome'), vis('main-app'), document.querySelectorAll('#onboarding button').length];
}, [true, true, false, 2]);

await check2('"Start learning" opens the app right away, Rambam defaults to 3 chapters', async () => {
  obStartGuest();
  await new Promise(r => setTimeout(r, 300));
  const vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
  return [vis('main-app'), vis('onboarding'), user.uid, user.started, user.rambamTrack, user.rambamTrackAsked];
}, [true, false, '', true, '3', false]);

await check2('first time opening Rambam asks which track you learn', () => {
  schedule = schedule || {};
  schedule.rambam = schedule.rambam || { id: 'rambam', label: 'Rambam', color: '#1DB954', subtitle: '', chabadUrl: '' };
  openChabadPanel('rambam');
  const m = document.getElementById('rambam-track-modal');
  const r = [!!m, !!m && m.textContent.includes('Which Rambam do you learn?')];
  m?.remove();
  return r;
}, [true, true]);

await check2('quiz while signed out → asks to sign in (not an error)', () => {
  schedule.chumash = schedule.chumash || { id: 'chumash', label: 'Chumash', color: '#F0A500', subtitle: '' };
  openQuiz('chumash');
  const r = [getComputedStyle(document.getElementById('signin-sheet')).display, document.getElementById('signin-title').textContent];
  closeSignIn();
  return r;
}, ['flex', 'Sign in to review']);

await check2('after the first section, no sign-in pop-up (that ask comes on the 3rd day)', async () => {
  schedule.tehillim = schedule.tehillim || { id: 'tehillim', label: 'Tehillim', color: '#4A9EFF', subtitle: '' };
  markDone('tehillim');
  await new Promise(r => setTimeout(r, 2100));
  return [!!user.done.tehillim, getComputedStyle(document.getElementById('signin-sheet')).display];
}, [true, 'none']);

await check2('sign-in ask: due on the 3rd day after starting, once more a week later, then never', () => {
  const keep = [user.since, user.signinAsk], today = dateISO(appNow());
  const due = (since, ask) => { user.since = since; user.signinAsk = ask; return _siDue(); };
  const r = [due(today, undefined), due(_isoPlus(today, -1), undefined), due(_isoPlus(today, -2), undefined),
    due(_isoPlus(today, -30), { n: 1, d: _isoPlus(today, -6) }), due(_isoPlus(today, -30), { n: 1, d: _isoPlus(today, -7) }),
    due(_isoPlus(today, -30), { n: 2, d: '2020-01-01' })];
  [user.since, user.signinAsk] = keep;
  return r;
}, [false, false, true, false, true, false]);

await check2('sign-in ask: the messages type in, then the buttons; Maybe later closes it', async () => {
  openSigninAsk();
  await new Promise(r => setTimeout(r, 5200));
  const m = document.getElementById('si-ask');
  const r = [m.querySelectorAll('.si-bub:not(.si-dots)').length, m.querySelectorAll('.si-list li.on').length, m.querySelector('#si-acts').classList.contains('on'), !!m.querySelector('.si-gg')];
  m.querySelector('.si-later').click();
  await new Promise(r => setTimeout(r, 300));
  return [...r, !document.getElementById('si-ask')];
}, [3, 5, true, true, true]);

await check2('profile says progress is only on this phone, no "Sign out"', () => {
  switchTab('profile');
  const vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
  const r = [vis('ps-guest-row'), vis('ps-signout-row')];
  closeProfileSheet();
  return r;
}, [true, false]);

await check2('signing in keeps what was done signed out and adds the account\'s history', async () => {
  const y = new Date(); y.setDate(y.getDate() - 3);
  const iso = dateISO(y);
  window._fb = { ...(window._fb || {}),
    loadUser: async () => ({ name: 'Mendy', rambamTrack: '1', xp: 200, lastDate: iso, done: {}, pastDone: { [iso]: { chumash: true } } }),
    saveUser: async () => {}, getIdToken: async () => 't', fetchLeaderboard: async () => [] };
  await new Promise(r => setTimeout(r, 120)); // bootApp registers its sign-in handler once _fb exists
  openSignIn('streak');
  await window._fb._onAuthReady({ uid: 'acc1', displayName: 'Mendy C', photoURL: '' });
  await new Promise(r => setTimeout(r, 450));   // the sheet slides away first (280ms), then it's hidden
  return [user.uid, user.name, user.rambamTrack, user.rambamTrackAsked, !!user.done.tehillim, !!user.pastDone[iso]?.chumash,
    getComputedStyle(document.getElementById('signin-sheet')).display];
}, ['acc1', 'Mendy', '1', true, true, true, 'none']);

// ── Firebase blocked (ad blocker / offline): the app must still start ─────
await check2('Delete everything (no account): the phone is cleared and the welcome screen shows', async () => {
  localStorage.setItem('chitas_test_key', '1');
  openDeleteAccount();
  const asked = document.querySelector('#del-sheet .del-t')?.textContent;
  await deleteAccount();
  const vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
  return [asked, localStorage.getItem('chitas_test_key'), localStorage.getItem('chitas_v78'), vis('onboarding'), vis('main-app')];
}, ['Delete everything on this phone?', null, null, true, false]);

console.log('Firebase blocked:');
const page3 = await browser.newPage();
await page3.clock.install({ time: noonToday() });
await page3.route(u => !u.href.startsWith(url), r => r.abort());
await page3.addInitScript(() => localStorage.setItem('chitas_v78', JSON.stringify({ uid: 'u1', name: 'M', rambamTrack: '3', done: {}, pastDone: {} })));
await page3.goto(url, { waitUntil: 'load' });
await page3.waitForTimeout(4500);
const started = await page3.evaluate(() => getComputedStyle(document.getElementById('main-app')).display !== 'none' && (schedule !== null || document.body.innerText.includes('Schedule unavailable')));
if (started) console.log('  ✓ a signed-in user\'s app still opens when Firebase can\'t load');
else { failed++; console.log('  ✗ app stuck on Loading when Firebase can\'t load'); }

console.log('In the app (a pretend phone):');
await check('in a browser, Profile has no "On this phone"', () => { switchTab('profile'); return document.getElementById('ps-phone').style.display; }, 'none');
await check('in a browser, Profile offers "Sponsor a day of learning" (paying is on the website)', () => { renderProfile(); const r = document.getElementById('ps-sponsor-row'); return [getComputedStyle(r).display !== 'none', r.getAttribute('href')]; }, [true, '/sponsor/']);
await page.evaluate(() => {
  window.__calls = [];
  const log = (name, ret) => a => { window.__calls.push([name, a]); return Promise.resolve(ret); };
  window.__pending = [];
  window.Capacitor = { isNativePlatform: () => true, Plugins: {
    Haptics: { impact: log('impact'), notification: log('notification') },
    LocalNotifications: {
      requestPermissions: log('permission', { display: 'granted' }),
      getPending: async () => ({ notifications: window.__pending }),
      cancel: async a => { window.__calls.push(['cancel', a]); window.__pending = []; },
      schedule: async a => { window.__calls.push(['schedule', a]); window.__pending = a.notifications.map(n => ({ id: n.id })); },
      addListener: (ev, f) => { window.__tap = f; },
    } } };
});
await check('in the app, Profile shows Reminders (off) and touch feedback', () => { localStorage.removeItem('chitas_reminders'); localStorage.removeItem('chitas_reminder'); renderProfile(); return [document.getElementById('ps-phone').style.display, document.getElementById('ps-rem-sub').textContent, document.getElementById('ps-hap-sw').getAttribute('aria-checked')]; }, ['', 'Off', 'true']);
await check('in the app, no Sponsor row (Apple\'s and Google\'s payment rules)', () => { renderProfile(); return getComputedStyle(document.getElementById('ps-sponsor-row')).display; }, 'none');
await check('an old single reminder becomes all four at its time', () => { localStorage.setItem('chitas_reminder', JSON.stringify({ on: true, time: '20:00' })); const t = _reminderTimes(); localStorage.removeItem('chitas_reminder'); return t; }, { chumash: '20:00', tehillim: '20:00', tanya: '20:00', rambam: '20:00' });
// Offline, as the rest of the test: another day's calendar isn't there (the route above doesn't reach the service worker)
await page.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => /sefaria\.org\/api\/calendars/.test(String(u)) ? Promise.reject(new Error('offline')) : f(u, o); });
await page.evaluate(() => { window.__sched = () => window.__calls.filter(c => c[0] === 'schedule').at(-1)?.[1].notifications || []; });
await page.evaluate(() => { window.wait = ms => new Promise(r => setTimeout(r, ms)); });
await check('the times offered: two usual ones, spread out, and around now (to the quarter hour)', () => [_remAskTimes(new Date(2026, 0, 1, 21, 10)), _remAskTimes(new Date(2026, 0, 1, 7, 20))],
  [[['Morning', '07:00'], ['Afternoon', '15:00'], ['Around now', '21:15']], [['Around now', '07:15'], ['Evening', '20:30'], ['Before bed', '22:00']]]);
await check('What\'s new: once, on Home, to someone who learned before; Next pages through, Done closes it; not again', async () => {
  document.getElementById('whats-new-sheet')?.remove(); clearInterval(_wnTimer); _wnTimer = null;
  closeMoment(); closeSignIn(); switchTab('learn');
  localStorage.removeItem('chitas_whatsnew'); const was = user.total; user.total = 5;
  _whatsNewQueue(); await wait(3600);
  const sheet = document.getElementById('whats-new-sheet');
  const got = [!!sheet, sheet?.querySelectorAll('.wn-pg').length === _wnItems().length + 1, localStorage.getItem('chitas_whatsnew') === WHATS_NEW.id];
  const pages = _wnItems().length + 1;   // + the opening
  for (let i = 1; i < pages; i++) sheet?.querySelector('#wn-next').click();
  got.push(sheet?.querySelector('#wn-next').textContent, sheet?.querySelectorAll('.wn-dots i')[pages - 1].classList.contains('on'));
  sheet?.querySelector('#wn-next').click(); await wait(300);
  got.push(!!document.getElementById('whats-new-sheet'));
  _whatsNewQueue(); await wait(3600);
  got.push(!!document.getElementById('whats-new-sheet'));
  user.total = was; return got;
}, [true, true, true, 'Done', true, false, false]);
await check('What\'s new: never to someone new (nothing learned yet), even after they learn today', async () => {
  clearInterval(_wnTimer); _wnTimer = null;
  localStorage.removeItem('chitas_whatsnew'); const was = [user.total, user.done, user.pastDone]; user.total = 0; user.done = {}; user.pastDone = {};
  _whatsNewQueue(); const marked = localStorage.getItem('chitas_whatsnew') === WHATS_NEW.id;
  user.total = 3; _whatsNewQueue(); await wait(3600);
  [user.total, user.done, user.pastDone] = was;
  return [marked, !!document.getElementById('whats-new-sheet')];
}, [true, false]);
await check('the ask: after a section is marked, once the screen is free; one tap puts all four at that time, then the phone asks', async () => {
  localStorage.removeItem('chitas_reminders'); localStorage.removeItem('chitas_rem_ask'); window.__calls = [];
  closeMoment(); closeSignIn(); switchTab('learn');   // left open by the checks before
  _remAskQueue('tehillim'); await wait(2600);
  const sheet = document.getElementById('rem-ask-sheet');
  const got = [!!sheet, sheet?.querySelectorAll('.rem-ask-time').length, sheet?.querySelector('.rem-ask-time.on span').textContent, sheet?.querySelector('.rem-ask-s').textContent, _remAskState().n];
  sheet.querySelector('.rem-ask-time.on').click(); await wait(150);
  const t = _reminderTimes();
  got.push(window.__calls[0]?.[0], new Set([t.chumash, t.tehillim, t.tanya, t.rambam]).size, !!t.chumash, !!document.getElementById('rem-ask-sheet'));
  return got;
}, [true, 3, 'Around now', 'Want a reminder tomorrow?', 1, 'permission', 1, true, false]);
await check('Not now: not again that day; once more on a later day; then never', async () => {
  localStorage.removeItem('chitas_reminders');
  _remAskQueue('tanya'); await wait(2600); const sameDay = !!document.getElementById('rem-ask-sheet');
  _remAskSave({ n: 1, d: '2000-01-01' }); _remAskQueue('tanya'); await wait(2600);
  const later = !!document.getElementById('rem-ask-sheet'); document.getElementById('rem-ask-sheet')?.remove();
  _remAskSave({ n: 2, d: '2000-01-01' }); _remAskQueue('tanya'); await wait(2600);
  return [sameDay, later, !!document.getElementById('rem-ask-sheet')];
}, [false, true, false]);
await check('turned off in the phone\'s settings: the Reminders sheet says so, with a way to Settings; the ask doesn\'t come', async () => {
  const LN = window.Capacitor.Plugins.LocalNotifications;
  LN.checkPermissions = async () => ({ display: 'denied' });
  openReminders(); await wait(80);
  const got = [document.querySelector('.rem-blocked p')?.textContent];
  document.getElementById('reminders-modal').remove();
  _remAskSave({ n: 0 }); _remAskQueue('tanya'); await wait(2600); got.push(!!document.getElementById('rem-ask-sheet'));
  delete LN.checkPermissions; await _remRefreshPerm();
  localStorage.setItem('chitas_rem_ask', JSON.stringify({ n: 2, d: '2000-01-01' }));
  return got;
}, ['Notifications are off for Chitas', false]);
await check('the reader\'s settings: this section\'s reminder (Off), turned on there around now, the time changed there; none in the side menu', async () => {
  localStorage.removeItem('chitas_reminders'); window.__calls = [];
  const btn = document.getElementById('chabad-mark-btn'); const keep = btn.dataset.sectionId; btn.dataset.sectionId = 'tanya';
  openReaderSettings(); const el = document.getElementById('rs-remind');
  const got = [el.hidden, el.querySelector('.rs-rem span').textContent];
  el.querySelector('[aria-label="Tanya reminder"]').click(); await wait(120);
  const now = _remAskTimes().find(x => x[0] === 'Around now')[1];
  got.push(_reminderTimes().tanya === now, el.querySelector('.rs-rem span').textContent, !!el.querySelector('input[type=time]'));
  await setReminderTime('tanya', '21:30'); got.push(el.querySelector('input[type=time]').value);
  closeReaderSettings(); btn.dataset.sectionId = keep; el.innerHTML = '';   // its switch shares the sheet's label
  _rv.sid = 'tanya'; openReaderMenu(true); got.push(!!document.querySelector('#reader-menu .rm-rem'), document.getElementById('reader-menu').textContent.includes('reminder'));
  document.getElementById('reader-menu').remove(); _rv.sid = null;
  localStorage.removeItem('chitas_reminders'); _reminderSig = null;
  return got;
}, [false, 'Off', true, 'Daily', true, '21:30', false, false]);
await check('turning Tanya on asks first, then puts its reminders on the phone, none on Shabbos', async () => {
  user.done = {}; window.__calls = [];
  openReminders();
  document.querySelector('[aria-label="Tanya reminder"]').click(); await new Promise(r => setTimeout(r, 80));
  const n = window.__sched();
  return [window.__calls[0][0], n.length >= 10, n.some(x => new Date(x.schedule.at).getDay() === 6), new Date(n.at(-1).schedule.at).getHours() + ':' + String(new Date(n.at(-1).schedule.at).getMinutes()).padStart(2, '0'), n.at(-1).title, n.at(-1).extra];
}, ['permission', true, false, '7:00', 'Tanya', { open: 'tanya' }]);
await check('on iPhone each reminder is a clock time on a date, so it follows the phone\'s timezone after a flight', async () => {
  const was = window.Capacitor.getPlatform; window.Capacitor.getPlatform = () => 'ios'; _reminderSig = null;
  await _syncReminders(); const n = window.__sched().at(-1);
  window.Capacitor.getPlatform = was; _reminderSig = null; await _syncReminders();
  return [Object.keys(n.schedule).sort(), n.schedule.on.hour + ':' + String(n.schedule.on.minute).padStart(2, '0')];
}, [['allowWhileIdle', 'on'], '7:00']);
await check('a quick pick moves it; the sheet shows the choice', async () => {
  window.__calls = []; document.querySelector('.rem-row .tz-opt:nth-child(2)').click(); await new Promise(r => setTimeout(r, 80));
  return [new Date(window.__sched().at(-1).schedule.at).getHours() + ':' + new Date(window.__sched().at(-1).schedule.at).getMinutes(), document.querySelector('.rem-row .tz-opt.on').textContent];
}, ['8:30', 'After Shacharis']);
await check('turning the time wheel keeps it open (no redraw), and the reminder follows once it rests', async () => {
  const input = document.querySelector('.ps-time'); window.__calls = [];
  await setReminderTime('tanya', '21:15', true); await setReminderTime('tanya', '21:20', true);
  const same = document.querySelector('.ps-time') === input;
  await new Promise(r => setTimeout(r, 900));
  const at = new Date(window.__sched().at(-1).schedule.at);
  const got = [same, _reminderTimes().tanya, at.getHours() + ':' + at.getMinutes()];
  await setReminderTime('tanya', '08:30');   // back as it was, for the checks after
  return got;
}, [true, '21:20', '21:20']);
await check('two sections at one time come as one, saying what\'s waiting', async () => {
  await setReminderTime('tehillim', '08:30'); await new Promise(r => setTimeout(r, 80));
  const x = window.__sched().at(-1); return [x.title, /^Tehillim \d/.test(x.body), / · Tanya(: \d+ \w+)?$/.test(x.body), x.threadIdentifier];
}, ['Tehillim and Tanya', true, true, 'chitas']);
await check('reminder words: the Hebrew date for all four, the named day, what\'s left, and Hayom Yom\'s own words', async () => {
  const d = new Date(2026, 10, 29, 8, 30), saved = user.done;
  const all = await _reminderText({ at: d, sections: ['chumash', 'tehillim', 'tanya', 'rambam'] });
  const plain = await _reminderText({ at: new Date(2026, 10, 23, 8, 30), sections: ['chumash', 'tehillim', 'tanya', 'rambam'] });
  const now = new Date(); now.setHours(23, 0);
  user.done = { chumash: true, tehillim: true, tanya: true };
  const last = await _reminderText({ at: now, sections: ['rambam'] });
  user.done = { chumash: true };
  const two = await _reminderText({ at: now, sections: ['tanya', 'rambam'] });
  user.done = saved;
  const hy = await _reminderText({ at: d, sections: ['hayomYom'] });
  return [all.title, plain.title, plain.body.startsWith('Vayishlach · Yaakov wrestles with an angel until dawn.\nTehillim '), last.title.split(' · ')[0], two.title, hy.title, hy.body.length > 20 && hy.body !== 'Today\'s thought'];
}, ['Chitas · Yud-Tes Kislev', 'Chitas · 13 Kislev', true, 'Last one today: Rambam', 'Tanya and Rambam left today', 'Hayom Yom · Yud-Tes Kislev', true]);
await check('a reminder for one section: where you are on top, the day\'s short teaser below (data/guides/reminders.json); none written → as before', async () => {
  const ch = await _reminderText({ at: new Date(2026, 10, 23, 8, 30), sections: ['chumash'] });
  const keep = _teasers;
  _teasers = Promise.resolve({ chumash: {}, rambam: {}, tanya: {} });
  const none = await _reminderText({ at: new Date(2026, 10, 23, 8, 30), sections: ['chumash'] });
  const savedRef = schedule.rambam.sefariaRef, savedTrack = user.rambamTrack, savedDone = user.done;
  user.done = {}; user.rambamTrack = '3';
  schedule.rambam.sefariaRef = 'Mishneh Torah, Sales 13-15';
  _teasers = Promise.resolve({ rambam: { 'Sales 13': 'Overcharging, and when it doesn\'t count.' } });
  const rb = await _reminderText({ at: new Date(), sections: ['rambam'] });
  _teasers = keep; schedule.rambam.sefariaRef = savedRef; user.rambamTrack = savedTrack; user.done = savedDone;
  return [ch.title, ch.body, none.title, none.body, rb.body];
}, ['Chumash · Vayishlach, Sheni', 'Yaakov wrestles with an angel until dawn.', 'Chumash', 'Vayishlach, Sheni', 'Overcharging, and when it doesn\'t count.']);
await check('a reminder for several: a line for each section, label · its line; one without a line keeps its short form; none written → the list as before', async () => {
  const savedRef = schedule.rambam.sefariaRef, savedTrack = user.rambamTrack, savedDone = user.done, keep = _teasers;
  user.done = {}; user.rambamTrack = '3';
  schedule.rambam.sefariaRef = 'Mishneh Torah, Sales 13-15';
  _teasers = Promise.resolve({ chumash: {}, tanya: {}, rambam: { 'Sales 13': 'Overcharging, and when it doesn\'t count.' } });
  const two = await _reminderText({ at: new Date(), sections: ['tanya', 'rambam'] });
  _teasers = Promise.resolve({ chumash: {}, rambam: {}, tanya: {} });
  const bare = await _reminderText({ at: new Date(), sections: ['tanya', 'rambam'] });
  _teasers = keep; schedule.rambam.sefariaRef = savedRef; user.rambamTrack = savedTrack; user.done = savedDone;
  const lines = two.body.split('\n');
  return [lines.length, /^Tanya/.test(lines[0]), lines[1], bare.body.includes('\n')];
}, [2, true, 'Rambam · Overcharging, and when it doesn\'t count.', false]);
await check('a reminder for a later day: that day\'s Tanya (Hebrew date) and Rambam (Hebrew names), with their lines, not just "Tanya · Rambam"', async () => {
  const savedTrack = user.rambamTrack, keep = _teasers;
  user.rambamTrack = '3';
  const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(9, 0, 0, 0);
  _dayRefsMem[dateISO(d)] = Promise.resolve({ tanya: 'Tanya, Part I; Likkutei Amarim 4:5', r3: ['Mishneh Torah, Inheritances 9-11'], r1: ['Mishneh Torah, Ritual Slaughter 14'] });
  _teasers = Promise.resolve({ chumash: {}, tanya: { 'Likkutei Amarim 4|5|8': 'Why Torah and mitzvos are higher than the soul.' }, rambam: {} });
  const withLine = await _reminderText({ at: d, sections: ['tanya', 'rambam'] });
  _teasers = Promise.resolve({ chumash: {}, tanya: {}, rambam: {} });
  const noLine = await _reminderText({ at: d, sections: ['tanya', 'rambam'] });
  const h = _hebDay(d);
  delete _dayRefsMem[dateISO(d)]; _teasers = keep; user.rambamTrack = savedTrack;
  return [withLine.body, noLine.body === 'Tanya: ' + h.n + ' ' + _hebMonth(h.m) + ' · Rambam: Hilchos Nachalos 9-11'];
}, ['Tanya · Why Torah and mitzvos are higher than the soul.\nRambam: Hilchos Nachalos 9-11', true]);
await check('nothing changed: the phone is left alone', async () => { window.__calls = []; _refreshUI(); await new Promise(r => setTimeout(r, 80)); return window.__calls.length; }, 0);
await check('Tanya learned today: today\'s reminder is only Tehillim now', async () => {
  await setReminderTime('tanya', '23:58'); await setReminderTime('tehillim', '23:58');
  const todayId = () => { const d = new Date(); return +(d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')) * 100; };
  user.done = { tanya: true }; _refreshUI(); await new Promise(r => setTimeout(r, 80));
  const t = window.__sched().find(n => n.id === todayId());
  return isRestDay(new Date()) || isRestDay(new Date(Date.now() + 864e5)) || new Date().getHours() >= 23 ? 'Tehillim' : t && t.title;
}, 'Tehillim');
await check('turning them all off clears the phone', async () => { await setReminderTime('tanya', null); await setReminderTime('tehillim', null); await new Promise(r => setTimeout(r, 80)); document.getElementById('reminders-modal')?.remove(); return [window.__pending.length, document.getElementById('ps-rem-sub').textContent]; }, [0, 'Off']);
await check('tapping a reminder opens what it was about', async () => {
  window.__tap({ notification: { extra: { open: 'tehillim' } } }); await new Promise(r => setTimeout(r, 200));
  const opened = [document.getElementById('chabad-panel').style.display, _rv.sid];
  _closeReaderNow();
  window.__tap({ notification: { extra: { omer: 9 } } });
  const omer = document.getElementById('om-title')?.textContent; document.getElementById('omer-modal')?.remove();
  return [...opened, omer];
}, ['flex', 'tehillim', 'Night 9 of the Omer']);
await check('a reminder that hasn\'t matched a week: one kind question on Today', async () => {
  localStorage.setItem('chitas_reminders', JSON.stringify({ rambam: '15:00' })); localStorage.removeItem('chitas_rem_nudge');
  const pd = {}; for (let k = 1; k <= 12; k++) { const d = new Date(); d.setDate(d.getDate() - k); pd[dateISO(d)] = { chumash: true }; }
  user.pastDone = pd; dayOffset = 0; _renderReminderNudge();
  const el = document.getElementById('rem-nudge'); const shown = [el.style.display, el.querySelector('.wb-t').textContent];
  el.querySelectorAll('.wb-go')[1].click();
  const after = el.style.display;
  localStorage.removeItem('chitas_reminders'); user.pastDone = {};
  return [...shown, after];
}, ['block', 'Your Rambam reminder', 'none']);
await check('touch feedback uses the phone: a medium tap, a light tick, and success for the day done', () => { window.__calls = []; haptic('tap'); haptic('select'); haptic('done'); return window.__calls.map(c => c[0] + ' ' + JSON.stringify(c[1])); }, ['impact {"style":"MEDIUM"}', 'impact {"style":"LIGHT"}', 'notification {"type":"SUCCESS"}']);
await check('touch feedback off: nothing', () => { setHaptics(false); window.__calls = []; haptic('tap'); const n = window.__calls.length; setHaptics(true); return [n, document.getElementById('ps-hap-sw').getAttribute('aria-checked')]; }, [0, 'true']);
await page.evaluate(() => { delete window.Capacitor; user.done = {}; });
// The Tanya's opening pages (19 to 23 Kislev): no chapters, so they're read in their own order.
// The text is Sefaria's own (the app's service worker fetches it; the test can't stand in for it).
await check('Tanya on 19 to 23 Kislev: the title page, approbations and foreword, each day just its part, in small pieces with a guide', async () => {
  const B = 'Tanya,_Part_I;_Likkutei_Amarim,_';
  const day = async (iso, todayUrl, tomorrowUrl) => {
    await _loadTanyaOpening(iso, { todayUrl, tomorrowUrl, isApproximate: false }, true);
    const d = _textFor('tanya', iso);
    // pieces (cut small where the guide says), the parts' own headings, labels, intro or recap, Review, summary, bridges, titles
    return [d.blocks.length, d.blocks.filter(b => b.always).map(b => b.heading), d.chapterLabel, d.heHead, !!(d.guide?.intro || d.guide?.recap), d.quizRef,
      !!d.guide?.summary, d.blocks.filter(b => b.heading && !b.always).length, d.blocks.filter(b => b.title).length];
  };
  const r = [
    await day('2026-11-29', B + 'Title_Page.1', B + 'Approbation.3.1'),
    await day('2026-11-30', B + 'Approbation.3.1', B + "Compiler's_Foreword.1"),
    await day('2026-12-02', B + "Compiler's_Foreword.9", B + "Compiler's_Foreword.13"),
    await day('2026-12-03', B + "Compiler's_Foreword.13", 'Tanya,_Part_I;_Likkutei_Amarim.1.1'),
  ];
  // Drawn: the Hebrew page heading, and the headings even with the guide off
  const keep = [_rv.sid, window._tanyaData, localStorage.getItem('chitas_tanya_guide')];
  _rv.sid = 'tanya'; window._tanyaData = _textFor('tanya', '2026-11-29'); localStorage.setItem('chitas_tanya_guide', 'off');
  _renderTanyaContent();
  const html = document.getElementById('native-reader-content').innerHTML;
  const drawn = [html.includes('שער הספר והסכמות'), (html.match(/class="tz-h"/g) || []).length];
  const keepRef = schedule.tanya.sefariaRef; schedule.tanya.sefariaRef = 'Tanya, Part I; Likkutei Amarim, Title Page 1';
  drawn.push(_quizzable('tanya')); schedule.tanya.sefariaRef = keepRef; drawn.push(_quizzable('tanya'));
  // Chapter 1 on is the ordinary reader, not the opening pages (it once caught every Likkutei Amarim day)
  drawn.push(_tanyaOpeningAt('Tanya,_Part_I;_Likkutei_Amarim.1.1')[0] === TANYA_OPENING.length, await _loadTanyaOpening('2026-12-04', { todayUrl: 'Tanya,_Part_I;_Likkutei_Amarim.1.1', tomorrowUrl: 'Tanya,_Part_I;_Likkutei_Amarim.1.13' }, true));
  [_rv.sid, window._tanyaData] = keep; keep[2] == null ? localStorage.removeItem('chitas_tanya_guide') : localStorage.setItem('chitas_tanya_guide', keep[2]);
  document.getElementById('native-reader-content').innerHTML = '';
  return [r, drawn];
}, [[
  [40, ['Title page', 'Approbation of Rabbi Meshulam Zusil of Anipoli', 'Approbation of Rabbi Yehudah Leib HaCohen'], 'Likkutei Amarim · Title page and approbations', 'שער הספר והסכמות', true, null, true, 4, 2],
  [23, ["Approbation of the author's sons"], 'Likkutei Amarim · Approbations', 'הסכמות', true, null, true, 1, 2],
  [21, [], "Likkutei Amarim · Compiler's foreword", 'הקדמת המלקט', true, null, true, 2, 3],   // no bridge right under the recap
  [11, [], "Likkutei Amarim · Compiler's foreword", 'הקדמת המלקט', true, null, true, 1, 2],
], [true, 3, false, true, true, false]]);
await check('the Rambam\'s opening pieces: read in their three parts (not hundreds of "chapters"), no Review', () => {
  const parts = ['Mishneh Torah, Positive Mitzvot 84-166', 'Mishneh Torah, Transmission of the Oral Law 1-45', 'Mishneh Torah, Overview of Mishneh Torah Contents 1:1-4:8', 'Mishneh Torah, Sabbath 4']
    .map(r => { const o = _rambamOpening(r); return o && [o.en, o.from, o.to, o.sections, o.part]; });
  const keep = schedule.rambam; schedule.rambam = { ...(keep || {}), sefariaRef: 'Mishneh Torah, Positive Mitzvot 84-166' };
  const quiz = [_quizzable('rambam')];
  schedule.rambam = { ...(keep || {}), sefariaRef: 'Mishneh Torah, Sabbath 4-6' }; quiz.push(_quizzable('rambam'));
  schedule.rambam = keep;
  return [parts, _expandRambamRefs(['Mishneh Torah, Negative Mitzvot 1-365', 'Mishneh Torah, Sabbath 4-6']),
    _rambamSubtitle([{ title: 'Positive Mitzvot 84-166', opening: { en: 'Positive mitzvos', from: 84, to: 166 } }]),
    _rambamSubtitle([[1, 83], [84, 166], [167, 248]].map(([from, to]) => ({ opening: { en: 'Positive mitzvos', from, to } }))), quiz];
}, [[['Positive mitzvos', 84, 166, false, 2], ['Introduction', 1, 45, false, 0], ['Overview of the contents', 1, 4, true, 1], null],
  // 3 chapters a day reads a piece's three parts, each in place of a chapter (as Chabad.org shows them)
  ['Mishneh Torah, Negative Mitzvot 1-122', 'Mishneh Torah, Negative Mitzvot 123-245', 'Mishneh Torah, Negative Mitzvot 246-365', 'Mishneh Torah, Sabbath 4', 'Mishneh Torah, Sabbath 5', 'Mishneh Torah, Sabbath 6'],
  'Positive mitzvos 84–166', 'Positive mitzvos 1–248', [false, true]]);
await check('the reader\'s day bar names a far day once ("Tue, Nov 24", not "Tue, Nov 24, Nov 24")', () => {
  const keep = dayOffset; dayOffset = 8; _updateReaderDayBar('chumash');
  const far = document.getElementById('rd-label').textContent;
  dayOffset = 3; _updateReaderDayBar('chumash');
  const near = document.getElementById('rd-label').textContent;
  dayOffset = keep; _updateReaderDayBar('chumash'); document.getElementById('reader-daybar').style.display = 'none';
  const d = n => { const x = appNow(); x.setDate(x.getDate() + n); return x; };
  return [far === d(8).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), near.split(',').length, near.endsWith(d(3).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))];
}, [true, 2, true]);

await check('A sponsored day: a plaque under the four on Today, the line above the text; nothing on other days', async () => {
  const iso = dateISO(appNow());
  const text = "Today's learning is l'iluy nishmas Chaya bas Moshe. Dedicated by the Cohen family.";
  _ded[iso] = { text, line: "l'iluy nishmas Chaya bas Moshe", by: 'the Cohen family' }; _dedAsked.add(iso);
  renderSectionsForOffset(iso);
  const el = document.getElementById('dedication');
  const onToday = [el.hidden, [...el.children].map(c => c.textContent), el.previousElementSibling?.id];
  const keep = schedule.rambam;
  schedule.rambam = { id: 'rambam', label: 'Rambam', subtitle: 'Gifts 7', chabadUrl: 'about:blank', sefariaRef: null };
  _keepText('rambam', _viewedISO(), { chapters: [{ title: 'Gifts 7', chapter: 7, en: ['If Reuven died'], he: ['מת ראובן'] }] });
  openChabadPanel('rambam'); await new Promise(z => setTimeout(z, 500));
  const inReader = document.querySelector('#native-reader-content > .rd-ded')?.textContent;
  closeChabadPanel(); _dropTexts('rambam'); schedule.rambam = keep;
  _ded[iso] = { text: "Today's learning is for a refuah shleimah for Levi ben Sarah.", line: 'for a refuah shleimah for Levi ben Sarah', by: null };
  renderSectionsForOffset(iso);
  const noBy = [...el.children].map(c => c.textContent);
  _ded[iso] = null;
  renderSectionsForOffset(iso);
  return [onToday, inReader, noBy, el.hidden, getComputedStyle(el).display];
}, [[false, ["Today's learning is dedicated", "l'iluy nishmas Chaya bas Moshe", 'by the Cohen family'], 'tiles-wrap'],
    "Today's learning is l'iluy nishmas Chaya bas Moshe. Dedicated by the Cohen family.",
    ["Today's learning is dedicated", 'for a refuah shleimah for Levi ben Sarah'], true, 'none']);

await check('another day: its own Tehillim and Rambam from the week\'s calendar (not Sunday\'s), on your Rambam track', () => {
  const week = { items: [1, 2, 3, 4, 5].flatMap(n => [
    { category: 'dailyLearning', date: '2026-11-0' + n, title: 'Psalms ' + n },
    { category: 'dailyLearning', date: '2026-11-0' + n, title: 'Rambam (1 Chapter): Gifts ' + n },
    { category: 'dailyLearning', date: '2026-11-0' + n, title: 'Rambam: Gifts ' + (n * 3) + '-' + (n * 3 + 2) }]) };
  const keep = user.rambamTrack, thu = new Date(2026, 10, 5, 12);
  user.rambamTrack = '3'; const three = parseHebcalForDate(week, thu);
  user.rambamTrack = '1'; const one = parseHebcalForDate(week, thu);
  user.rambamTrack = keep;
  return [three.tehTitle, three.rambamTitle, one.rambamTitle];
}, ['Psalms 5', 'Gifts 15–17', 'Gifts 5']);
await check('Hebcal\'s newer shape (dailyRambam1 / dailyRambam3, no "Rambam:" in the title): today\'s Rambam on your track, by its Hebrew name; its dailyPsalms (another cycle) is not taken', () => {
  const week = { items: [1, 2, 3].flatMap(n => [
    { category: 'dailyPsalms', date: '2026-12-0' + n, title: 'Psalms ' + (100 + n) },
    { category: 'dailyRambam1', date: '2026-12-0' + n, title: 'Ritual Slaughter ' + n },
    { category: 'dailyRambam3', date: '2026-12-0' + n, title: 'Plaintiff and Defendant ' + (n * 3 - 2) + '-' + (n * 3) }]) };
  const keep = user.rambamTrack, wed = new Date(2026, 11, 2, 12);
  user.rambamTrack = '3'; const three = parseHebcalForDate(week, wed);
  user.rambamTrack = '1'; const one = parseHebcalForDate(week, wed);
  user.rambamTrack = keep;
  return [three.tehTitle, three.rambamTitle, one.rambamTitle];
}, [null, "Hilchos To'en V'Nit'an 4–6", 'Hilchos Shechitah 2']);
await check('a source opens in the app\'s bubble (it carries its Sefaria ref), not the browser; a web link or a book has none', () => [
  /class="rb-src" data-ref="Ketubot 111b"/.test(_guideTextWithSource('Then. {{src:Ketubot 111b|Ketubot 111b}}')),
  /data-ref/.test(_guideTextWithSource('Then. {{src:Lessons|https://example.org/x}}')),
  /<span class="rb-src">Translator/.test(_guideTextWithSource("Then. {{src:Translator's note|}}")),
], [true, false, true]);
await check('the Rambam\'s books by their Hebrew names ("Hilchos Malveh V\'Loveh", not "Creditor and Debtor"), in the header and on the tile', () => [
  _rambamSubtitle([20, 21, 22].map(n => ({ title: 'Creditor and Debtor ' + n, chapter: n }))),
  _rambamSubtitle([{ title: 'Sanctification of the New Month 19', chapter: 19 }, { title: 'Fasts 1', chapter: 1 }]),
  rambamBookNames('Vessels of the Sanctuary and Those who Serve Therein 3-5'), rambamBookNames('Vessels 2'), rambamBookNames('The Order of Prayer 3'),
], ["Hilchos Malveh V'Loveh 20–22", 'Hilchos Kiddush HaChodesh 19 · Hilchos Taaniyos 1', 'Hilchos Klei HaMikdash 3-5', 'Hilchos Keilim 2', 'Seder HaTefillah 3']);
await check('Rambam and Tanya tiles take their piece\'s name when the text arrives (not "Daily Rambam" or the date), and keep it when drawn again', async () => {
  const keep = { r: schedule.rambam, t: schedule.tanya }, iso = _viewedISO();
  schedule.rambam = { ...keep.r, subtitle: 'Daily Rambam' }; schedule.tanya = { ...keep.t, subtitle: '25 Cheshvan' };
  _dropTexts('rambam'); _dropTexts('tanya');
  renderSectionsForOffset(iso);
  const line = id => document.querySelector('#card-' + id + ' .stile-t p:last-child')?.textContent;
  const before = [line('rambam'), line('tanya')];
  _textArrived('rambam', iso, { chapters: [6, 7, 8].map(n => ({ title: 'Gifts ' + n, chapter: n, en: ['x'], he: ['y'] })) }, true);   // fetched in the background
  _textArrived('tanya', iso, { blocks: [], notes: [], chapterLabel: 'Iggeret HaKodesh · Epistle 29' }, true);
  const arrived = [line('rambam'), line('tanya')];
  schedule.rambam.subtitle = 'Daily Rambam'; schedule.tanya.subtitle = '25 Cheshvan';   // the day drawn again from the calendar
  renderSectionsForOffset(iso);
  const redrawn = [line('rambam'), line('tanya')];
  const k = user.rambamTrack; user.rambamTrack = 'm'; schedule.rambam.subtitle = 'Mitzvah 12'; renderSectionsForOffset(iso);
  const shm = line('rambam'); user.rambamTrack = k;
  _dropTexts('rambam'); _dropTexts('tanya'); schedule.rambam = keep.r; schedule.tanya = keep.t; renderSectionsForOffset(iso);
  return [before, arrived, redrawn, shm];
}, [['Daily Rambam', '25 Cheshvan'], ['Gifts 6–8', 'Iggeret HaKodesh · Epistle 29'], ['Gifts 6–8', 'Iggeret HaKodesh · Epistle 29'], 'Mitzvah 12']);
await check('Hebrew numbers: 15 and 16 are טו and טז, also after hundreds (Tehillim 115, 116)', () => [15, 16, 22, 115, 116, 119].map(_toHebrewNumeral), ['טו', 'טז', 'כב', 'קטו', 'קטז', 'קיט']);
await check('Rambam: halacha 15 and 16 marked טו and טז (never יה, יו), and 22 in letters too', async () => {
  const keep = schedule.rambam;
  schedule.rambam = { id: 'rambam', label: 'Rambam', subtitle: 'Gifts 7', chabadUrl: 'about:blank', sefariaRef: null };
  const n = 22, he = Array.from({ length: n }, (_, i) => 'הלכה ' + (i + 1)), en = Array.from({ length: n }, (_, i) => 'Halacha ' + (i + 1));
  localStorage.setItem('chitas_lang_rambam', 'he');
  _keepText('rambam', _viewedISO(), { chapters: [{ title: 'Gifts 7', chapter: 7, en, he }] });
  openChabadPanel('rambam'); await new Promise(z => setTimeout(z, 600));
  const marks = [...document.querySelectorAll('#native-reader-content .rd-vn')].map(e => e.textContent.trim()).filter(m => /[\u05d0-\u05ea]/.test(m));
  const r = [marks[14], marks[15], marks[21], marks.some(m => m === 'יה' || m === 'יו')];
  closeChabadPanel(); _dropTexts('rambam'); schedule.rambam = keep; localStorage.removeItem('chitas_lang_rambam');
  return r;
}, ['טו', 'טז', 'כב', false]);
await check('a text fetched ahead of time still names itself in the header (Rambam: "Gifts 6 · 1 of 3" / "Gifts 6–8", not "Daily Rambam")', async () => {
  const keep = schedule.rambam;
  schedule.rambam = { id: 'rambam', label: 'Rambam', subtitle: 'Daily Rambam', chabadUrl: 'about:blank', sefariaRef: null };
  _keepText('rambam', _viewedISO(), { chapters: [6, 7, 8].map(n => ({ title: 'Gifts ' + n, chapter: n, en: ['If Reuven died'], he: ['מת ראובן'] })) });
  openChabadPanel('rambam'); await new Promise(z => setTimeout(z, 600));
  const r = [document.getElementById('chabad-panel-sub').textContent, schedule.rambam.subtitle];
  closeChabadPanel(); _dropTexts('rambam'); schedule.rambam = keep;
  return r;
}, ['Gifts 6 · 1 of 3', 'Gifts 6–8']);   // (on the 3-chapter track the header names the chapter you're in: _rbWhere)

// Signed in, but the cloud copy of progress never answers (e.g. a blocker on the database)
const page4 = await browser.newPage();
await page4.clock.install({ time: noonToday() });
await page4.route(u => !u.href.startsWith(url), r => r.abort());
await page4.addInitScript(() => {
  localStorage.setItem('chitas_v78', JSON.stringify({ uid: 'u1', name: 'M', rambamTrack: '3', done: {}, pastDone: {} }));
  setTimeout(() => { window._fb = { loadUser: () => new Promise(() => {}), saveUser: async () => {}, loadDailyCache: async () => null, getIdToken: async () => null, getCurrentUser: () => ({ uid: 'u1' }), _authReady: true, _authUser: { uid: 'u1' } }; }, 300);
});
await page4.goto(url, { waitUntil: 'load' });
await page4.waitForTimeout(6000);
const shown = await page4.evaluate(() => getComputedStyle(document.getElementById('main-app')).opacity === '1' && getComputedStyle(document.getElementById('rescue')).display === 'none');
if (shown) console.log('  ✓ app shows (not a blank screen) when the cloud never answers');
else { failed++; console.log('  ✗ blank screen when the cloud never answers'); }

// Sharing a Review: the card, the link, and a friend answering with no account
console.log('Sharing a Review:');
{
  const Q = [0, 1, 2, 3].map(i => ({ q: 'Question ' + (i + 1) + ' on the text?', options: ['Right', 'Wrong one', 'Wrong two', 'Wrong three'], answer: 0, explanation: 'Because.', quote: 'a line' }));
  await page.evaluate(Q => { document.getElementById('quiz-panel').style.display = 'none'; openQuiz('chumash');
    Object.assign(quizState, { level: 'quick', questions: Q, passage: { refs: ['Genesis 32:31-33:5'] }, score: 3, current: 4, answers: Q.map((q, i) => ({ ...q, picked: i === 2 ? 1 : 0, right: i !== 2 })) }); showQuizResults(); }, Q);
  const res = await page.evaluate(() => [!!document.querySelector('.rv-share-btn'), document.querySelectorAll('#quiz-body button').length, !!document.getElementById('share-sheet')]);
  if (JSON.stringify(res) === JSON.stringify([true, 4, false])) console.log('  ✓ the results offer sharing quietly: one small button, no pop-up');
  else { failed++; console.log('  ✗ results share button', res); }
  const made = [];
  await page.route(u => u.href.startsWith(url + 'api/quiz'), async r => {
    const b = JSON.parse(r.request().postData()); made.push(b.makeShare);
    await r.fulfill({ json: { id: b.makeShare.k === 'challenge' ? 'Ch4llng3' : 'Ab3dE9xQ' } });
  });
  await page.evaluate(() => openReviewShare());
  await page.waitForFunction(() => document.querySelectorAll('.sh-card img').length === 2, null, { timeout: 5000 }).catch(() => {});
  const cards = await page.evaluate(() => [...document.querySelectorAll('.sh-card')].map(b => [b.dataset.k, b.querySelector('img')?.getAttribute('src')]));
  if (JSON.stringify(cards) === JSON.stringify([['score', '/api/quiz?img=Ab3dE9xQ'], ['challenge', '/api/quiz?img=Ch4llng3']]) && made.every(m => m.r === 3 && m.n === 4 && !('t' in m)))
    console.log('  ✓ the two cards, as your friend will see them (drawn by the server), to choose from');
  else { failed++; console.log('  ✗ share cards', cards, made); }
  const link = await page.evaluate(async () => (await _makeShareLink(_reviewShareData(), 'score')).link);
  await page.evaluate(() => { document.getElementById('share-sheet')?.remove(); closeQuiz(); });
  await page.unroute(u => u.href.startsWith(url + 'api/quiz'));
  if (link === 'https://chitas.vercel.app/r/Ab3dE9xQ') console.log('  ✓ the link is short: chitas.vercel.app/r/ and an 8-letter code');
  else { failed++; console.log('  ✗ short link', link); }
  const friend = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await friend.clock.install({ time: noonToday() });
  let asked = null;
  await friend.route(u => !u.href.startsWith(url), r => r.abort());
  await friend.route(url + 'api/quiz', async r => { asked = JSON.parse(r.request().postData());
    await r.fulfill({ json: { share: { s: 'chumash', l: 'quick', p: { refs: ['Genesis 32:31-33:5'] }, r: 3, n: 4, d: await friend.evaluate(() => dateISO(appNow())), t: 'Vayishlach · Aliya 3', nm: 'Mendy' }, questions: Q, level: 'quick' } }); });
  await friend.goto(url + '?r=Ab3dE9xQ', { waitUntil: 'load' });
  await friend.waitForFunction(() => document.getElementById('sr-go') && !document.getElementById('sr-go').disabled, null, { timeout: 8000 }).catch(() => {});
  const land = await friend.evaluate(() => [document.querySelector('#shared-review h1')?.textContent, document.getElementById('sr-qt')?.textContent, location.search]);
  const askOk = asked && asked.shareId === 'Ab3dE9xQ';
  if (askOk && land[0] === "Mendy got 3 of 4 on today's Chumash." && land[1] === 'Question 1 on the text?' && land[2] === '') console.log('  ✓ the short link opens the friend\'s page: who it\'s from, the first question');
  else { failed++; console.log('  ✗ friend landing', land, asked); }
  await friend.click('#sr-go');
  for (let i = 0; i < 4; i++) { await friend.click('#opt-0'); await friend.click('#quiz-feedback button'); }
  const done = await friend.evaluate(() => [document.querySelector('.rv-top h3')?.textContent, /One better than Mendy/.test(document.querySelector('.rv-top p')?.textContent || '')]);
  if (JSON.stringify(done) === JSON.stringify(['You got 4 of 4', true])) console.log('  ✓ the friend answers with no account and sees how they did');
  else { failed++; console.log('  ✗ friend results', done); }
  await friend.close();
  // A shared day
  const dayFriend = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await dayFriend.clock.install({ time: noonToday() });
  await dayFriend.route(u => !u.href.startsWith(url), r => r.abort());
  await dayFriend.route(url + 'api/quiz', async r => r.fulfill({ json: { share: { kind: 'day', d: await dayFriend.evaluate(() => dateISO(appNow())), st: 9, nm: 'Mendy' }, questions: [] } }));
  await dayFriend.goto(url + '?r=Dy9Shar3', { waitUntil: 'load' });
  await dayFriend.waitForSelector('#shared-review h1', { timeout: 8000 }).catch(() => {});
  const dayLand = await dayFriend.evaluate(() => [document.querySelector('#shared-review h1')?.textContent, /9 days in a row/.test(document.querySelector('#shared-review .sr-sub')?.textContent || ''), document.querySelector('#shared-review .sr-go')?.textContent]);
  if (JSON.stringify(dayLand) === JSON.stringify(["Mendy learned all of today's Chitas.", true, 'Start today, free'])) console.log('  ✓ a shared day: who learned it, the streak, and a way in');
  else { failed++; console.log('  ✗ shared day landing', dayLand); }
  await dayFriend.close();
}

const unexpected = pageErrors.filter(m => !/Failed to fetch|NetworkError|firebase|import/i.test(m));
if (unexpected.length) { failed++; console.log('  ✗ uncaught page errors:\n      ' + unexpected.join('\n      ')); }
else console.log('  ✓ no uncaught JavaScript errors');

await browser.close();
server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll app tests passed');
process.exit(failed ? 1 : 0);
