/**
 * Consistency check: the same kind of control looks and behaves the same
 * everywhere. Opens the real app (internet blocked), walks the reader's gear
 * for every reader, Profile on a phone and on a computer, and checks rules
 * from DESIGN.md that are easy to break by accident.
 *
 * Run:  cd tools && npm run test:look
 *       npm run test:look -- --shots   (also saves pictures to tools/.look/)
 */
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
const SHOTS = process.argv.includes('--shots') ? join(ROOT, 'tools/.look') : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  let body;
  try { body = await readFile(join(ROOT, path === '/' ? 'index.html' : path)); } catch { return res.writeHead(404).end(); }
  res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });
if (SHOTS) await mkdir(SHOTS, { recursive: true });

let failed = 0;
const ok = (name, good, detail) => { if (good) console.log('  ✓', name); else { failed++; console.log('  ✗', name, detail === undefined ? '' : '\n      ' + JSON.stringify(detail)); } };

const READERS = ['chumash', 'tehillim', 'tanya', 'rambam'];
const EXTRAS = ['dafYomi', 'nachYomi', 'kitzur'];

async function open(width, scheme) {
  const page = await browser.newPage({ viewport: { width, height: width > 900 ? 900 : 844 }, colorScheme: scheme, serviceWorkers: 'block' });
  page.__errors = [];
  // (a blocked text's frame can't use storage; that's the test's blocking, not the app)
  page.on('pageerror', e => { if (!/Access is denied for this document/.test(e.message)) page.__errors.push(e.message.split('\n')[0]); });
  // The day's schedule (so each reader opens); texts stay blocked, the gear doesn't need them
  await page.route(u => !u.href.startsWith(url), r => {
    const u = r.request().url(), H = { 'Access-Control-Allow-Origin': '*' };
    if (u.includes('hebcal.com/converter')) return r.fulfill({ json: { hd: 6, hm: 'Cheshvan', hy: 5787 }, headers: H });
    if (u.includes('hebcal.com/hebcal')) return r.fulfill({ headers: H, json: { items: [
      { category: 'parashat', title: 'Parashat Noach', leyning: { 1: 'Genesis 6:9-6:22', 2: 'Genesis 7:1-7:16', 3: 'Genesis 7:17-8:14', 4: 'Genesis 8:15-9:7', 5: 'Genesis 9:8-9:17', 6: 'Genesis 9:18-10:32', 7: 'Genesis 11:1-11:32' } },
      { category: 'dailyLearning', title: 'Psalms 18-22' }, { category: 'dailyLearning', title: 'Rambam: Robbery and Lost Property 13-14, Ownerless Property 1' },
      { category: 'dailyLearning', title: 'Rambam (1 Chapter): Hilchot Sechirut 5' }] } });
    return r.abort();
  });
  await page.addInitScript(extras => {
    const d = new Date(), iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    localStorage.setItem('chitas_v78', JSON.stringify({ uid: 'look', name: 'Look Check', rambamTrack: '3', started: true, lastDate: iso, extraTracks: ['hayomYom', ...extras], done: {} }));
    localStorage.setItem('chitas_nittel', String(d.getFullYear()));   // the Nittel Nacht chess pop-up (24 Dec, from noon) would cover what's being checked
  }, EXTRAS);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof schedule !== 'undefined' && schedule && schedule.chumash, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);
  return page;
}

