// The Tanya guide for one daily portion: the text cut into small Hebrew/English
// pairs, with a chapter intro (first day of a chapter), a "so far" recap
// (other days), a summary of today, a few plain-words bridges that help follow the argument (older guides: headings), and
// the translator's footnotes.
//
// The text itself is NEVER rewritten: the AI only says where each piece starts
// and we cut the original Sefaria text there (tanya-split.js). Everything the
// AI writes (intro, recap, summary, headings) is shown in the app as the guide,
// separate from the text.
//
// Prepared once per portion, the first time anyone opens it, then saved in
// Firestore for good and shared by everyone (see /api/tanya-enhance).
import { createHash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { applySplits } from './tanya-split.js';
import { cleanTanyaHtml, isHagahahHtml, withoutNotes } from './tanya-text.js';
import { writtenGuide } from './tanya-written.js';

export const MODEL = 'claude-opus-5-5';
const SEFARIA = 'https://www.sefaria.org';
const CACHE_VERSION = 'v11';         // v11 = bridges in place of headings (Dec 2026); v8 = headings. Guides are saved by text, so a portion that comes round next year is read, not prepared again: change this only when the guide's format changes (v9, guiding notes, was tried and dropped)

export function guideDocId(slug, startVerse, endVerse) {
  return Buffer.from(`slug:${slug}|${startVerse}|${endVerse ?? 'end'}|${CACHE_VERSION}`).toString('base64url');
}

function flatRaw(x) {
  if (!x) return [];
  if (typeof x === 'string') return [x];
  if (Array.isArray(x)) return x.flatMap(flatRaw);
  return [];
}

// A whole chapter, raw HTML, fetched the same way the app does (url slug first)
export async function fetchChapter(chapterSlug) {
  const get = ref => fetch(`${SEFARIA}/api/texts/${encodeURIComponent(ref)}?lang=bi&context=0&commentary=0`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; chitas-daily/1.0)' } }).then(r => r.json()).catch(() => null);
  let d = await get(chapterSlug);
  if (!d?.he?.length && !d?.text?.length) d = await get(chapterSlug.replace(/_/g, ' ').replace(/\.(\d+)$/, ' $1'));
  return { allHe: flatRaw(d?.he || []), allEn: flatRaw(d?.text || []) };
}

// ── What the AI is asked ──────────────────────────────────────────────────────
const GuideSchema = z.object({
  chapterIntro: z.string(),
  recap: z.string(),
  summary: z.string(),
  segments: z.array(z.object({
    index: z.number().int(),
    title: z.string(),
    bridge: z.string(),
    splits: z.array(z.object({ he: z.string(), en: z.string(), title: z.string(), bridge: z.string() })),
  })),
});

const SYSTEM = `You prepare the daily Tanya portion for people who learn it every day, many of them beginners. The reader shows the Hebrew and its English translation side by side, in small pieces, with a light guide around it. You never change the text; you only say where pieces start and write the guide.

1. PIECES ("segments"). Today's portion comes in segments labelled [segment 1 of N], [segment 2 of N], and so on; "index" is that number (1 to N), whatever the chapter's own numbering. List EVERY segment, in order. Cut each one into small pieces so a beginner can take it in one breath: a piece is one step of the argument, usually one clause, about 5 to 15 English words (two lines on a phone). Cut at sentence ends, semicolons, colons and dashes, and before a new step such as "therefore", "for", "however", "that is", "this means", "as is written", "but", "rather", a quoted verse or a new example, wherever BOTH languages have a matching break. Never leave a piece longer than about 20 English words if there is any matching break inside it; never cut a piece shorter than about 4 words, and never cut inside a quotation. For each cut give the first 3 to 6 words of the new piece, copied exactly from the text, in Hebrew ("he") and in the English that translates it ("en"). The text before the first cut is the segment's first piece.

2. BRIDGES. A bridge is what a good chavruta, sitting next to the reader, would say out loud: shown in a shaded box just before a piece. Speak up ONLY at these moments: (a) A HIDDEN STEP: the text assumes a link the reader wouldn't see ("Fasting was the traditional way to atone for sins. Since few can manage it now, he offers another way."); (b) SOMETHING YOU MUST KNOW to follow the next line: a term, a person, a source or a practice ("'Remember' and 'Observe' are the two words the Torah uses for Shabbos, in the two tellings of the Ten Commandments."; "Rabbah was one of the great sages of the Talmud."); (c) AFTER A HARD STRETCH, rarely: one sentence saying where the argument has landed, only when the last few pieces were dense ("So the oath raises two questions: the Mishnah says the opposite, and seeing yourself as wicked would only make you sad or careless."). NEVER: at the start (the intro or recap covers it); to announce a new topic (that's a title's job); to repeat or preview the next line in other words; during a plain appeal, a story or a list of instructions; two bridges with only a piece or two between them. HOW TO WRITE ONE: when a hidden step answers a question the reader would ask ("why?", "what does this have to do with that?"), let the bridge read as that answer, sometimes question first ("Why fear and love, for deeds? Because…"); point back to the Tanya's own analogy when it gives one, and never invent an analogy that adds a claim; give a word's everyday meaning first. Many portions need only 1 to 3 bridges, and some none. Usually ONE sentence, at most two, under 30 words. Stay strictly inside the text: explain what it says; never add ideas, sources, opinions or lessons it doesn't contain. WHERE IT GOES: a set-up, (a) or (c), goes just before the piece it leads into. Something you must know, (b), goes right AFTER the piece where that word, name, verse or source first appears, at the next sentence end: never before the reader has seen it ("This verse…" must follow the verse). A bridge stands just before the piece it is attached to, so attach a (b) bridge to the piece that follows the one with the word. Put a bridge on the segment ("bridge", when it comes just before the segment's start) or on a cut ("bridge" in that split); use "" everywhere else.

2b. TITLES. Titles show the shape of the portion at a glance: where each new part begins (a new question, the answer, a new subject, a proof, a practical rule). 3 to 7 plain English words, sentence case, no final period. A title says something: what the reader will learn in that stretch, as the point itself or the question it answers, understood before reading it, e.g. "Every Jew has two souls", "Who leads the davening?", "Instead of fasting, give charity". Never a bare label ("The question", "Two problems"). Usually 3 to 5 in a portion, the first on the opening piece. A change of topic gets a title, not a bridge. Put it on the segment ("title") or on a cut ("title" in that split); a title and a bridge may stand at the same piece (the bridge comes first, then the title, just above the text). Use "" everywhere else.

3. "chapterIntro": only when the portion starts at the beginning of the chapter. One or two sentences, under 30 words: where the previous chapter left off and what this one takes up (e.g. "Chapter 1 asked who the beinoni is. Here he begins to answer, with the two souls in every Jew."). Otherwise "".

4. "recap": only when the portion starts in the middle of the chapter. One or two sentences, under 30 words: the thread so far, leading into where today picks up (e.g. "Yesterday he showed that the beinoni has no sins at all. Today: what a real tzaddik is."). Otherwise "".

5. "summary": read after the text. One or two sentences, under 30 words: where today's portion landed, in plain words (e.g. "The Tanya ends with practical requests: daven together at one pace, finish the Talmud every year, and keep Shabbos inside too, without idle talk.").

HOW TO WRITE THE GUIDE. Its only job is to help the reader follow what today's Tanya says and how it flows, the way a helpful chavruta would. Write in full, natural sentences, warm and plain, as you'd say them out loud; never telegraphic fragments ("So: chosen leaders… Now more rules."), chains of semicolons, slogans or dramatic build-ups. Say "the Alter Rebbe" or "he", "davening", "Hashem" or "G-d", as a chassidic reader would; explain a term in a few plain words the first time it matters. Short is good, but clear comes first. Bridges, titles, intro and summary are plain English, with no untranslated Hebrew words. Stay precise and faithful to the text: no forward references to later portions, no invented sources, no sermonizing.`;

async function askAI({ book, chapterNum, startVerse, heSegs, enSegs, before, previous, feedback }) {
  const parts = [`${book}, chapter ${chapterNum}. ${startVerse > 1 ? "Today's portion starts in the middle of the chapter." : "Today's portion starts at the beginning of the chapter."}`];
  if (previous) parts.push(`For context, the end of the previous chapter (English):\n${previous}`);
  if (before) parts.push(`For context, the chapter so far, before today's portion (English):\n${before}`);
  const n = heSegs.length;
  parts.push(`Today's portion (${n} segments):\n\n` + heSegs.map((he, i) => `[segment ${i + 1} of ${n}]\nHE: ${he}\nEN: ${enSegs[i] || ''}`).join('\n\n'));
  if (feedback) parts.push(feedback);
  const response = await new Anthropic().messages.parse({  // reads ANTHROPIC_API_KEY
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: 'low', format: zodOutputFormat(GuideSchema) },
    messages: [{ role: 'user', content: parts.join('\n\n') }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) throw new Error('no result (' + response.stop_reason + ')');
  return { ...response.parsed_output, usage: response.usage };
}

// What one run cost, from the tokens it used (Opus 5.5: $4 per million in, $20 per million out)
const costOf = u => u ? Math.round(((u.input_tokens || 0) * 4 + (u.output_tokens || 0) * 20) / 1e6 * 10000) / 10000 : null;

// ── Read, or prepare, the guide for one portion ───────────────────────────────
// A portion is { chapterSlug, startVerse, endVerse } (endVerse null = to the end
// of the chapter). Guides are saved by these text coordinates, not by date, so
// a portion that comes round again (next year, or the same range in another
// cycle) is never prepared twice.
const guideDoc = (db, p) => db.collection('tanya_enhanced').doc(guideDocId(p.chapterSlug, p.startVerse, p.endVerse));

// A written guide's fingerprint: when the written words change, the saved copy
// is made again from them (no AI), not kept
const writtenRev = w => w ? createHash('sha1').update(JSON.stringify(w)).digest('hex').slice(0, 12) : '';

export async function readGuide(db, p) {
  try {
    const hit = await guideDoc(db, p).get();
    const saved = hit.exists ? hit.data() : null;
    const w = writtenGuide(p.chapterSlug, p.startVerse, p.endVerse);
    // A saved guide counts only if it was made from the written guide as it is now (or by the
    // AI because that written guide didn't fit the text): an AI guide from before a guide was
    // written, or from an earlier version of it, is made again, from the written one, free
    if (saved && (saved.writtenRev || '') !== writtenRev(w)) return null;
    if (saved?.blocks?.length) return saved;
  } catch (e) { console.warn('tanya cache read:', e.message); }
  return null;
}

const PREPARING_FOR = 5 * 60 * 1000;   // longer than a run can last (maxDuration)
const WAIT_AFTER_FAILURE = 10 * 60 * 1000;

// Start preparing a portion, one run at a time (a lock in Firestore):
//   { state: 'started', done }   done = promise of the guide (saved when it resolves)
//   { state: 'busy' }            someone else is preparing it right now
//   { state: 'failed', error }   the last try failed a few minutes ago; not retried
//                                yet, so a lasting problem can't keep costing money
//   writtenOnly: only from a guide written ahead; if it doesn't fit the text,
//   nothing is made (no AI), and no failure is kept (someone reading still gets their try)
export async function startPreparing(db, p, { force = false, writtenOnly = false } = {}) {
  const lock = db.collection('tanya_locks').doc(guideDocId(p.chapterSlug, p.startVerse, p.endVerse));
  try { await lock.create({ at: Date.now(), state: 'preparing' }); }
  catch {
    const held = (await lock.get().catch(() => null))?.data?.();
    const age = Date.now() - (held?.at || 0);
    if (!force && held?.state === 'preparing' && age < PREPARING_FOR) return { state: 'busy' };
    if (!force && held?.state === 'failed' && age < WAIT_AFTER_FAILURE) return { state: 'failed', error: held.error || 'failed' };
    await lock.set({ at: Date.now(), state: 'preparing' });
  }
  const done = generate(db, guideDoc(db, p), p.chapterSlug, p.startVerse, p.endVerse, { writtenOnly }).then(
    async guide => { await lock.delete().catch(() => {}); return guide; },
    async err => {
      if (writtenOnly) { await lock.delete().catch(() => {}); throw err; }
      console.error('tanya guide:', err.message); await lock.set({ at: Date.now(), state: 'failed', error: err.message }).catch(() => {}); throw err; });
  return { state: 'started', done };
}

// The AI's segment for each of today's segments. It's asked to number them 1..N;
// if it numbered them by the chapter instead (startVerse, startVerse+1, ...) or
// just listed them in order, they're still lined up correctly.
export function segmentsInOrder(aiSegs, n, startVerse) {
  const list = (aiSegs || []).filter(x => Number.isInteger(x?.index));
  const fits = off => list.length && list.every(x => x.index - off >= 1 && x.index - off <= n);
  const off = fits(0) ? 0 : fits(startVerse - 1) ? startVerse - 1 : null;
  if (off !== null) { const by = {}; list.forEach(x => { by[x.index - off] = x; }); return Array.from({ length: n }, (_, i) => by[i + 1] || {}); }
  return Array.from({ length: n }, (_, i) => list.length === n ? list[i] : {});
}

// Cut the ORIGINAL text at the starts the AI found (unknown starts are ignored)
export function assemble(ai, heSegs, enSegs, hagahah, startVerse) {
  const segs = segmentsInOrder(ai.segments, heSegs.length, startVerse);
  const blocks = [];
  heSegs.forEach((he, i) => {
    const seg = segs[i] || {};
    // A bridge (or, in written guides from before Dec 2026, a heading) goes before the piece it leads into
    const splits = (seg.splits || []).map(x => ({ ...x, heading: x.bridge ?? x.heading }));
    applySplits(he, enSegs[i], splits).forEach((p, k) => {
      if (!p.he && !p.en) return;
      const heading = k === 0 ? String(seg.bridge ?? seg.heading ?? '').trim() : p.heading;
      const title = k === 0 ? String(seg.title ?? '').trim() : p.title;   // a short heading above the piece
      blocks.push({ he: p.he, en: p.en, isHagahah: hagahah[i], ...(heading && !hagahah[i] ? { heading } : {}), ...(title && !hagahah[i] ? { title } : {}) });
    });
  });
  return blocks;
}

// A guide written ahead (tanya-written.js), cut into the live text: the blocks,
// or null if it doesn't fit (a segment or a cut it names isn't in the text)
export function writtenBlocks(w, heSegs, enSegs, hagahah, startVerse) {
  if (!w || (w.segments || []).length !== heSegs.length) return null;
  const segs = segmentsInOrder(w.segments, heSegs.length, startVerse);
  const fits = heSegs.every((he, i) => applySplits(he, enSegs[i], segs[i].splits || []).length === (segs[i].splits || []).length + 1);
  return fits ? assemble(w, heSegs, enSegs, hagahah, startVerse) : null;
}

const words = s => withoutNotes(s).split(/\s+/).filter(Boolean).length;
// Higher is better: small pieces, and titles (bridges are only where needed, so none is fine)
export function score(blocks) {
  const body = blocks.filter(b => !b.isHagahah);
  if (!body.length) return 0;
  const avg = body.reduce((t, b) => t + words(b.en), 0) / body.length;
  return (body.some(b => b.title) ? 1 : 0) + 20 / Math.max(avg, 1);
}
// Pieces a reader would find long on a phone (eight lines and more in the half-width column)
const LONG_PIECE = 28;
export const longPieces = blocks => blocks.filter(b => !b.isHagahah && words(b.en) > LONG_PIECE);
export const looksGood = blocks => {
  const body = blocks.filter(b => !b.isHagahah);
  return body.length > 0 && body.some(b => b.title) && body.reduce((t, b) => t + words(b.en), 0) / body.length <= 22
    && !longPieces(blocks).length;
};
const addUsage = (a = {}, b = {}) => ({ input_tokens: (a.input_tokens || 0) + (b.input_tokens || 0), output_tokens: (a.output_tokens || 0) + (b.output_tokens || 0) });

async function generate(db, cacheDoc, chapterSlug, startVerse, endVerse, { writtenOnly = false } = {}) {
  const { allHe, allEn } = await fetchChapter(chapterSlug);
  const s = startVerse - 1, e = endVerse ?? Math.max(allHe.length, allEn.length);
  const rawHe = allHe.slice(s, e), rawEn = allEn.slice(s, e);
  if (!rawHe.length && !rawEn.length) throw Object.assign(new Error('no text for that portion'), { status: 404 });

  const notes = [], heSegs = [], enSegs = [], hagahah = [];
  for (let i = 0; i < Math.max(rawHe.length, rawEn.length); i++) {
    hagahah.push(isHagahahHtml(rawHe[i], rawEn[i]));
    heSegs.push(cleanTanyaHtml(rawHe[i]));
    enSegs.push(cleanTanyaHtml(rawEn[i], notes));
  }

  const chapterNum = +chapterSlug.match(/\.(\d+)$/)[1];
  const before = allEn.slice(0, s).map(x => cleanTanyaHtml(x)).join(' ');
  let previous = '';
  if (startVerse === 1 && chapterNum > 1) {
    const prev = await fetchChapter(chapterSlug.replace(/\.\d+$/, '.' + (chapterNum - 1)));
    previous = prev.allEn.slice(-3).map(x => cleanTanyaHtml(x)).join(' ');
  }
  // Written ahead for this portion? Then no AI call at all
  const w = writtenGuide(chapterSlug, startVerse, endVerse);
  const wBlocks = writtenBlocks(w, heSegs, enSegs, hagahah, startVerse);
  if (w && !wBlocks) console.warn('tanya guide: the written guide for', chapterSlug, startVerse, "doesn't fit the text;", writtenOnly ? 'not made now (saving ahead)' : 'asking the AI');
  if (wBlocks) {
    const guide = {
      slug: chapterSlug, startVerse, endVerse: endVerse ?? 'end',
      intro: startVerse === 1 ? String(w.chapterIntro || '').trim() : '',
      recap: startVerse > 1 ? String(w.recap || '').trim() : '',
      summary: String(w.summary || '').trim(),
      notes, blocks: wBlocks, flow: w.flow || 'headings', model: 'written', writtenRev: writtenRev(w), generatedAt: new Date().toISOString(),
      usage: { inputTokens: 0, outputTokens: 0, costUSD: 0 },
    };
    await cacheDoc.set(guide);
    return guide;
  }

  // Only from what's written (saving days ahead): never the AI
  if (writtenOnly) throw Object.assign(new Error('no written guide that fits the text'), { notAsked: true });

  const book = chapterSlug.replace(/\.\d+$/, '').replace(/_/g, ' ');  // e.g. "Tanya, Part IV; Iggeret HaKodesh"
  const ask = feedback => askAI({ book, chapterNum, startVerse, heSegs, enSegs: enSegs.map(withoutNotes), before, previous, feedback });
  let ai = await ask();
  let blocks = assemble(ai, heSegs, enSegs, hagahah, startVerse);
  // Quality check: pieces still long, or no titles → ask once more, keep the better one
  if (!looksGood(blocks)) {
    // Name the long pieces, so the second try cuts exactly those
    const long = longPieces(blocks).map(b => '"' + withoutNotes(b.en).split(/\s+/).slice(0, 8).join(' ') + '…" (' + words(b.en) + ' words)');
    const again = await ask('A first try came back with pieces that were too long or without titles. Please list every segment with its cuts (pieces of about 5 to 15 English words, none over 20), titles where each new part begins, and bridges only where a reader would need one.'
      + (long.length ? ' These pieces were too long; cut each where both languages have a matching break: ' + long.join('; ') + '.' : '')).catch(() => null);
    if (again) {
      const b2 = assemble(again, heSegs, enSegs, hagahah, startVerse);
      ai = { ...(score(b2) > score(blocks) ? again : ai), usage: addUsage(ai.usage, again.usage) };
      if (score(b2) > score(blocks)) blocks = b2;
    }
  }

  const guide = {
    slug: chapterSlug, startVerse, endVerse: endVerse ?? 'end',
    intro: startVerse === 1 ? String(ai.chapterIntro || '').trim() : '',
    recap: startVerse > 1 ? String(ai.recap || '').trim() : '',
    summary: String(ai.summary || '').trim(),
    notes, blocks, flow: 'bridges', model: MODEL, writtenRev: writtenRev(w), generatedAt: new Date().toISOString(),
    // Kept so the real cost can be checked in Firebase (collection tanya_enhanced)
    usage: { inputTokens: ai.usage?.input_tokens ?? null, outputTokens: ai.usage?.output_tokens ?? null, costUSD: costOf(ai.usage) },
  };
  await cacheDoc.set(guide);   // if saving fails, this counts as a failed run (no paying again right away)
  return guide;
}
