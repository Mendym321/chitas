/**
 * Browser test: the Tanya's sources, as Rashi's in the Chumash. Likkutei Amarim 41,
 * paragraphs 1–11 (Sefaria's real text, tools/fixtures/tanya-41.json), with the
 * sources from data/tanya-sources. Checks that each quote of the day has its source
 * right after it, small, "(ירמיה כג, כד)", in the Hebrew, and in the English where
 * tied; that a translator's note that's only a citation shows as its source in place
 * of its number; that a tap opens the verse in the source pop-up; that a source named
 * inside a note is tappable there; that the guide's pieces get them too; and that
 * Hebrew-only and English-only show only their own.
 *
 * Run:  cd tools && npm run test:tanyasrc
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const FIX = JSON.parse(await readFile(new URL('./fixtures/tanya-41.json', import.meta.url), 'utf8'));
const SRC = JSON.parse(await readFile(new URL('../data/tanya-sources/likkutei-amarim.json', import.meta.url), 'utf8'))['41'].s;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  try {
    const body = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

let failed = 0;
const ok = (name, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', JSON.stringify(expected), '\n      got:     ', JSON.stringify(actual)); }
};

// Today: paragraphs 1 to 11 of chapter 41
let guide = null;
function fake(u) {
  const q = new URL(u), path = decodeURIComponent(q.pathname);
  if (q.hostname.endsWith('sefaria.org')) {
    if (path.startsWith('/api/texts/Tanya')) return { he: FIX.he.slice(0, 11), text: FIX.text.slice(0, 11), versionTitle: 'Kehot' };
    if (path.startsWith('/api/texts/Jeremiah 23:24')) return FIX.jeremiah;
    if (path.startsWith('/api/texts/')) return { he: 'טקסט', text: 'text' };
    return [];
  }
  if (q.hostname.endsWith('hebcal.com')) return path === '/converter' ? { hy: 5787, hm: 'Tevet', hd: 9 } : { items: [] };
  if (q.origin + '/' === url && path === '/api/tanya-boundary')
    return { today: 'Tanya, Part I; Likkutei Amarim 41:1', tomorrow: 'Tanya, Part I; Likkutei Amarim 41:12',
      todayUrl: 'Tanya,_Part_I;_Likkutei_Amarim.41.1', tomorrowUrl: 'Tanya,_Part_I;_Likkutei_Amarim.41.12', isApproximate: false };
  if (q.origin + '/' === url && path === '/api/tanya-enhance') return guide || { status: 404, json: { error: 'none' } };
  return null;
}

const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const errors = []; page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
await page.clock.install({ time: new Date('2026-12-29T12:00:00') });
await page.route(u => !u.href.startsWith(url) || u.pathname.startsWith('/api/'), async r => {
  const body = fake(r.request().url());
  if (body === null) return r.abort().catch(() => {});
  await r.fulfill({ status: body.status || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body.json ?? body) }).catch(() => {});
});
await page.goto(url, { waitUntil: 'load' });

async function openTanya(lang) {
  await page.evaluate(lang => {
    document.getElementById('onboarding')?.style.setProperty('display', 'none');
    document.getElementById('loader')?.style.setProperty('display', 'none');
    const app = document.getElementById('main-app'); app.style.display = 'block'; app.classList.add('ready');
    document.getElementById('rescue').style.display = 'none';
    if (document.getElementById('chabad-panel').style.display !== 'none') closeChabadPanel();
    localStorage.setItem('chitas_lang_tanya', lang);
    dayOffset = 0;
    const sec = id => ({ id, label: id, color: '#000', subtitle: '', chabadUrl: '', sefariaRef: null });
    schedule = { chumash: sec('chumash'), tehillim: sec('tehillim'), tanya: sec('tanya'), rambam: sec('rambam') };
    window._todaySchedule = JSON.parse(JSON.stringify(schedule));
    if (typeof _dayTexts !== 'undefined') _dayTexts.clear();
    window._tanyaData = null; window._prefetched = {}; window._cachedTanyaBoundary = null;
    openChabadPanel('tanya');
  }, lang);
  await page.waitForSelector('#native-reader-content .tz-p', { timeout: 10000 });
  await sleep(400);
}
const marks = () => page.$$eval('#native-reader-content .ts-src', els => els.map(e => ({ he: !!e.closest('.tz-he'), text: e.textContent, ref: e.dataset.ref,
  tag: e.classList.contains('ts-tag') || !!e.closest('.ts-tags'), before: ((e.previousSibling?.classList?.contains('ts-gap') ? e.previousSibling.previousSibling : e.previousSibling)?.textContent || '').trimEnd().slice(-1) })));
const today = SRC.filter(x => x.p <= 11);

console.log('Hebrew and English');
await openTanya('both');
let m = await marks();
ok('each of the day\'s quotes has its source after it in the Hebrew, by its Hebrew name', m.filter(x => x.he).map(x => [x.text, x.ref]), today.filter(x => x.he).map(x => ['(' + x.hl + ')', x.ref]));
ok('right after the quote\'s closing ״', m.filter(x => x.he).every(x => x.before === '\u05F4'), true);
ok('all of them small tags (no underlined sentence)', m.every(x => x.tag), true);
const enRefs = m.filter(x => !x.he).map(x => x.ref);   // (with the sources beside a note's number)
ok('the English quotes have their sources too', today.filter(x => x.en).every(x => enRefs.includes(x.ref)), true);
ok('in English names', m.find(x => !x.he && x.ref === 'Jeremiah 23:24')?.text, '(Yirmiyahu 23:24)');
ok('each English source once after its quote (the note\'s and the quote\'s not both)', enRefs.filter(r => r === 'Jeremiah 23:24').length, 1);
const nums = await page.$$eval('#native-reader-content .tanya-fn', els => els.filter(e => e.getClientRects().length).map(e => e.textContent));   // (as shown: with sources hidden, a citation-only note has its number back)
const notes = await page.evaluate(() => window._tanyaData.notes);
ok('a note that\'s only a citation has no number left', notes.some((t, i) => t === 'Jeremiah 23:24.' && nums.includes(String(i + 1))), false);
await page.evaluate(() => _setSources('off'));
const shownOff = await page.$$eval('#native-reader-content .tanya-fn, #native-reader-content .ts-src', els => els.filter(e => e.getClientRects().length).map(e => e.textContent));
await page.evaluate(() => _setSources('on'));
ok('Sources: Hide — the classic page: no tags, and that note has its number back', [shownOff.some(x => x.startsWith('(')), notes.some((t, i) => t === 'Jeremiah 23:24.' && shownOff.includes(String(i + 1)))], [false, true]);
ok('the text itself is unchanged', await page.$eval('#native-reader-content', el => el.textContent.replace(/[\u0591-\u05C7]/g, '').includes('הלא את השמים ואת הארץ אני מלא')), true);

// A tap: the verse itself, in the pop-up
const jer = await page.$('.tz-he .ts-src[data-ref="Jeremiah 23:24"]');
await jer.scrollIntoViewIfNeeded(); await sleep(400);   // (scrolling closes a pop-up: done first, as a person would)
await jer.click();
await page.waitForFunction(() => /נאם/.test(document.getElementById('rambam-note-popup')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
const pop = await page.$eval('#rambam-note-popup', el => ({ shown: getComputedStyle(el).display !== 'none', label: el.querySelector('.rn-label')?.textContent, he: !!el.querySelector('.rn-he'), more: el.querySelector('.rn-more')?.getAttribute('href') }));
ok('a tap opens the verse', pop, { shown: true, label: 'Yirmiyahu 23:24', he: true, more: 'https://www.sefaria.org/Jeremiah_23%3A24' });
await page.screenshot({ path: '/tmp/tanya-src-popup.png' });
await page.mouse.click(10, 300);
ok('a tap elsewhere closes it', await page.$eval('#rambam-note-popup', el => getComputedStyle(el).display), 'none');

// A note that names a source among other words: the source tappable inside the note
const zi = notes.findIndex(t => /Zohar III:108a/.test(t));
const zb = await page.$('.tanya-fn[aria-label="Note ' + (zi + 1) + '"]');
ok('its sources beside its number too (one tap)', await zb.evaluate(b => [...(b.nextElementSibling?.matches('.ts-tags') ? b.nextElementSibling.querySelectorAll('.ts-src') : [])].map(e => [e.textContent, e.dataset.ref])), [['Zohar III, 108a', 'Zohar, Behar 1:3-4:13']]);
await zb.scrollIntoViewIfNeeded(); await sleep(400);
await zb.click(); await sleep(200);
const inNote = await page.$$eval('#rambam-note-popup .ts-src', els => els.map(e => [e.textContent, e.dataset.ref]));
ok('a source inside a note is tappable', inNote, [['Zohar III:108a', 'Zohar, Behar 1:3-4:13']]);
await page.click('#rambam-note-popup .ts-src'); await sleep(300);
ok('and opens it, by its page in the printed Zohar', await page.$eval('#rambam-note-popup', el => [getComputedStyle(el).display !== 'none', el.querySelector('.rn-label')?.textContent]), [true, 'Zohar III, 108a']);
await page.mouse.click(10, 300);

console.log('Hebrew only, English only');
await openTanya('he');
m = await marks();
ok('Hebrew only: the Hebrew sources', [m.length, m.every(x => x.he)], [today.filter(x => x.he).length, true]);
await openTanya('en');
m = await marks();
ok('English only: only English sources', [m.length > 0, m.every(x => !x.he)], [true, true]);

console.log('The guide\'s pieces');
// The guide cuts the text into its own pieces (plain text): the lines are found there too
const plain = s => s.replace(/<i class="footnote">[\s\S]*?<\/i>/g, '').replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const blocks = [];
FIX.he.slice(0, 11).forEach((h, i) => {
  const he = plain(h), en = plain(FIX.text[i]), cut = Math.floor(he.length / 2), sp = he.indexOf(' ', cut);
  blocks.push({ he: he.slice(0, sp), en: i % 2 ? en : '', heading: '' }, { he: he.slice(sp + 1), en: i % 2 ? '' : en, heading: '' });
});
guide = { blocks, notes: [], intro: 'About', summary: 'Sum', flow: 'bridges' };
await openTanya('both');
await page.waitForFunction(() => window._tanyaData?.guide, null, { timeout: 8000 }).catch(() => {});
await sleep(400);
m = await marks();
const heGot = m.filter(x => x.he).map(x => x.ref);
ok('the guide\'s Hebrew gets the sources (a quote cut by a piece\'s end has none)', heGot.every(r => today.some(t => t.ref === r)) && heGot.length >= today.filter(x => x.he).length - 1, true);

ok('no errors on the page', errors, []);
await browser.close(); server.close();
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll passed');