// What a switch looks like: the box, and its chosen and unchosen buttons
const SEG_LOOK = () => [...document.querySelectorAll('.tz-seg')].filter(s => s.offsetParent).map(s => {
  const st = (e, keys) => { const c = getComputedStyle(e); return keys.map(k => c[k]).join(' '); };
  const on = s.querySelectorAll('button.on, button[aria-pressed="true"]');
  const off = [...s.querySelectorAll('button')].find(b => !b.classList.contains('on'));
  return {
    where: s.closest('[id]')?.id || '?', chosen: on.length,
    pressedMatchesOn: [...s.querySelectorAll('button')].every(b => b.classList.contains('on') === (b.getAttribute('aria-pressed') === 'true')),
    box: st(s, ['backgroundColor', 'borderRadius', 'paddingTop']),
    on: on[0] ? st(on[0], ['backgroundColor', 'color', 'borderRadius', 'fontSize', 'fontWeight', 'fontFamily', 'boxShadow']) : null,
    off: off ? st(off, ['backgroundColor', 'color', 'fontSize', 'fontWeight', 'fontFamily']) : null,
  };
});
// Buttons with no name a screen reader could say
const UNNAMED = root => [...document.querySelectorAll(root + ' button')].filter(b => b.offsetParent && !(b.textContent.trim() || b.getAttribute('aria-label') || b.title)).map(b => b.outerHTML.slice(0, 80));
// Rows of side-by-side choice buttons that aren't the shared switch
const HOMEMADE = root => [...document.querySelectorAll(root + ' div')].filter(d => d.offsetParent && !d.matches('.tz-seg, .tz-opts') && d.children.length >= 2
  && [...d.children].every(c => c.tagName === 'BUTTON') && /^(Hebrew|עברית|Both|English|Automatic|Light|Dark)$/.test(d.children[0].textContent.trim())).map(d => d.outerHTML.slice(0, 80));

