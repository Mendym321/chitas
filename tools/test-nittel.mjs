/**
 * Nittel Nacht chess (js/nittel-chess.js, index.html _nittelQueue):
 * no pop-up by itself, only a Home card on the evening of 24 December; a game against
 * the computer, two players on one phone (checkmate, a pawn promoted), and a
 * game with a friend on two phones (with a stand-in for Firestore that passes
 * writes between the two, as the real one would).
 *
 * Run:  cd tools && npm run test:nittel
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

let failed = 0;
function ok(name, actual, expected) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}
const pageErrors = [];

// The Firestore stand-in: one store here, shared by every page
const DB = new Map(), watchers = [];
async function open(time, { name = 'Mendel', seenNittel = false, query = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.clock.install({ time });
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.route(u => !u.href.startsWith(url), r => r.abort());   // no internet
  await page.exposeBinding('__fs', async (src, op, path, data) => {
    if (op === 'get') return DB.get(path) || null;
    if (op === 'set') DB.set(path, data);
    if (op === 'update') DB.set(path, { ...DB.get(path), ...data });
    if (op === 'watch') watchers.push({ page, path });
    for (const w of watchers) if (w.path === path) w.page.evaluate(([p, d]) => window.__fsPush(p, d), [path, DB.get(path)]).catch(() => {});
    return null;
  });
  await page.addInitScript(([nm, seen]) => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });   // the app skips the pop-up for test browsers
    localStorage.setItem('chitas_v78', JSON.stringify({ uid: nm, name: nm, rambamTrack: '1', started: true, total: 5, done: {} }));
    localStorage.setItem('chitas_whatsnew', 'seen');
    if (seen) localStorage.setItem('chitas_nittel', '2026');
    const L = {}, clean = d => JSON.parse(JSON.stringify(d));
    window.__fsPush = (p, d) => (L[p] || []).forEach(cb => cb({ exists: () => !!d, data: () => clean(d) }));
    window._fsLive = { db: {}, doc: (db, c, id) => ({ path: c + '/' + id }), serverTimestamp: () => 'now',
      getDoc: async r => { const d = await window.__fs('get', r.path); return { exists: () => !!d, data: () => d }; },
      setDoc: (r, d) => window.__fs('set', r.path, clean(d)), updateDoc: (r, d) => window.__fs('update', r.path, clean(d)),
      onSnapshot: (r, cb) => { (L[r.path] = L[r.path] || []).push(cb); window.__fs('watch', r.path); return () => { L[r.path] = L[r.path].filter(x => x !== cb); }; } };
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
  }, [name, seenNittel]);
  await page.goto(url + query, { waitUntil: 'load' });
  return page;
}
const tick = async (page, ms) => { await page.clock.runFor(ms); await page.waitForTimeout(Math.min(ms, 400)); };
const clickSq = async (page, sq) => {
  const b = await page.locator(`#ch-sqs [data-sq="${sq}"]`).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(60);
};
const move = async (page, from, to) => { await clickSq(page, from); await clickSq(page, to); };
const has = (page, id) => page.evaluate(id => !!document.getElementById(id), id);

const on = (page, sq) => page.evaluate(sq => document.querySelector('.ch-pc[data-sq="' + sq + '"]:not(.gone)')?.dataset.p || '', sq);

console.log('When it shows:');
{
  const page = await open(new Date('2026-12-24T19:30:00'));
  ok('the evening of 24 Dec is Nittel Nacht', await page.evaluate(() => [
    _isNittel(new Date('2026-12-24T19:30:00')), _isNittel(new Date('2026-12-24T09:00:00')),
    _isNittel(new Date('2026-12-25T00:30:00')), _isNittel(new Date('2026-12-23T20:00:00'))]), [true, false, false, false]);
  await tick(page, 6000);
  ok('no pop-up by itself (the What\'s new leads with chess)', await has(page, 'nittel-sheet'), false);
  ok('…but a card on Home', await page.evaluate(() => !document.getElementById('nittel-card').hidden), true);
  await page.evaluate(() => document.getElementById('nittel-card').click()); await tick(page, 800);
  ok('tapping the card opens it', await has(page, 'nittel-sheet'), true);
  ok('it offers the computer, a friend and one phone', await page.evaluate(() => [...document.querySelectorAll('.ng-opt b')].map(b => b.textContent)), ['Play the computer', 'Invite a friend', 'Two players, one phone']);
  await page.evaluate(() => _ng.close()); await tick(page, 400);
  await page.context().close();
}
{
  const page = await open(new Date('2026-12-23T19:30:00'));
  await tick(page, 6000);
  ok('not on another night', [await has(page, 'nittel-sheet'), await page.evaluate(() => document.getElementById('nittel-card').hidden)], [false, true]);
  await page.context().close();
}

console.log('Against the computer:');
{
  const page = await open(new Date('2026-12-24T19:30:00'), { seenNittel: true });
  await tick(page, 1500);
  await page.evaluate(() => openNittel()); await tick(page, 600);
  await page.evaluate(() => { document.querySelector('#ng-level [data-v="easy"]').click(); document.querySelector('#ng-side [data-v="w"]').click(); _ng.startCpu(); });
  await tick(page, 600);
  ok('the board opens with 32 pieces', await page.evaluate(() => document.querySelectorAll('.ch-pc').length), 32);
  await move(page, 'e2', 'e4');
  let replied = false;
  for (let i = 0; i < 40 && !replied; i++) { await tick(page, 300); replied = await page.evaluate(() => /^The computer: /.test(document.getElementById('ch-say').textContent)); }
  ok('you move, the computer answers', [replied, await on(page, 'e4')], [true, 'wp']);
  ok('no chess notation on the screen', await page.evaluate(() => /\d\.\s*[a-hNBRQK]/.test(document.getElementById('ch-screen').innerText)), false);
  ok('the game is kept if you close it', await page.evaluate(() => { _chess.close(); return JSON.parse(localStorage.getItem('chitas_chess_game')).moves.length; }), 2);
  await tick(page, 400);
  await page.evaluate(() => openNittel()); await tick(page, 400);
  ok('…and offered to continue', await page.evaluate(() => document.querySelector('.ng-opt b').textContent), 'Continue your game');
  await page.context().close();
}

console.log('Two players, one phone:');
{
  const page = await open(new Date('2026-12-24T19:30:00'), { seenNittel: true });
  await tick(page, 1500);
  await page.evaluate(() => openNittel()); await tick(page, 400);
  await page.evaluate(() => _ng.start('two')); await tick(page, 500);
  ok('a wrong move is refused', await (async () => { await move(page, 'e2', 'e5'); return on(page, 'e2'); })(), 'wp');
  for (const [a, b] of [['e2', 'e4'], ['e7', 'e5'], ['f1', 'c4'], ['b8', 'c6'], ['d1', 'h5'], ['g8', 'f6'], ['h5', 'f7']]) await move(page, a, b);
  await page.waitForTimeout(3300);
  ok('checkmate ends the game', await page.evaluate(() => [document.querySelector('.ch-card .k')?.textContent, document.querySelector('.ch-card .h')?.textContent]), ['Checkmate', 'White wins']);
  ok('the beaten king topples', await page.evaluate(() => [...document.querySelectorAll('.ch-pc.fall')].map(e => e.dataset.sq)), ['e8']);
  await page.evaluate(() => _chess.undo()); await page.waitForTimeout(400);
  ok('undo takes it back', await page.evaluate(() => [!!document.querySelector('.ch-card'), document.querySelectorAll('.ch-pc.fall').length]), [false, 0]);
  // dragging a piece onto another takes it
  {
    const box = sq => page.locator(`#ch-sqs [data-sq="${sq}"]`).boundingBox(), a = await box('c4'), b = await box('f7');
    await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 20, b.y + 10, { steps: 5 }); await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.up(); await page.waitForTimeout(900);
    ok('a piece can be dragged onto another, which joins the taken ones', await page.evaluate(() => [document.querySelectorAll('#ch-p-bot .ch-pmeta i').length, document.querySelectorAll('.ch-pc').length, document.querySelectorAll('.ch-fly').length]), [1, 31, 0]);
    ok('…and lands there', await on(page, 'f7'), 'wb');
  }
  // a pawn reaches the far side: choose what it becomes
  await page.evaluate(() => _chess.again()); await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById('ch-yes')?.click()); await page.waitForTimeout(400);
  for (const [a, b] of [['h2', 'h4'], ['g7', 'g5'], ['h4', 'g5'], ['h7', 'h6'], ['g5', 'h6'], ['g8', 'f6'], ['h6', 'h7'], ['f6', 'g8'], ['h7', 'g8']]) await move(page, a, b);
  ok('a pawn on the last rank asks what it becomes', await page.evaluate(() => document.querySelectorAll('#ch-promo button').length), 4);
  await page.evaluate(() => document.querySelector('#ch-promo [aria-label="Knight"]').click()); await page.waitForTimeout(500);
  ok('…and becomes it', await on(page, 'g8'), 'wn');
  await page.context().close();
}

console.log('With a friend, on two phones:');
{
  const A = await open(new Date('2026-12-24T19:30:00'), { seenNittel: true, name: 'Mendel' });
  await tick(A, 1500);
  await A.evaluate(() => openNittel()); await tick(A, 400);
  await A.evaluate(() => _ng.invite()); await tick(A, 600);
  const id = [...DB.keys()][0]?.split('/')[1];
  ok('inviting starts a game and waits for the friend', [!!id, await has(A, 'ch-wait-card')], [true, true]);
  const B = await open(new Date('2026-12-24T19:31:00'), { seenNittel: true, name: 'Levi', query: '?chess=' + id });
  await tick(B, 2000); await tick(A, 400);
  ok('the link opens the game for the friend, who joins', [await has(B, 'ch-screen'), DB.get('chessGames/' + id).guest?.n], [true, 'Levi']);
  ok('the inviter stops waiting', await has(A, 'ch-wait-card'), false);
  const hc = DB.get('chessGames/' + id).hc, W = hc === 'w' ? A : B, K = hc === 'w' ? B : A;
  ok('each sees their own side at the bottom', await K.evaluate(() => document.querySelector('#ch-sqs .ch-sq').dataset.sq), 'h1');
  await move(K, 'e7', 'e5');
  ok('it isn\'t your move until it is', DB.get('chessGames/' + id).moves, []);
  await move(W, 'e2', 'e4'); await tick(W, 300); await tick(K, 300);
  ok('a move reaches the other phone', await on(K, 'e4'), 'wp');
  await move(K, 'e7', 'e5'); await tick(K, 300); await tick(W, 300);
  ok('…and the answer comes back', [DB.get('chessGames/' + id).moves, await on(W, 'e5')], [['e2e4', 'e7e5'], 'bp']);
  await W.evaluate(() => { _chess.resign(); document.getElementById('ch-yes').click(); });
  await tick(W, 300); await K.waitForTimeout(3000);
  ok('resigning ends it on both phones', [await K.evaluate(() => document.querySelector('.ch-card .h')?.textContent), await W.evaluate(() => document.querySelector('.ch-card .k')?.textContent)], ['You won!', 'Resigned']);
  await K.evaluate(() => _chess.rematch()); await tick(K, 600); await W.waitForTimeout(1500);
  const next = DB.get('chessGames/' + id).next;
  // K asked, so K invites to the new game, now with the other colour (K played Black)
  ok('a rematch takes both to a new game, sides switched', [!!next, DB.get('chessGames/' + next)?.guest?.n, DB.get('chessGames/' + next)?.hc], [true, W === A ? 'Mendel' : 'Levi', 'w']);
  await A.context().close(); await B.context().close();
}

ok('no errors on the page', pageErrors.filter(e => !/firebase|gstatic|Failed to fetch|NetworkError|Load failed/i.test(e)), []);
await browser.close(); server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll Nittel Nacht tests passed');
process.exit(failed ? 1 : 0);
