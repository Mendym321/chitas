/**
 * GET /api/chumash-guide?ref=Genesis 47:28-48:9&parsha=Vayechi
 *
 * (Served by api/tanya-enhance.js, through the rewrite in vercel.json: Vercel's
 * plan allows 12 functions.)
 *
 * The Chumash reader's "Today in the parsha" line, for a day that has no line
 * written ahead in data/guides/chumash.json. Made once per aliyah (one short AI
 * call, well under a cent) and saved for everyone, for good.
 *
 *   200  { ref, line }
 *   202  being made right now by someone else: try again later
 *   429  today's limit of new lines is reached (the reader shows without it)
 *   400/502 with { error }
 *
 * Saving days ahead for offline (header x-chitas-ahead: 1): only a saved line, else 404; never the AI.
 */
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { getDb } from './firebase.js';
import { takeDailyQuota } from './quota.js';
import { isAhead, notMadeYet } from './ahead.js';
import { MODEL, withoutFootnotes } from './rambam-paras.js';

const VERSION = 'v1';
const BOOK = '(?:Genesis|Exodus|Leviticus|Numbers|Deuteronomy)';
const REF = new RegExp(`^${BOOK} \\d{1,3}:\\d{1,3}-\\d{1,3}:\\d{1,3}$`);   // one aliyah, as the app names it
const PARSHA = /^[A-Za-z' ]{2,30}(?:-[A-Za-z' ]{2,30})?$/;                 // "Vayechi", "Vayakhel-Pekudei"
const NEW_PER_DAY = 60;               // new lines a day, for everyone (well under a dollar)
const LOCK_FOR = 60 * 1000;           // longer than one line takes
const SEFARIA = 'https://www.sefaria.org';
const UA = { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; chitas-daily/1.0)' } };

export const guideDocId = ref => Buffer.from(`${ref}|${VERSION}`).toString('base64url');
const send = (res, status, body) => res.status(status).json(body);
const flat = x => typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(flat) : [];

async function fetchAliyah(ref) {
  const r = await fetch(`${SEFARIA}/api/v3/texts/${encodeURIComponent(ref)}?version=english`, UA).then(r => r.json()).catch(() => null);
  const text = flat(r?.versions?.find(v => v.language === 'en')?.text || r?.versions?.[0]?.text || []);
  return text.map(s => withoutFootnotes(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// The house style, shown by lines written ahead (data/guides/chumash.json)
export const SYSTEM = `You write the one-line guide that opens each day's Chumash portion in a daily Chitas app. Many readers are beginners. The line tells plainly WHAT HAPPENS in today's aliyah, so the reader knows the story before reading it.

Rules:
- 1 or 2 sentences, about 25 to 35 words. Never more than 45.
- Tell what happens or what is commanded, in order, in everyday words. No commentary, no lessons, no "in this aliyah", no "we learn", no questions.
- Use these names: Hashem or G-d, Avraham, Sarah, Yitzchak, Rivka, Yaakov, Rachel, Leah, Yosef, Binyamin, Yehudah, Reuven, Shimon, Levi, Menasheh, Ephraim, Moshe, Aharon, Miriam, Yisro, Pharaoh, Egypt, the Jews, the Mishkan, Shabbos, Sedom, bris. A Hebrew word the reader may not know gets a few words of meaning.
- For a portion of laws, name the main laws plainly ("The laws of a Hebrew servant, of hitting a parent, and of an ox that gores.").
- Say only what is in the text you are given.

Examples of the style:
"Avraham, three days after his bris, runs to welcome three guests and serves them a meal. One of them promises that Sarah will have a son by next year, and Sarah laughs."
"The servant reaches the well in Aram Naharayim and asks Hashem for a sign: the girl who offers water to him and to his camels. Rivka does just that, and he bows in thanks."
"Sarah passes away at 127. Avraham asks the people of Ches for a burial place, and buys the Cave of Machpelah from Efron for four hundred silver shekels."

Give the line as "line".`;

const AnswerSchema = z.object({ line: z.string() });

async function askAI(ref, parsha, verses) {
  const response = await new Anthropic().messages.parse({   // reads ANTHROPIC_API_KEY
    model: MODEL,
    max_tokens: 1000,
    system: SYSTEM,
    output_config: { effort: 'low', format: zodOutputFormat(AnswerSchema) },
    messages: [{ role: 'user', content: `Parsha ${parsha}, ${ref}:\n\n` + verses.join('\n') }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) throw new Error('no result (' + response.stop_reason + ')');
  return String(response.parsed_output.line || '').replace(/\s+/g, ' ').trim();
}

export async function chumashGuideHandler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
  const ref = String(req.query.ref || ''), parsha = String(req.query.parsha || '');
  if (!REF.test(ref) || !PARSHA.test(parsha)) return send(res, 400, { error: 'one aliyah needed, e.g. ref=Genesis 47:28-48:9&parsha=Vayechi' });
  try {
    const db = getDb();
    const doc = db.collection('chumash_guides').doc(guideDocId(ref));
    const saved = await doc.get();
    if (saved.exists) return send(res, 200, { ref, line: saved.data().line });
    // Saving days ahead for offline: only a line already made, never the AI
    if (isAhead(req)) return notMadeYet(res, 'line');

    // One at a time per aliyah
    const lock = db.collection('chumash_guides_locks').doc(guideDocId(ref));
    try { await lock.create({ at: Date.now() }); }
    catch {
      const held = (await lock.get().catch(() => null))?.data?.();
      if (Date.now() - (held?.at || 0) < LOCK_FOR) return send(res, 202, { preparing: true });
      await lock.set({ at: Date.now() });
    }
    try {
      if (!(await takeDailyQuota(db, 'all', 'chumash_guides', NEW_PER_DAY))) return send(res, 429, { error: "today's limit of new lines is reached" });
      const verses = await fetchAliyah(ref);
      if (!verses.length) return send(res, 502, { error: 'not available right now' });
      const line = await askAI(ref, parsha, verses);
      if (line.split(' ').length < 8 || line.split(' ').length > 60) throw new Error('line of the wrong length');
      await doc.set({ ref, parsha, line, at: Date.now() });
      return send(res, 200, { ref, line });
    } finally {
      await lock.delete().catch(() => {});
    }
  } catch (err) {
    console.error('chumash-guide:', err.message);
    return send(res, 502, { error: 'not available right now' });
  }
}