for (const scheme of ['light', 'dark']) {
  console.log(`\nThe reader's gear (${scheme}):`);
  const page = await open(390, scheme);
  const looks = [];
  await page.evaluate(() => openChabadPanel('rambam')); await page.waitForTimeout(300);
  ok('on a phone, a fade under the floating bar (nothing dark meets it)', await page.evaluate(() => /gradient/.test(getComputedStyle(document.getElementById('main-app'), '::after').backgroundImage)));
  ok('on a phone, the reader has ☰, and the tab says Home (the screen; Today is the date)', await page.evaluate(() => !!document.getElementById('reader-menu-btn').getClientRects().length && document.querySelector('.tabbar .nav-tab[data-tab="learn"]').textContent.trim() === 'Home'));
  await page.evaluate(() => closeChabadPanel());
  ok('on a phone, the bottom bar is its three tabs only', await page.evaluate(() => [...document.querySelectorAll('.tabbar > *')].filter(e => getComputedStyle(e).display !== 'none').length) === 3);
  for (const id of [...READERS, 'hayomYom', ...EXTRAS]) {
    await page.evaluate(id => (['chumash', 'tehillim', 'tanya', 'rambam', 'hayomYom'].includes(id) ? openChabadPanel(id) : openExtraReader(id)), id).catch(e => ok(`${id}: opens`, false, e.message.split('\n')[0]));
    await page.waitForTimeout(400);
    await page.evaluate(() => openReaderSettings());
    await page.waitForTimeout(150);
    const seg = await page.evaluate(SEG_LOOK);
    looks.push(...seg.map(s => ({ ...s, reader: id })));
    ok(`${id}: every button has a name`, !(await page.evaluate(UNNAMED, '#reader-settings-popover')).length, await page.evaluate(UNNAMED, '#reader-settings-popover'));
    ok(`${id}: no home-made switch`, !(await page.evaluate(HOMEMADE, '#chabad-panel')).length, await page.evaluate(HOMEMADE, '#chabad-panel'));
    // Appearance (how the page looks, the same everywhere) right under text size, then Language
    const rows = await page.evaluate(() => [...document.querySelectorAll('#reader-settings-popover .tz-seg')].map(s => s.getAttribute('aria-label')));
    ok(`${id}: gear has Appearance then Language`, JSON.stringify(rows.slice(0, 2)) === '["Appearance","Language"]', rows);
    // Choosing a language keeps the gear open and moves the switch
    const moved = await page.evaluate(async () => {
      const seg = document.querySelector('#reader-settings-popover .tz-seg[aria-label="Language"]');
      const before = seg.querySelector('.on').textContent;
      const other = [...seg.querySelectorAll('button')].find(b => !b.classList.contains('on'));
      other.click(); await new Promise(r => setTimeout(r, 500));
      const pop = document.getElementById('reader-settings-popover');
      const now = pop.querySelector('.tz-seg[aria-label="Language"] .on')?.textContent;
      const res = { open: pop.style.display !== 'none', moved: now === other.textContent && now !== before };
      [...pop.querySelectorAll('.tz-seg[aria-label="Language"] button')].find(b => b.textContent === before)?.click();
      await new Promise(r => setTimeout(r, 400));
      return res;
    });
    ok(`${id}: a new language keeps the gear open and moves the switch`, moved.open && moved.moved, moved);
    if (SHOTS && id === 'tanya') await page.screenshot({ path: `${SHOTS}/gear-${scheme}.png` });
    await page.evaluate(() => { closeReaderSettings(); _closeReaderNow(); });
  }
  await page.evaluate(() => switchTab('profile'));
  await page.waitForTimeout(300);
  looks.push(...(await page.evaluate(SEG_LOOK)).map(s => ({ ...s, reader: 'profile' })));
  ok('Profile: every button has a name', !(await page.evaluate(UNNAMED, '#tab-profile')).length, await page.evaluate(UNNAMED, '#tab-profile'));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/profile-${scheme}.png`, fullPage: true });

  // The readers share one set of pieces: printed-page heading, white guide
  // card, option chips, small numbers (DESIGN.md: "One look for the readers")
  console.log(`\nThe readers look alike (${scheme}):`);
  const pieces = await page.evaluate(async () => {
    const out = {};
    const open = sec => { _readerBegin(sec); _rv.iso = '2026-10-27'; _setReaderColour('var(--c-' + sec + ')', 'var(--on-' + sec + ')'); document.getElementById('chabad-panel').style.display = 'flex'; document.getElementById('native-reader-content').style.display = 'block'; };
    const look = () => {
      const c = document.getElementById('native-reader-content');
      const st = (sel, keys) => { const e = c.querySelector(sel); if (!e) return null; const cs = getComputedStyle(e); return keys.map(k => cs[k]).join(' '); };
      return { head: st('.tz-head .tz-ch', ['fontFamily', 'fontSize', 'fontWeight']), label: st('.tz-head .tz-en-label', ['fontSize', 'color']),
        card: st('.tz-guide', ['backgroundColor', 'borderRadius']), cardLabel: !!c.querySelector('.tz-guide .tz-gl'),
        chips: [...c.querySelectorAll('.tz-opts > *')].every(b => b.matches('button.tz-opt')) && !!c.querySelector('.tz-opt'),
        numbers: c.querySelectorAll('.rd-vn').length > 0 || !c.querySelector('[style*="font-size:22px"]'),
        tinted: [...c.querySelectorAll('[style*="border-left:4px"]')].length };
    };
    for (const sec of ['chumash', 'rambam']) {
      open(sec);
      if (sec === 'chumash') { window._chumashData = { torahChunks: [{ ref: 'Genesis 19:1-19:2', chapter: 19, startVerse: 1, en: ['The two angels came to Sedom', 'He said'], he: ['וַיָּבֹאוּ', 'וַיֹּאמֶר'] }], rashiMap: { '19:1': [{ en: 'Two', he: 'שני' }] } }; }
      else { window._rambamData = { chapters: [{ ref: 'Mishneh Torah, Sales 13', title: 'Sales 13', heBook: 'הלכות מכירה', chapter: 13, en: ['When a person exchanges'], he: ['המחליף'], notes: [] }] }; }
      const render = () => sec === 'chumash' ? _renderChumashContent() : _renderRambamContent();
      render(); await new Promise(r => setTimeout(r, 400)); render();   // the guide lines arrive from their file
      out[sec] = look();
      _closeReaderNow();
    }
    return out;
  });
  for (const sec of ['chumash', 'rambam']) {
    const x = pieces[sec];
    ok(`${sec}: printed-page heading, guide card, chips, small numbers`, x.head && x.label && x.card && x.cardLabel && x.chips && x.numbers, x);
    ok(`${sec}: no old tinted heading boxes`, x.tinted === 0, x.tinted);
  }
  ok('Chumash and Rambam headings look the same', pieces.chumash.head === pieces.rambam.head && pieces.chumash.label === pieces.rambam.label, [pieces.chumash.head, pieces.rambam.head]);
  ok('Chumash and Rambam guide cards look the same', pieces.chumash.card === pieces.rambam.card, [pieces.chumash.card, pieces.rambam.card]);

  // Rambam's guide headings: before the halacha where a topic starts, in Tanya's type, gone with the Guide
  const rh = await page.evaluate(async () => {
    _readerBegin('rambam'); _rv.iso = '2026-10-28'; _setReaderColour('var(--c-rambam)', 'var(--on-rambam)');
    document.getElementById('chabad-panel').style.display = 'flex'; document.getElementById('native-reader-content').style.display = 'block';
    window._rambamData = { chapters: [{ ref: 'Mishneh Torah, Sales 17', title: 'Sales 17', heBook: 'הלכות מכירה', chapter: 17,
      en: Array.from({ length: 9 }, (_, i) => 'Halacha ' + (i + 1)), he: Array.from({ length: 9 }, () => 'הלכה'), notes: [] }] };
    localStorage.removeItem('chitas_rambam_guide');
    _renderRambamContent(); await new Promise(r => setTimeout(r, 400)); _renderRambamContent();
    const c = document.getElementById('native-reader-content');
    // which halacha follows each heading
    const at = [...c.querySelectorAll('.rb-h')].map(h => h.nextElementSibling.textContent.match(/Halacha (\d+)/)?.[1]);
    const font = e => { const cs = getComputedStyle(e); return [cs.fontFamily, cs.fontSize, cs.fontWeight].join(' '); };
    const tanya = Object.assign(document.createElement('p'), { className: 'tz-h' }); c.appendChild(tanya);
    const same = font(c.querySelector('.rb-h')) === font(tanya);
    _toggleReaderOpt('rambam', 'guide');
    const off = c.querySelectorAll('.rb-h').length;
    _toggleReaderOpt('rambam', 'guide');
    _closeReaderNow();
    return { at, same, off };
  });
  ok('Rambam headings come before halachos 1, 2, 3, 6 and 9 of Sales 17', rh.at.join() === '1,2,3,6,9', rh.at);
  ok('in the same type as Tanya\'s headings', rh.same);
  ok('and the Guide switch hides them', rh.off === 0, rh.off);

  console.log(`\nOne switch, one look (${scheme}):`);
  ok('every switch shows exactly one choice', looks.every(s => s.chosen === 1 && s.pressedMatchesOn), looks.filter(s => s.chosen !== 1 || !s.pressedMatchesOn));
  for (const part of ['box', 'on', 'off']) {
    const kinds = [...new Set(looks.map(s => s[part]))];
    ok(`every switch's ${part === 'box' ? 'box' : part === 'on' ? 'chosen button' : 'other buttons'} looks the same`, kinds.length === 1, looks.map(s => s.reader + ' ' + s.where + ': ' + s[part]));
  }
  ok('no errors on the page', !page.__errors.length, page.__errors);
  await page.close();

  console.log(`\nOn a computer (${scheme}):`);
  const desk = await open(1280, scheme);
  await desk.evaluate(() => switchTab('profile'));
  await desk.waitForTimeout(300);
  const d = await desk.evaluate(() => {
    const tops = [...document.querySelectorAll('#tab-profile > .ps-label')].filter(e => e.offsetParent).map(e => ({ x: Math.round(e.getBoundingClientRect().left), y: Math.round(e.getBoundingClientRect().top) }));
    const firstOf = x => tops.filter(t => t.x === x)[0]?.y;
    const xs = [...new Set(tops.map(t => t.x))];
    const side = document.querySelector('.tabbar'), main = document.getElementById('main-app');
    return { cols: xs.length, firstRow: xs.map(firstOf), sideLeft: side.getBoundingClientRect().right <= main.getBoundingClientRect().left + 1, sideNamed: [...side.querySelectorAll('button')].every(b => b.textContent.trim() || b.getAttribute('aria-label')) };
  });
  ok('Profile is in two columns', d.cols === 2, d);
  ok('both columns start on the same line', new Set(d.firstRow).size === 1, d.firstRow);
  ok('the sidebar sits beside the page, not over it', d.sideLeft);
  ok('every sidebar item is labelled', d.sideNamed);
  // The sidebar: paper, words not icons, the day's learning, you at the foot
  const sb = await desk.evaluate(() => {
    const side = document.querySelector('.tabbar'), vis = e => !!e && e.getClientRects().length > 0;   // (works for drawings too)
    return { icons: [...side.querySelectorAll('svg, .tab-glyph, .tab-av')].filter(e => vis(e) && !e.closest('.side-logo, .side-r, .side-step')).map(e => e.outerHTML.slice(0, 90)).length,
      list: [...side.querySelectorAll('.side-r b')].map(e => e.textContent.trim()).slice(0, 4),
      day: side.querySelector('.side-day h3')?.textContent, steps: side.querySelectorAll('.side-step button').length,
      me: vis(side.querySelector('.side-me')) && side.querySelector('.side-me').classList.contains('on'),
      ink: getComputedStyle(side).backgroundColor === getComputedStyle(document.documentElement).getPropertyValue('--ink') };
  });
  ok('the sidebar has no icons beside its words', sb.icons === 0, sb);
  ok('the sidebar lists the day\'s Chitas', JSON.stringify(sb.list) === '["Chumash","Tehillim","Tanya","Rambam"]', sb.list);
  ok('you, at its foot, open Profile (and show it\'s open)', sb.me, sb);
  ok('on a computer, no fade (there is no floating bar)', await desk.evaluate(() => getComputedStyle(document.getElementById('main-app'), '::after').content === 'none'));
  ok('the pane has the day, with a calendar and ‹ ›', sb.day === 'Today' && sb.steps === 3, sb);
  // Hayom Yom is on Today for everyone, so the pane has it too (under More learning), and it opens
  const hy = await desk.evaluate(async () => {
    const r = [...document.querySelectorAll('.side-r')].find(b => b.querySelector('b')?.textContent.trim() === 'Hayom Yom');
    if (!r) return { row: false };
    r.click(); await new Promise(z => setTimeout(z, 500));
    const out = { row: true, opened: _rv.sid, cur: document.querySelector('.side-r.cur b')?.textContent };
    _closeReaderNow(); return out;
  });
  ok('the pane lists Hayom Yom, and a click opens it there', hy.row && hy.opened === 'extra_hayomYom' && hy.cur === 'Hayom Yom', hy);
  const order = await desk.evaluate(() => [...document.querySelectorAll('#side-list > .lbl, #side-list > .side-r')].map(e => e.classList.contains('lbl') ? '[' + e.textContent.replace(/ ·.*/, '') + ']' : e.querySelector('b').textContent.trim()).slice(0, 6));
  ok('in the pane, Hayom Yom comes right after the four (not under More learning)', JSON.stringify(order) === '["[Chitas]","Chumash","Tehillim","Tanya","Rambam","Hayom Yom"]', order);
  // Reading: the pane stays beside the text, which has a solid banner and no ☰ or day bar; [ folds the pane
  await desk.evaluate(() => switchTab('learn'));
  await desk.evaluate(() => openChabadPanel('rambam')); await desk.waitForTimeout(600);
  const rd = await desk.evaluate(() => {
    const side = document.querySelector('.tabbar').getBoundingClientRect(), panel = document.getElementById('chabad-panel').getBoundingClientRect();
    const shown = id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; };
    return { beside: side.width > 0 && panel.left >= side.right - 1, menu: shown('reader-menu-btn'), daybar: shown('reader-daybar'),
      corners: getComputedStyle(document.getElementById('reader-head')).borderBottomLeftRadius, cur: document.querySelector('.side-r.cur b')?.textContent };
  });
  ok('reading: the pane stays beside the text, the one open highlighted', rd.beside && rd.cur === 'Rambam', rd);
  ok('reading: no ☰ and no day bar (the pane has both)', !rd.menu && !rd.daybar, rd);
  ok('reading: the banner is solid, no rounded corners', rd.corners === '0px', rd);
  await desk.keyboard.press('[');
  const folded = await desk.evaluate(() => [document.querySelector('.tabbar').getClientRects().length === 0, Math.round(document.getElementById('chabad-panel').getBoundingClientRect().left), document.getElementById('side-unfold').getClientRects().length > 0]);
  await desk.keyboard.press('[');
  const back = await desk.evaluate(() => document.querySelector('.tabbar').getClientRects().length > 0);
  ok('[ folds the pane away (the text takes the width, a pill brings it back) and back', JSON.stringify(folded) === '[true,0,true]' && back, { folded, back });
  // Back to Today: the ‹ in the banner, the logo, and Esc each close the reader
  const shownR = () => desk.evaluate(() => document.getElementById('chabad-panel').style.display !== 'none');
  const backs = {};
  backs.says = await desk.evaluate(() => document.querySelector('.tabbar .nav-tab[data-tab="learn"]').innerText.trim());
  await desk.click('.tabbar .nav-tab[data-tab="learn"]'); await desk.waitForTimeout(300); backs.home = !(await shownR());
  await desk.evaluate(() => openChabadPanel('rambam')); await desk.waitForTimeout(400);
  await desk.click('.tabbar .side-logo'); await desk.waitForTimeout(300); backs.logo = !(await shownR());
  await desk.evaluate(() => openChabadPanel('rambam')); await desk.waitForTimeout(400);
  await desk.keyboard.press('Escape'); await desk.waitForTimeout(300); backs.esc = !(await shownR());
  ok('reading: Home, the logo and Esc each go back to Today', backs.says === 'Home' && backs.home && backs.logo && backs.esc, backs);
  await desk.evaluate(() => { try { localStorage.removeItem('chitas_pane_folded'); } catch {} if (document.getElementById('chabad-panel').style.display !== 'none') closeChabadPanel(); });
  if (SHOTS) await desk.waitForTimeout(1200);   // the loading screen finishes fading
  if (SHOTS) await desk.screenshot({ path: `${SHOTS}/desk-profile-${scheme}.png` });
  await desk.close();
}

