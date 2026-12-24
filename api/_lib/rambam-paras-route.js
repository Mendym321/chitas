/**
 * GET /api/rambam-paras?ref=Mishneh Torah, Sales 4
 *
 * (Served by api/tanya-enhance.js, through the rewrite in vercel.json: Vercel's
 * plan allows 12 functions, and both prepare a reading aid once and save it.)
 *
 * The chapter's Hebrew split to match the paragraphs of its English
 * translation, and its guide (see api/_lib/rambam-paras.js). Worked out once per chapter (one AI call, about 2 cents) and saved
 * for everyone, for good.
 *
 *   200  { ref, halachot: { "3": { he: [pieces], en: [counts] } }, guide: { about, heads, notes } }
 *   202  being worked out right now by someone else: try again later
 *   429  today's limit of new chapters is reached (the text shows without splits)
 *   400/404/502 with { error }
 *
 * Saving days ahead for offline (header x-chitas-ahead: 1): only a saved one, else 404; never the AI.
 *
 * A chapter the daily batch wrote (data/guides/rambam-ai.json): 200 with nothing in it,
 * { written: true }, and never the AI. The app reads that file itself and cuts the
 * Hebrew at the written starts (index.html, _rambamWritten), so an AI answer here
 * was paid for and then not shown.
 */
import { getDb } from './firebase.js';
import { prepareParas, parasDocId } from './rambam-paras.js';
import { takeDailyQuota } from './quota.js';
import { isAhead, notMadeYet } from './ahead.js';
import { readFileSync } from 'node:fs';

// The chapters written ahead by the daily batch, by title ("Testimony 5"). Read once per
// function start; data/guides/rambam-ai.json goes with the function (vercel.json, includeFiles)
let written = null;
export function writtenRambam() {
  if (!written) {
    try { written = JSON.parse(readFileSync(new URL('../../data/guides/rambam-ai.json', import.meta.url), 'utf8')); }
    catch (e) { console.error('rambam-paras: written guides not read:', e.message); written = {}; }
  }
  return written;
}
const isWritten = ref => !!writtenRambam()[ref.replace(/^Mishneh Torah,\s*/, '')];

const REF = /^Mishneh Torah, [A-Za-z' ,\-]{2,60} \d{1,3}$/;   // one chapter
const NEW_PER_DAY = 120;              // new chapters a day, for everyone (a few dollars at most)
const LOCK_FOR = 90 * 1000;           // longer than one preparation takes

const send = (res, status, body) => res.status(status).json(body);
const reply = d => ({ ref: d.ref, halachot: d.halachot || {}, guide: d.guide || null });

export async function rambamParasHandler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
  const ref = String(req.query.ref || '');
  if (!REF.test(ref)) return send(res, 400, { error: 'one Mishneh Torah chapter needed, e.g. "Mishneh Torah, Sales 4"' });
  // Written ahead: the app has its split and guide already, so no AI call (and no saved copy needed)
  if (isWritten(ref)) return send(res, 200, { ref, halachot: {}, guide: null, written: true });
  try {
    const db = getDb();
    const doc = db.collection('rambam_paras').doc(parasDocId(ref));
    const saved = await doc.get();
    if (saved.exists) return send(res, 200, reply(saved.data()));
    // A split saved before the guide was added (v1): the fallback when a new one can't be made now
    const older = async () => { const d = await db.collection('rambam_paras').doc(Buffer.from(`${ref}|v1`).toString('base64url')).get().catch(() => null); return d?.exists ? d.data() : null; };

    // Saving days ahead for offline: only what's already made, never the AI
    if (isAhead(req)) { const o = await older(); return o ? send(res, 200, reply(o)) : notMadeYet(res, 'split'); }

    // One preparation at a time per chapter
    const lock = db.collection('rambam_paras_locks').doc(parasDocId(ref));
    try { await lock.create({ at: Date.now() }); }
    catch {
      const held = (await lock.get().catch(() => null))?.data?.();
      if (Date.now() - (held?.at || 0) < LOCK_FOR) { const o = await older(); return o ? send(res, 200, reply(o)) : send(res, 202, { preparing: true }); }
      await lock.set({ at: Date.now() });
    }
    try {
      if (!(await takeDailyQuota(db, 'all', 'rambam_paras', NEW_PER_DAY))) { const o = await older(); return o ? send(res, 200, reply(o)) : send(res, 429, { error: "today's limit of new chapters is reached" }); }
      let result;
      try { result = await prepareParas(ref); }
      catch (e) { const o = await older(); if (o) { console.error('rambam-paras:', e.message, '(showing the earlier split)'); return send(res, 200, reply(o)); } throw e; }
      await doc.set(result);
      return send(res, 200, reply(result));
    } finally {
      await lock.delete().catch(() => {});
    }
  } catch (err) {
    console.error('rambam-paras:', err.message);
    return send(res, err.status === 404 ? 404 : 502, { error: err.status === 404 ? err.message : 'not available right now' });
  }
}
