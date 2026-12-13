/**
 * GET /api/tanya-enhance?date=YYYY-MM-DD
 *
 * The Tanya guide for that day's Tanya Yomi (see api/_lib/tanya-guide.js): the
 * text in small Hebrew/English pieces, a chapter intro or "so far" recap, a
 * summary, guiding notes (older guides: headings) and the translator's footnotes. The text is never
 * rewritten.
 *
 * The server works out the day's portion itself (from Sefaria's calendar), so
 * the app and the server can't disagree about which text it is.
 *
 *   200  the guide (and the portion's coordinates)
 *   202  being prepared right now: ask again in a few seconds
 *   4xx/502  with { error } saying why there's no guide
 *
 * Costs nothing unless someone learns: the first person to open a day's Tanya
 * (signed in or not) starts preparing it (in the background, about half a
 * minute), and it's saved for good, by text range, for everyone after. A saved
 * guide is served for any date. A new AI guide is only prepared for the last
 * week (for catching up) through tomorrow, so at most about one a day; a guide
 * written ahead (no AI cost) is prepared for any date. &bust=1 (prepare again) is for admins (ADMIN_UIDS).
 *
 * Saving days ahead for offline (header x-chitas-ahead: 1, see _lib/ahead.js):
 * only a guide already made, or one written ahead (made now, no AI); otherwise
 * 404. Never the AI. The Chumash line and the Rambam split work the same way.
 */
import { waitUntil } from '@vercel/functions';
import { getDb, verifyUserToken, isAdmin } from './_lib/firebase.js';
import { readGuide, startPreparing } from './_lib/tanya-guide.js';
import { tanyaPortion } from './_lib/tanya-portion.js';
import { writtenGuide } from './_lib/tanya-written.js';
import { rambamParasHandler } from './_lib/rambam-paras-route.js';
import { chumashGuideHandler } from './_lib/chumash-guide.js';
import { isAhead, notMadeYet } from './_lib/ahead.js';

export const config = { maxDuration: 300 };

// Today's date in New York (the app's schedule follows US Eastern time)
const todayNY = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

const send = (res, status, body) => res.status(status).json(body);

export default async function handler(req, res) {
  // /api/rambam-paras comes here too (vercel.json): the Rambam's Hebrew split to match its English
  if (req.query?.kind === 'rambam-paras') return rambamParasHandler(req, res);
  // …and /api/chumash-guide: the Chumash reader's line, on a day with none written ahead
  if (req.query?.kind === 'chumash-guide') return chumashGuideHandler(req, res);
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
  const date = String(req.query.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return send(res, 400, { error: 'date needed (YYYY-MM-DD)' });

  try {
    const bust = req.query.bust === '1';
    if (bust && !isAdmin(await verifyUserToken(req))) return send(res, 403, { error: 'admins only' });
    const p = await tanyaPortion(date);
    if (!p) return send(res, 404, { error: 'no Tanya Yomi found for ' + date });

    // A guide already made is served for any date, old or new
    const db = getDb();
    const saved = !bust && await readGuide(db, p);
    if (saved) return send(res, 200, reply(p, saved, 'cache'));

    // Making a new one: a guide written ahead costs nothing, so any date;
    // an AI guide only for the last week through tomorrow
    const off = daysBetween(todayNY(), date);
    const written = writtenGuide(p.chapterSlug, p.startVerse, p.endVerse);

    // Saving days ahead for offline: the written guide (made now, no AI), or nothing
    if (isAhead(req)) {
      if (!written) return notMadeYet(res, 'guide');
      const run = await startPreparing(db, p, { writtenOnly: true });
      const guide = run.state === 'started' ? await run.done.catch(() => null) : null;
      return guide ? send(res, 200, reply(p, guide, 'cache')) : notMadeYet(res, 'guide');
    }
    if (!bust && !written && (off < -7 || off > 1)) return send(res, 403, { error: 'no guide was made for this day' });

    const run = await startPreparing(db, p, { force: bust });
    if (run.state === 'busy') return send(res, 202, { preparing: true });
    if (run.state === 'failed') return send(res, 502, { error: 'preparing failed a few minutes ago (' + run.error + '); it will be tried again later' });
    waitUntil(run.done.catch(() => {}));   // keeps going after we answer
    return send(res, 202, { preparing: true });
  } catch (err) {
    console.error('tanya-enhance:', err.message);
    return send(res, 502, { error: 'server problem: ' + err.message });
  }
}

const reply = (p, g, source) => ({
  ...p, source,
  intro: g.intro || '', recap: g.recap || '', summary: g.summary || '',
  notes: g.notes || [], blocks: g.blocks,
  flow: g.flow || 'headings',   // the guide in between: bridges, or (older guides) headings
});