// One pop-up, one way out (DESIGN.md: "One look for every pop-up"). Every
// pop-up that comes up from the bottom gets the shared glass sheet; Esc and a
// tap beside it close it; a short message is seen over a reader and a pop-up.
for (const width of [390, 1280]) {
  console.log(`\nOne pop-up, one way out (${width < 1000 ? 'phone' : 'computer'}):`);
  const page = await open(width, 'light');
  const POPS = { 'Go to a day': 'openDayPicker()', Reminders: 'openReminders()', 'Send feedback': 'openFeedback()', 'Texts and credits': 'openCredits()',
    'Delete account': 'openDeleteAccount()', 'Reset progress': 'resetProgress()', 'More learning': '_openExtraTracksMenu()', 'Rambam track': '_openRambamTrackPicker()',
    'Tehillim names': '_openTehillimPeopleManager()', 'Chumash translation': '_openChumashTranslationPicker()', 'Sign in': "openSignIn('save')" };
  const looks = {}, esc = {}, closeNamed = {};
  for (const [name, js] of Object.entries(POPS)) {
    await page.evaluate(js); await page.waitForTimeout(450);
    looks[name] = await page.evaluate(() => { const o = [...document.querySelectorAll('.pop')].filter(e => e.getClientRects().length).pop(); if (!o) return null;
      const sh = o.querySelector(':scope > .pop-sheet'), c = getComputedStyle(o), d = getComputedStyle(sh);
      return [c.backgroundColor, d.borderTopLeftRadius, d.borderBottomLeftRadius].join(' '); });
    closeNamed[name] = await page.evaluate(() => [...document.querySelectorAll('.pop button')].filter(b => /^[×✕]$/.test(b.textContent.trim())).every(b => b.getAttribute('aria-label')));
    await page.keyboard.press('Escape'); await page.waitForTimeout(450);
    esc[name] = await page.evaluate(() => ![...document.querySelectorAll('.pop')].some(e => e.getClientRects().length && getComputedStyle(e).display !== 'none'));
  }
  const kinds = new Set(Object.values(looks));
  ok('every pop-up is the shared sheet (one shade, one shape)', kinds.size === 1 && !kinds.has(null), looks);
  ok('every × in a pop-up has a name', Object.values(closeNamed).every(Boolean), closeNamed);
  ok('Esc closes every pop-up', Object.values(esc).every(Boolean), esc);
  const seen = await page.evaluate(async () => {
    const vis = () => { const t = document.getElementById('toast'), r = t.getBoundingClientRect(); t.style.pointerEvents = 'auto';   // the message ignores taps, so let it be found
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); t.style.pointerEvents = ''; return t.contains(top); };
    openReminders(); await new Promise(r => setTimeout(r, 300)); fire('Over a pop-up'); const a = vis(); document.getElementById('reminders-modal')?.remove();
    await new Promise(r => setTimeout(r, 400)); openChabadPanel('tanya'); await new Promise(r => setTimeout(r, 300)); fire('Over a reader'); const b = vis(); closeChabadPanel();
    return [a, b];
  });
  ok('a short message shows over a pop-up and over a reader', seen[0] && seen[1], seen);
  await page.close();
}

await browser.close(); server.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll look checks passed' + (SHOTS ? ` (pictures in ${SHOTS})` : ''));
process.exit(failed ? 1 : 0);
