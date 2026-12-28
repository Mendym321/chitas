/**
 * Browser test: in Israel, the Chumash follows Israel's parsha. Some years
 * Israel reads a parsha a week before the rest of the world (here: June 2027,
 * Beha'alosecha in Israel while outside Israel it's still Nasso). Automatic
 * from the phone's timezone, or set by hand in Settings; outside those weeks
 * nothing changes. Internet blocked.
 *
 * Run:  cd tools && npm run test:israel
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
const errors = [];

// A phone in a timezone, on a day at 10 am there ('2027-06-14T10:00:00+03:00')
async function open(when, tz, place) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: tz });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message.split('\n')[0]));
  p.__asked = [];
  await p.clock.install({ time: new Date(when) });
  await p.route(u => !u.href.startsWith(url), r => {
    const u = r.request().url(), H = { 'Access-Control-Allow-Origin': '*' };
    p.__asked.push(u);
    if (u.includes('hebcal.com/leyning')) return r.fulfill({ headers: H, json: { items: [] } });
    if (u.includes('hebcal.com/converter')) return r.fulfill({ headers: H, json: { hd: 7, hm: 'Sivan', hy: 5787 } });
    if (u.includes('hebcal.com')) return r.fulfill({ headers: H, json: { items: [] } });
    return r.abort();
  });
  await p.addInitScript(([place]) => { try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1');
    localStorage.setItem('chitas_v78', JSON.stringify({ uid: '', name: 'M', rambamTrack: '3', rambamTrackAsked: true, started: true, done: {}, signinPrompted: true }));
    localStorage.setItem('chitas_whatsnew', 'x'); localStorage.setItem('chitas_nittel', '2099');
    if (place) localStorage.setItem('chitas_place', place); } } catch {} }, [place]);
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof schedule !== 'undefined' && schedule && schedule.chumash && schedule.chumash.subtitle, null, { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(300);
  return p;
}
const chumash = p => p.evaluate(() => [schedule.chumash.subtitle, schedule.chumash.sefariaRef]);
const setting = p => p.evaluate(() => { renderProfile(); return [document.getElementById('ps-il-sw').getAttribute('aria-checked'), document.getElementById('ps-il-sub').textContent]; });
const close = p => p.context().close();

const JUNE = '2027-06-14T10:00:00';   // Monday; outside Israel Nasso, in Israel Beha'alosecha
console.log('In Israel (by the phone\'s timezone):');
{
  const p = await open(JUNE + '+03:00', 'Asia/Jerusalem');
  ok('Today\'s Chumash is Israel\'s parsha', await chumash(p), ["Beha'alotcha · Aliya 2", 'Numbers 8:15-8:26']);
  ok('Settings: "In Israel" is on, set from the timezone', await setting(p), ['true', "Chumash follows the parsha read in Israel. Set from your phone's timezone."]);
  ok('the Review asks about Israel\'s Chumash', await p.evaluate(async () => (await _quizPassage('chumash'))?.refs), ['Numbers 8:15-8:26']);
  ok('yesterday (Sunday) is Beha\'alosecha 1 too', await p.evaluate(() => { const d = new Date(appNow()); d.setDate(d.getDate() - 1); return getChumashDayLabel(d); }), "Beha'alotcha · Aliya 1");
  await p.evaluate(() => _shnayimHaftoros('2027-06-14').catch(() => null));
  ok('Shnayim Mikra\'s haftorah is asked for Israel', p.__asked.filter(u => u.includes('hebcal.com/leyning')).map(u => /[?&]i=on/.test(u)), [true]);
  await close(p);
}

console.log('Outside Israel, the same day:');
{
  const p = await open(JUNE + '-04:00', 'America/New_York');
  ok('Today\'s Chumash is as before: Nasso', await chumash(p), ['Nasso · Aliya 2', 'Numbers 4:38-4:49']);
  ok('Settings: "In Israel" is off', await setting(p), ['false', "Chumash follows the parsha read outside Israel. Set from your phone's timezone."]);
  await p.evaluate(() => _shnayimHaftoros('2027-06-14').catch(() => null));
  ok('the haftorah is asked as before (no Israel)', p.__asked.filter(u => u.includes('hebcal.com/leyning')).map(u => /[?&]i=on/.test(u)), [false]);

  console.log('Set by hand:');
  await p.evaluate(() => setInIsrael(true)); await p.waitForTimeout(400);
  ok('switched on in New York: Israel\'s parsha', await chumash(p), ["Beha'alotcha · Aliya 2", 'Numbers 8:15-8:26']);
  ok('…kept, and says so', [await p.evaluate(() => localStorage.getItem('chitas_place')), (await setting(p))[1]], ['il', "Chumash follows the parsha read in Israel. Set by you."]);
  await p.evaluate(() => setInIsrael(false)); await p.waitForTimeout(400);
  ok('switched off again: back to automatic, and Nasso', [await p.evaluate(() => localStorage.getItem('chitas_place')), await chumash(p)], [null, ['Nasso · Aliya 2', 'Numbers 4:38-4:49']]);

  console.log('A trip:');
  await p.evaluate(() => { window._tzIsrael = () => true; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(600);
  ok('landed in Israel (the phone\'s timezone changed): Israel\'s parsha when the app comes back', await chumash(p), ["Beha'alotcha · Aliya 2", 'Numbers 8:15-8:26']);
  await p.evaluate(() => { window._tzIsrael = () => false; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(600);
  ok('…and back home: Nasso', await chumash(p), ['Nasso · Aliya 2', 'Numbers 4:38-4:49']);
  await close(p);
}
{
  const p = await open(JUNE + '+03:00', 'Asia/Jerusalem', 'out');
  ok('in Israel but set to "outside Israel" by hand: stays outside', await chumash(p), ['Nasso · Aliya 2', 'Numbers 4:38-4:49']);
  await close(p);
}

console.log('Most weeks are the same everywhere:');
{
  const a = await open('2026-12-22T10:00:00+02:00', 'Asia/Jerusalem'), b = await open('2026-12-22T10:00:00-05:00', 'America/New_York');
  const [x, y] = [await chumash(a), await chumash(b)];
  ok('Tuesday 22 Dec 2026: Vayechi 3 in Israel and outside', [x, y], [['Vayechi · Aliya 3', 'Genesis 48:17-48:22'], ['Vayechi · Aliya 3', 'Genesis 48:17-48:22']]);
  await close(a); await close(b);
}

ok('no errors on the page', errors.filter(e => !/firebase|gstatic|Failed to fetch|NetworkError|Load failed/i.test(e)), []);
await browser.close(); server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll Israel tests passed');
process.exit(failed ? 1 : 0);
