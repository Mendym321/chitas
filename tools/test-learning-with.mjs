/**
 * Learning with (js/learning-with.js): two friends on two phones, with a
 * stand-in for Firestore that passes writes between them as the real one
 * would (the security rules themselves are tested in test-rules.mjs).
 * Invite by link, accept, each sees the other's ring for today, emoji and a
 * reminder, days in a row together, Shabbos, and stopping.
 *
 * Run:  cd tools && npm run test:with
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
    const body = await readFile(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const executablePath = existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
const browser = await chromium.launch({ executablePath });
const SHOTS = process.env.SHOTS || '';
const WN = ((await readFile(join(ROOT, 'index.html'), 'utf8')).match(/const WHATS_NEW = \{\s*id: '([^']+)'/) || [])[1];

let failed = 0;
function ok(name, actual, expected) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}
const pageErrors = [];

// ── The Firestore stand-in: one store here, shared by every page ────────────
const DB = new Map(), watchers = [];
const resolve = (old, v) => {
  if (v && typeof v === 'object' && v.__op === 'ts') return 'now';
  if (v && typeof v === 'object' && v.__op === 'au') return [...new Set([...(Array.isArray(old) ? old : []), ...v.v])];
  if (v && typeof v === 'object' && v.__op === 'ar') return (Array.isArray(old) ? old : []).filter(x => !v.v.includes(x));
  return v;
};
function write(path, data, merge) {
  const old = DB.get(path);
  const base = merge && old ? { ...old } : {};
  for (const k in data) base[k] = resolve(base[k], data[k]);
  DB.set(path, base);
}
function notify(paths) {
  for (const w of watchers) if (paths.includes(w.path))
    w.page.evaluate(([p, d]) => window.__fsPush(p, d), [w.path, DB.get(w.path) || null]).catch(() => {});
}
async function open(time, { uid = 'ann', name = 'Ann Cohen', lw = false, query = '', guest = false, days = {}, stopped = null, tz } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 3 : 1, ...(tz ? { timezoneId: tz } : {}) });
  const page = await ctx.newPage();
  await page.clock.install({ time });
  page.on('pageerror', e => pageErrors.push(e.message));
  // no internet, but for the day's calendar (so Home draws its four)
  await page.route(u => !u.href.startsWith(url), r => {
    const u = decodeURIComponent(r.request().url()), H = { 'Access-Control-Allow-Origin': '*' };
    if (u.includes('hebcal.com/converter')) return r.fulfill({ headers: H, json: { hd: 2, hm: 'Tevet', hy: 5787 } });
    if (u.includes('hebcal.com')) return r.fulfill({ headers: H, json: { items: [{ category: 'dailyLearning', title: 'Psalms 10-17' }, { category: 'dailyLearning', title: 'Rambam: Sales 22-24' }] } });
    return r.abort();
  });
  await page.exposeBinding('__fs', async (src, op, a, b, c) => {
    if (op === 'get') return DB.get(a) || null;
    if (op === 'set') { write(a, b, c); notify([a]); }
    if (op === 'update') { if (!DB.has(a)) throw new Error('no document'); write(a, b, true); notify([a]); }
    if (op === 'delete') { DB.delete(a); notify([a]); }
    if (op === 'query') return [...DB.entries()].filter(([p, d]) => p.startsWith(a + '/') && (Array.isArray(d[b]) ? d[b].includes(c) : d[b] === c)).map(([p, d]) => [p.split('/')[1], d]);
    if (op === 'batch') { for (const o of a) { if (o.t === 'update' && !DB.has(o.p)) throw new Error('no document'); } for (const o of a) write(o.p, o.d, o.t === 'update' || o.m); notify(a.map(o => o.p)); }
    if (op === 'watch') { watchers.push({ page: src.page, path: a }); return DB.get(a) || null; }
    return null;
  });
  await page.addInitScript(([uid, name, lw, guest, days, WN, stopped]) => {
    if (stopped) localStorage.setItem('chitas_lw_stopped', JSON.stringify(stopped));
    if (!localStorage.getItem('chitas_v78')) localStorage.setItem('chitas_v78', JSON.stringify({ uid: guest ? '' : uid, name: guest ? '' : name, rambamTrack: '3', rambamTrackAsked: true, started: true, total: 5, done: {}, days, signinPrompted: true, signinAsk: { n: 9, d: '2026-12-01' }, ...(lw ? { lw: true } : {}) }));
    localStorage.setItem('chitas_whatsnew', WN);
    localStorage.setItem('chitas_nittel', '2026');
    const L = {}, clean = d => JSON.parse(JSON.stringify(d));
    const snap = d => ({ exists: () => !!d, data: () => d && clean(d), metadata: { fromCache: false } });
    window.__fsPush = (p, d) => (L[p] || []).forEach(cb => cb(snap(d)));
    const ref = (db, c, id) => ({ path: c + '/' + id });
    window._fsLive = {
      db: {}, doc: ref, serverTimestamp: () => ({ __op: 'ts' }),
      arrayUnion: (...v) => ({ __op: 'au', v }), arrayRemove: (...v) => ({ __op: 'ar', v }),
      getDoc: async r => snap(await window.__fs('get', r.path)),
      setDoc: (r, d, o) => window.__fs('set', r.path, clean(d), !!(o && o.merge)),
      updateDoc: (r, d) => window.__fs('update', r.path, clean(d)),
      deleteDoc: r => window.__fs('delete', r.path),
      collection: (db, c) => ({ coll: c }), where: (f, op, v) => ({ f, v }), query: (c, w) => ({ coll: c.coll, ...w }),
      getDocs: async q => { const rows = await window.__fs('query', q.coll, q.f, q.v); return { forEach: cb => rows.forEach(([id, d]) => cb({ id, data: () => d })) }; },
      writeBatch: () => { const ops = []; return {
        update: (r, d) => ops.push({ t: 'update', p: r.path, d: clean(d) }),
        set: (r, d, o) => ops.push({ t: 'set', p: r.path, d: clean(d), m: !!(o && o.merge) }),
        commit: () => window.__fs('batch', ops) }; },
      onSnapshot: (r, cb) => { (L[r.path] = L[r.path] || []).push(cb); window.__fs('watch', r.path).then(d => cb(snap(d))); return () => { L[r.path] = L[r.path].filter(x => x !== cb); }; },
    };
    Object.defineProperty(navigator, 'share', { value: undefined });
    window.__copied = '';
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.__copied = t; } } });
  }, [uid, name, lw, guest, days, WN, stopped]);
  await page.goto(url + query, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof schedule !== 'undefined' && schedule && schedule.chumash, null, { timeout: 8000 }).catch(() => {});
  await tick(page, 2500);
  return page;
}
const tick = async (page, ms) => { await page.clock.runFor(ms); await page.waitForTimeout(Math.min(ms, 300)); };
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() || '', sel);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const markAll = (page, ids = ['chumash', 'tehillim', 'tanya', 'rambam']) => page.evaluate(ids => { window.showMoment = () => {}; window.celebrateStreakMilestone = () => {}; ids.forEach(id => markDonePast(id, dateISO(appNow()))); try { closeMoment(); } catch (e) {} }, ids);
const fullDays = isos => Object.fromEntries(isos.map(d => [d, { chumash: true, tehillim: true, tanya: true, rambam: true }]));

const TUE = new Date('2026-12-22T20:00:00');
console.log('Not in the way of people who don\'t use it:');
{
  const page = await open(TUE, { uid: 'zed', name: 'Zed' });
  ok('no row on Home, and the file isn\'t even loaded', await page.evaluate(() => [document.getElementById('lw-row').hidden, !!window._lw]), [true, false]);
  ok('Profile offers it', await page.evaluate(() => { switchTab('profile'); return document.getElementById('ps-lw-val').textContent; }), 'Invite a friend');
  await page.context().close();
}

console.log('Inviting:');
const ann = await open(TUE, { uid: 'ann', name: 'Ann Cohen', days: fullDays(['2026-12-19', '2026-12-20', '2026-12-21']) });
await ann.evaluate(() => _lwOpen('invite')); await tick(ann, 800);
ok('the invite card says what\'s shared', await text(ann, '#lw-card'), 'Keep up Chitas with a friend See when each other finishes today Send a friend a link. Once they join, that\'s all either of you sees: whether the other finished today\'s Chitas. Up to 5 friends · you can stop anytime Send invite link Not now');
await shot(ann, '1-invite');
await ann.click('#lw-send'); await tick(ann, 800);
const link = await ann.evaluate(() => window.__copied);
const code = (link.match(/\/with\/\?c=([a-z0-9]+)/) || [])[1];
ok('it makes a link (copied, where there\'s no share sheet)', !!code && /^Want to learn Chitas together\? Tap to join me: http/.test(link), true);
ok('the invite is saved, in Ann\'s first name', DB.get('lwInvites/' + code), { from: 'ann', n: 'Ann', to: null, t: 'now' });
await tick(ann, 2000);
ok('Ann\'s card: first name, today, no friends yet', (({ n, d, with: w }) => ({ n, d, w }))(DB.get('lw/ann') || {}), { n: 'Ann', d: '2026-12-22', w: [] });
ok('it holds nothing but today and the full days', Object.keys(DB.get('lw/ann')).sort(), ['d', 'full', 'n', 'p', 't', 'with']);
ok('Ann now uses it (saved with her account)', await ann.evaluate(() => [user.lw, _userPayload().lw]), [true, true]);

console.log('Accepting:');
const ben = await open(TUE, { uid: 'ben', name: 'Ben', query: 'with/?c=' + code, days: fullDays(['2026-12-20', '2026-12-21']) });
await tick(ben, 1500);
ok('Ben\'s phone shows Ann\'s invite', await text(ben, '#lw-card'), 'A Ann invited you Keep up Chitas together. You\'ll each see when the other finishes today, and nothing else. Learn with Ann Not now');
ok('the link is taken out of the address', await ben.evaluate(() => location.search), '');
await shot(ben, '2-invite-received');
await ben.click('#lw-join'); await tick(ben, 1500);
ok('both are on each other\'s card', [DB.get('lw/ann').with, DB.get('lw/ben').with], [['ben'], ['ann']]);
ok('the invite is used up', DB.get('lwInvites/' + code).to, 'ben');
ok('Ben\'s Home shows Ann', await text(ben, '#lw-row'), 'LEARNING WITH A Ann 0 of 4 + Invite');
await tick(ann, 1500);
ok('Ann\'s Home shows Ben, at once', await text(ann, '#lw-row'), 'LEARNING WITH B Ben 0 of 4 + Invite');
ok('and Ann hears that he joined', await text(ann, '#toast'), 'Ben joined you in Learning with 🎉');
ok('Profile counts friends', await ann.evaluate(() => document.getElementById('ps-lw-val').textContent), '1 friend');
{
  const again = await open(TUE, { uid: 'cal', name: 'Cal', query: '?with=' + code });
  await tick(again, 1500);
  ok('a used invite says so', await text(again, '#toast'), 'That invite was already used. Ask Ann for a new one.');
  await again.context().close();
}

console.log('Today\'s rings:');
await markAll(ben, ['chumash', 'tehillim']); await tick(ben, 2500); await tick(ann, 500);
ok('Ann sees Ben 2 of 4', await text(ann, '#lw-row .lw-f'), 'B Ben 2 of 4');
ok('Ben\'s card says which two, and nothing else of his', (({ p }) => p)(DB.get('lw/ben')), { chumash: true, tehillim: true, tanya: false, rambam: false });
await ann.evaluate(() => _lw.friend('ben')); await tick(ann, 600);
ok('tapping Ben: his ring, which ones, a reminder and emoji', await text(ann, '#lw-card'), 'B Ben 2 of 4 so far today Chumash Tehillim Tanya Rambam You\'ve both learned 2 days in a row Send a reminder 👏 🔥 💪 ❤️ More');
await shot(ann, '3-friend-not-yet');
await ann.click('#lw-nudge'); await tick(ann, 600);
ok('a reminder sent', !!DB.get('lwCheers/ann_ben_2026-12-22_nudge'), true);
ok('…and Ann is told when he\'ll see it', /Ben will see it next time they open Chitas/.test(await text(ann, '#lw-card')), true);
await ann.evaluate(() => _lw.close()); await tick(ann, 400);

console.log('Getting a reminder:');
await ben.reload({ waitUntil: 'load' }); await tick(ben, 4500);
ok('Ben gets it the next time he opens the app, with what\'s left', await text(ben, '#lw-card'), 'A Ann Learning with Don\'t forget Chitas today 🙂 Left today: Tanya, Rambam 👏 🔥 💪 ❤️ Open Tanya Close');
await shot(ben, '4-reminder-received');
ok('seen once, then gone', DB.has('lwCheers/ann_ben_2026-12-22_nudge'), false);
await ben.evaluate(() => _lw.close()); await tick(ben, 400);

console.log('Finishing, and days in a row together:');
await markAll(ben, ['tanya', 'rambam']); await tick(ben, 2500);
await markAll(ann); await tick(ann, 2500); await tick(ben, 500);
ok('Ann sees Ben done', await text(ann, '#lw-row .lw-f'), 'B Ben ✓ Done');
if (SHOTS) { await ann.evaluate(() => window.scrollTo(0, document.getElementById('lw-row').getBoundingClientRect().top + scrollY - 420)); await tick(ann, 300); await shot(ann, '0-home-row'); await ann.evaluate(() => window.scrollTo(0, 0)); }
ok('days in a row together: both finished 20, 21 and today', await ann.evaluate(() => _lw._together(_lw._S.friends.ben)), 3);
await ann.evaluate(() => _lw.friend('ben')); await tick(ann, 600);
ok('Ben done: emoji to send, no reminder', await text(ann, '#lw-card'), 'B Ben Finished today\'s Chitas Chumash Tehillim Tanya Rambam You\'ve both learned 3 days in a row Send Ben 👏 🔥 💪 ❤️ More');
await shot(ann, '5-friend-done');
await ann.click('#lw-card .lw-emo button[data-k="fire"]'); await tick(ann, 600);
ok('an emoji sent', DB.get('lwCheers/ann_ben_2026-12-22_fire')?.k, 'fire');
ok('…said so', await text(ann, '#toast'), 'Sent 🔥 to Ben');
await ann.click('#lw-card .lw-emo button[data-k="fire"]'); await tick(ann, 600);
ok('the same emoji twice a day: told, not sent again', await text(ann, '#toast'), 'You already sent Ben 🔥 today');
await ann.evaluate(() => _lw.close()); await tick(ann, 400);
await ben.reload({ waitUntil: 'load' }); await tick(ben, 4500);
ok('Ben gets the 🔥', await text(ben, '#lw-card'), 'A Ann Learning with 🔥 for finishing today\'s Chitas 👏 🔥 💪 ❤️ Close');
await shot(ben, '6-emoji-received');
await ben.evaluate(() => _lw.close()); await tick(ben, 400);

console.log('Shabbos:');
{
  DB.set('lw/dov', { n: 'Dov', d: '2026-12-25', p: { chumash: false, tehillim: false, tanya: false, rambam: false }, full: [], with: ['eve'], t: 'now' });
  DB.set('lw/eve', { n: 'Eve', d: '2026-12-26', p: { chumash: false, tehillim: false, tanya: false, rambam: false }, full: [], with: ['dov'], t: 'now' });
  const eve = await open(new Date('2026-12-26T11:00:00'), { uid: 'eve', name: 'Eve', lw: true });
  await tick(eve, 1000);
  ok('on Shabbos a friend with nothing marked shows "Shabbos"', await text(eve, '#lw-row .lw-f'), 'D Dov Shabbos');
  await eve.evaluate(() => _lw.friend('dov')); await tick(eve, 600);
  ok('…and there\'s no reminder to send', await eve.evaluate(() => !!document.getElementById('lw-nudge')), false);
  await eve.context().close();
}

console.log('Friends in different timezones:');
{
  // Kim is in New York: Tuesday 22 Dec, 10 pm. For Lev and Moe in Jerusalem
  // it's already Wednesday 5 am, past the 4 am switch: their cards say the 23rd.
  const none = { chumash: false, tehillim: false, tanya: false, rambam: false };
  DB.set('lw/kim', { n: 'Kim', d: '2026-12-22', p: none, full: [], with: ['lev', 'moe'], t: 'now' });
  DB.set('lw/lev', { n: 'Lev', d: '2026-12-23', p: none, full: ['2026-12-22', '2026-12-21'], with: ['kim'], t: 'now' });
  DB.set('lw/moe', { n: 'Moe', d: '2026-12-23', p: none, full: ['2026-12-21'], with: ['kim'], t: 'now' });
  const kim = await open(new Date('2026-12-23T03:00:00Z'), { uid: 'kim', name: 'Kim', lw: true, tz: 'America/New_York', days: fullDays(['2026-12-21']) });
  await tick(kim, 1000);
  ok('it\'s still the 22nd for Kim', await kim.evaluate(() => dateISO(appNow())), '2026-12-22');
  ok('a friend who finished Kim\'s today before their day moved on shows Done, not "Not started"', await text(kim, '#lw-row .lw-f:nth-child(1)'), 'L Lev ✓ Done');
  ok('one who didn\'t: their day is over (not "Not started yet today")', await text(kim, '#lw-row .lw-f:nth-child(2)'), 'M Moe Day over');
  await kim.evaluate(() => _lw.friend('moe')); await tick(kim, 600);
  ok('…tapped: says why, and offers no reminder for a day that\'s over', [await text(kim, '#lw-card .st'), await kim.evaluate(() => !!document.getElementById('lw-nudge'))], ['It\'s already the next day where they are', false]);
  await kim.evaluate(() => _lw.close()); await tick(kim, 400);
  await markAll(kim); await tick(kim, 1500);
  ok('days in a row together still count across the timezones', await kim.evaluate(() => { _lw.friend('lev'); return document.querySelector('#lw-card .tog')?.innerText || ''; }), 'You\'ve both learned 2 days in a row');
  await kim.context().close();
}

console.log('Stopping:');
await ann.evaluate(() => _lw.friend('ben')); await tick(ann, 600);
await ann.click('#lw-more'); await tick(ann, 300);
ok('More → stop', await text(ann, '#lw-card .lw-link.red'), 'Stop learning with Ben');
await ann.click('#lw-card .lw-link.red'); await tick(ann, 1500); await tick(ben, 1500);
ok('both are off each other\'s card', [DB.get('lw/ann').with, DB.get('lw/ben').with], [[], []]);
ok('the row is gone on both', [await ann.evaluate(() => document.getElementById('lw-row').hidden), await ben.evaluate(() => document.getElementById('lw-row').hidden)], [true, true]);

console.log('A friend is never lost by a look that failed:');
{
  // Gil and Hal learn together; Hal's phone can't read Gil's card for a moment
  // (no connection, storage hiccup, signing in late): nothing changes
  DB.set('lw/gil', { n: 'Gil', d: '2026-12-22', p: {}, full: [], with: ['hal'], t: 'now' });
  DB.set('lw/hal', { n: 'Hal', d: '2026-12-22', p: {}, full: [], with: ['gil'], t: 'now' });
  const hal = await open(TUE, { uid: 'hal', name: 'Hal', lw: true });
  ok('Hal sees Gil', await text(hal, '#lw-row .lw-f b'), 'Gil');
  await hal.evaluate(() => { const S = _lw._S; S.unsubs.cal?.(); delete S.unsubs.cal; delete S.friends.cal;
    const real = window._fsLive.onSnapshot; window._fsLive.onSnapshot = (r, cb, er) => r.path === 'lw/gil' ? (setTimeout(() => er({ code: 'unavailable' }), 10), () => {}) : real(r, cb, er); _lw.tick(); });
  await tick(hal, 1500);
  ok('a failed look leaves Gil on Hal\'s card', DB.get('lw/hal').with, ['gil']);
  // …and an old copy on the phone saying Gil's card isn't there doesn't either
  await hal.evaluate(() => { const S = _lw._S; window._fsLive.onSnapshot = (r, cb) => { if (r.path === 'lw/gil') { setTimeout(() => cb({ exists: () => false, data: () => null, metadata: { fromCache: true } }), 10); return () => {}; } return () => {}; }; S.retryAt = 0; _lw.tick(); });
  await tick(hal, 6500); await hal.evaluate(() => { _lw._S.retryAt = 0; _lw.tick(); }); await tick(hal, 1500);
  ok('nor does this phone\'s old copy', DB.get('lw/hal').with, ['gil']);
  await hal.context().close();
  // A friend an older version took off (both cards: Gil lists Hal, Hal lost Gil) comes back
  DB.set('lw/hal', { n: 'Hal', d: '2026-12-22', p: {}, full: [], with: [], t: 'now' });
  const hal2 = await open(TUE, { uid: 'hal', name: 'Hal', lw: true });
  await tick(hal2, 1500);
  ok('Hal gets Gil back on opening the app', [DB.get('lw/hal').with, await text(hal2, '#lw-row .lw-f b')], [['gil'], 'Gil']);
  await hal2.context().close();
  // …but someone Hal chose to stop learning with stays off, even if their card still lists him
  DB.set('lw/hal', { n: 'Hal', d: '2026-12-22', p: {}, full: [], with: [], t: 'now' });
  const hal3 = await open(TUE, { uid: 'hal', name: 'Hal', lw: true, stopped: ['gil'] });
  await tick(hal3, 1500);
  ok('a friend Hal stopped isn\'t put back (and he\'s taken off theirs)', [DB.get('lw/hal').with, DB.get('lw/gil').with], [[], []]);
  await hal3.context().close();
}

console.log('Someone signed out opens an invite:');
{
  DB.set('lwInvites/qqqqqqqqqqqqqqqq', { from: 'ann', n: 'Ann', to: null, t: 'now' });
  const g = await open(TUE, { guest: true, query: '?with=qqqqqqqqqqqqqqqq' });
  await tick(g, 1500);
  await g.click('#lw-join'); await tick(g, 600);
  ok('they\'re asked to sign in first, and why', await g.evaluate(() => [getComputedStyle(document.getElementById('signin-sheet')).display, document.getElementById('signin-title').textContent]), ['flex', 'Sign in to learn together']);
  ok('the invite waits for them', await g.evaluate(() => localStorage.getItem('chitas_lw_join')), '"qqqqqqqqqqqqqqqq"');
  await g.evaluate(() => { closeSignIn(); user.uid = 'fay'; user.name = 'Fay'; saveUser(); renderSectionsForOffset(dateISO(appNow())); });
  await tick(g, 2000);
  await g.click('#lw-join'); await tick(g, 1500);
  ok('after signing in, the invite opens again and joins', [DB.get('lw/fay')?.with, DB.get('lw/ann')?.with], [['ann'], ['fay']]);
  await g.context().close();
}

console.log('The rare line after finishing the day:');
{
  const p = await open(TUE, { uid: 'gil', name: 'Gil', days: fullDays(['2026-12-19', '2026-12-20', '2026-12-21']) });
  const shown = () => p.evaluate(() => !document.getElementById('lw-ask').hidden);
  ok('not before the day is done', await shown(), false);
  await markAll(p); await tick(p, 1500);
  ok('after all four: the line, under the four', [await shown(), await text(p, '#lw-ask')], [true, 'Keep up Chitas with a friend See when each other finishes today Invite ×']);
  await shot(p, '7-rare-line');
  ok('counted once for today', await p.evaluate(() => user.lwAsk), { n: 1, d: '2026-12-22' });
  await p.evaluate(() => renderSectionsForOffset(dateISO(appNow()))); await tick(p, 300);
  ok('drawn again the same day: still there, not counted again', [await shown(), await p.evaluate(() => user.lwAsk.n)], [true, 1]);
  const day = async iso => { await p.clock.setSystemTime(new Date(iso + 'T20:00:00')); await p.evaluate(() => { _changeDay(dateISO(appNow()), d => { d.chumash = d.tehillim = d.tanya = d.rambam = true; }); renderSectionsForOffset(dateISO(appNow())); }); await tick(p, 300); };
  await day('2026-12-29');
  ok('a week later: not yet (at least 2 weeks apart)', await shown(), false);
  await day('2027-01-05');
  ok('two weeks later: once more', [await shown(), await p.evaluate(() => user.lwAsk.n)], [true, 2]);
  await p.click('#lw-ask .lwq-x'); await tick(p, 300);
  ok('× hides it', await shown(), false);
  await day('2027-02-01');
  ok('…for good', [await shown(), await p.evaluate(() => user.lwAsk.off)], [false, true]);
  ok('kept with the account, so other devices know', await p.evaluate(() => _userPayload().lwAsk.off), true);
  await p.context().close();
}
{
  const p = await open(TUE, { uid: 'hal', name: 'Hal', days: fullDays(['2026-12-21']) });
  await markAll(p); await tick(p, 1500);
  ok('not for someone new (learned on fewer than 3 days)', await p.evaluate(() => document.getElementById('lw-ask').hidden), true);
  await p.context().close();
}
{
  const p = await open(TUE, { uid: 'kim', name: 'Kim', days: { '2026-12-19': { tehillim: true }, '2026-12-20': { tanya: true } } });
  await markAll(p); await tick(p, 1500);
  ok('3 days with any learning is enough (they needn\'t be full days)', await p.evaluate(() => document.getElementById('lw-ask').hidden), false);
  await p.context().close();
}
{
  const p = await open(TUE, { uid: 'ivy', name: 'Ivy', days: fullDays(['2026-12-19', '2026-12-20', '2026-12-21']) });
  await markAll(p); await tick(p, 1500);
  await p.click('#lw-ask .lwq-go'); await tick(p, 800);
  ok('Invite opens the invite card, and the line is done for good', [await text(p, '#lw-card h3'), await p.evaluate(() => [document.getElementById('lw-ask').hidden, user.lwAsk.off])], ['Keep up Chitas with a friend', [true, true]]);
  await p.context().close();
}
ok('someone already using it never sees the line', await ann.evaluate(() => document.getElementById('lw-ask').hidden), true);

console.log('What\'s new (the page is ready for the next update):');
{
  const p = await open(TUE, { uid: 'jo', name: 'Jo', days: fullDays(['2026-12-21']) });
  await p.evaluate(() => { WHATS_NEW.items = [{ color: 'var(--c-tehillim)', vis: 'friends', t: 'Keep up Chitas with a friend', s: 'See when each other finishes today, and send a 👏 or a reminder. Up to 5 friends, and only them.', go: ['Invite a friend', "_lwOpen('invite')"] }]; openWhatsNew(); _wnStep(1); }); await tick(p, 1200);
  ok('a page for it, with Invite a friend', await text(p, '#whats-new-sheet .wn-pg:nth-child(2) .wn-txt'), 'NEW · 1 OF 1 Keep up Chitas with a friend See when each other finishes today, and send a 👏 or a reminder. Up to 5 friends, and only them. Invite a friend');
  await shot(p, '8-whats-new');
  await p.click('#whats-new-sheet .wn-go'); await tick(p, 1000);
  ok('the button opens the invite', await text(p, '#lw-card h3'), 'Keep up Chitas with a friend');
  await p.context().close();
}

ok('no errors on the page', pageErrors.filter(e => !/firebase|gstatic|Failed to fetch|NetworkError|Load failed/i.test(e)), []);
await browser.close(); server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll Learning with tests passed');
process.exit(failed ? 1 : 0);
