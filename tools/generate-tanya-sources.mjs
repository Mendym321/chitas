/**
 * Generates ../data/tanya-sources/<part>.json: which quotes in the Tanya come from where.
 * The Tanya reader underlines each one (dotted, in Tanya's colour); a tap opens the
 * verse or the Sages' words in the source pop-up, the same one as Rashi's sources.
 *
 * Our Hebrew Tanya (Kehot, from Sefaria) marks every quote in ״…״. For each quote:
 *   1. Candidates: the sources Sefaria links to that paragraph (verses, Gemara,
 *      Mishnah, Midrash, Zohar, Rambam), and the sources Kehot's English footnotes
 *      in that paragraph name ("Job 31:2", "Berachot 61b").
 *   2. Every candidate is fetched and the quote's own words are looked for in it,
 *      in order, word for word (vowels, spelling with or without ו/י, and the ways
 *      of writing G-d's Name aside). A quote cut short with וגו' or כו' must have
 *      each piece there, in order.
 *   3. It's kept only if exactly one source has the words (or several, and a
 *      footnote beside the quote names one of them). A daf or chapter is narrowed
 *      to the passage that has the words.
 * A quote of one word, or one no source passes, stays plain: better nothing than
 * a wrong source.
 *
 * The English: Kehot's translation puts a footnote right after a quote. When that
 * footnote names the same source as the Hebrew quote it translates, the English
 * quote gets the same line.
 *
 * Output, per part: { "<chapter>": [ { p, he, ref, en? }, … ] }
 *   p: the paragraph (1-based, Sefaria's numbering), he: the quote's words as printed
 *   (no vowels), ref: the Sefaria ref, en: the English quote's words (when tied)
 *
 * Run:  node tools/generate-tanya-sources.mjs  [--cache /tmp/tc]  [--report /tmp/report.txt]
 */
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'data', 'tanya-sources');
const SEFARIA = 'https://www.sefaria.org';
const arg = k => process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null;
const CACHE = arg('--cache');
const REPORT = arg('--report');
export const PARTS = [
  ['Tanya,_Part_I;_Likkutei_Amarim', 53, 'likkutei-amarim'],
  ['Tanya,_Part_II;_Shaar_HaYichud_VehaEmunah', 12, 'shaar-hayichud'],
  ['Tanya,_Part_III;_Iggeret_HaTeshuvah', 12, 'iggeret-hateshuvah'],
  ['Tanya,_Part_IV;_Iggeret_HaKodesh', 32, 'iggeret-hakodesh'],
  ['Tanya,_Part_V;_Kuntres_Acharon', 9, 'kuntres-acharon'],
];
// Sefaria's links from these shelves can be a quote's source (not commentaries or later works)
const KINDS = new Set(['Tanakh', 'Talmud', 'Mishnah', 'Midrash', 'Kabbalah', 'Halakhah', 'Targum']);
const NOT_SOURCES = /^(Legends of the Jews|Shulchan Arukh|Kitzur|Mishnah Berurah|Arukh HaShulchan|Tur\b|Sefer HaChinukh|Peninei)/;

// ── Fetching (with a cache on disk, and patience when Sefaria is busy) ─────────
if (CACHE) mkdirSync(CACHE, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJson(url, key) {
  const file = CACHE && path.join(CACHE, key.replace(/[\/\\:?*"<>|]/g, '_') + '.json');
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let t = 0; t < 6; t++) {
    try {
      const r = await fetch(url);
      if (r.ok) { const txt = await r.text(); if (file) writeFileSync(file, txt); return JSON.parse(txt); }
      if (r.status === 404 || r.status === 400) return null;
    } catch (e) { /* again */ }
    await sleep(3000 * (t + 1));
  }
  throw new Error('Could not fetch ' + url);
}
const textOf = ref => getJson(SEFARIA + '/api/texts/' + encodeURIComponent(ref) + '?context=0&commentary=0', 's_' + ref);
const flat = x => !x ? [] : typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(flat) : [];

// ── Hebrew words, compared loosely only where printings differ ─────────────────
const FINAL = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const CUT = /^(וגו|וגומר|כו|וכו|וכולי|וכו׳|גו)$/;   // "and so on": the quote goes on in the source
export function heWords(html) {
  const s = String(html || '').normalize('NFKD')   // (letters like ﬠ, a wide ayin, as plain letters)
    .replace(/<i class="footnote">[\s\S]*?<\/i>/g, ' ').replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\{[^}]*\}/g, ' ')
    .replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '')   // vowels and cantillation (not the maqaf)
    .replace(/[\u05BE\u2010-\u2015-]/g, ' ')       // maqaf and dashes: two words
    .replace(/[׳’`]/g, "'").replace(/[״"]/g, '"');
  const out = [];
  for (let w of s.split(/[^\u05D0-\u05EA'"]+/)) {
    if (!w) continue;
    const bare = w.replace(/['"]/g, '');
    if (CUT.test(bare) || CUT.test(w.replace(/'$/, ''))) { out.push('|'); continue; }
    w = w.replace(/'+$/, "'").replace(/"/g, '');
    // G-d's Name, however written: ה' / הוי' / יהוה / ידו"ד (with prefix letters too)
    const m = w.match(/^([ובלמשהכ]{0,3}?)(יהוה|ה'|הוי'|הויה|ידוד|יקוק|הוי"ה)$/);
    if (m) { out.push(m[1] + '#'); continue; }
    w = w.replace(/'/g, '');
    if (!w) continue;
    w = w.replace(/^([ובלמשהכ]{0,3}?)אלק/, '$1אלה');   // אלקים = אלהים
    w = [...w].map(c => FINAL[c] || c).join('');
    out.push(w);
  }
  return out;
}
// ו and י come and go between spellings (חסר and מלא)
const loose = w => w === '|' || w.endsWith('#') ? w : (w.replace(/[וי]/g, '') || w);
const looseAll = ws => ws.map(loose);
// The quote's pieces (split at וגו' / כו') all there, in order; → the index after the last, or -1
function findPieces(src, pieces) {
  let from = 0;
  for (const piece of pieces) {
    let at = -1;
    outer: for (let i = from; i + piece.length <= src.length; i++) {
      for (let k = 0; k < piece.length; k++) if (src[i + k] !== piece[k]) continue outer;
      at = i; break;
    }
    if (at < 0) return -1;
    from = at + piece.length;
  }
  return from;
}
export const piecesOf = ws => looseAll(ws).join(' ').split('|').map(x => x.trim().split(' ').filter(Boolean)).filter(p => p.length);

// A source's text, split in its passages, and the passage(s) with the quote → narrowed ref
async function verify(ref, pieces) {
  const d = await textOf(ref).catch(() => null);
  if (!d || d.error) return null;
  // a run over several dafim ("Tikkunei Zohar 1a:1-16b:4"): the one passage (or two) on one amud with the words
  if (Array.isArray(d.he) && d.he.some(Array.isArray)) {
    const m = String(d.sections?.[0] || '').match(/^(\d+)([ab])$/);
    if (!m) return null;   // (a run over chapters: not narrowed, so not used)
    const first = (+m[1]) * 2 - (m[2] === 'a' ? 1 : 0);
    for (let j = 0; j < d.he.length; j++) {
      const amudSegs = (Array.isArray(d.he[j]) ? d.he[j] : [d.he[j]]).map(x => looseAll(heWords(flat(x).join(' '))).filter(w => w !== '|'));
      const n = first + j, amud = Math.ceil(n / 2) + (n % 2 ? 'a' : 'b'), off = j === 0 ? (+d.sections[1] || 1) : 1;
      for (let len = 1; len <= 2; len++)
        for (let i = 0; i + len <= amudSegs.length; i++)
          if (findPieces(amudSegs.slice(i, i + len).flat(), pieces) >= 0)
            return d.book + ' ' + amud + ':' + (off + i) + (len > 1 ? '-' + (off + i + len - 1) : '');
    }
    return null;
  }
  const segs = Array.isArray(d.he) ? d.he.map(x => flat(x).join(' ')) : [String(d.he || '')];
  const words = segs.map(s => looseAll(heWords(s)).filter(w => w !== '|'));
  const all = words.flat();
  if (findPieces(all, pieces) < 0) return null;
  // the narrowest run of passages that holds the whole quote
  // a whole chapter or daf ("Berakhot 61b": passages 1, 2, …) or a run in one chapter ("Exodus 13:1-10")
  const r = d.ref || ref;
  if (!Array.isArray(d.he) || segs.length < 2) return r;
  let base, start;
  const run = r.match(/^(.*\D)(\d+)-(\d+)$/);
  if (run && /:$/.test(run[1])) { base = run[1].slice(0, -1); start = +run[2]; }
  else if (!/[:-]/.test(r.replace(/^[^\d]*/, '')) ) { base = r; start = 1; }
  else return r;
  for (let len = 1; len <= 8; len++)
    for (let i = 0; i + len <= segs.length; i++)
      if (findPieces(words.slice(i, i + len).flat(), pieces) >= 0) return base + ':' + (start + i) + (len > 1 ? '-' + (start + i + len - 1) : '');
  return r;
}

// ── The English footnotes' sources ("Job 31:2", "Berachot 61b", "Avot 2:13") ──
const BIBLE = {
  Genesis: 'Genesis', Gen: 'Genesis', Exodus: 'Exodus', Exod: 'Exodus', Ex: 'Exodus', Leviticus: 'Leviticus', Lev: 'Leviticus',
  Numbers: 'Numbers', Num: 'Numbers', Deuteronomy: 'Deuteronomy', Deut: 'Deuteronomy', Joshua: 'Joshua', Judges: 'Judges',
  'I Samuel': 'I Samuel', 'II Samuel': 'II Samuel', 'I Kings': 'I Kings', 'II Kings': 'II Kings', Isaiah: 'Isaiah', Isa: 'Isaiah',
  Jeremiah: 'Jeremiah', Jer: 'Jeremiah', Ezekiel: 'Ezekiel', Ezek: 'Ezekiel', Hosea: 'Hosea', Joel: 'Joel', Amos: 'Amos', Obadiah: 'Obadiah',
  Jonah: 'Jonah', Micah: 'Micah', Nahum: 'Nahum', Habakkuk: 'Habakkuk', Zephaniah: 'Zephaniah', Haggai: 'Haggai', Zechariah: 'Zechariah',
  Malachi: 'Malachi', Psalms: 'Psalms', Psalm: 'Psalms', Ps: 'Psalms', Proverbs: 'Proverbs', Prov: 'Proverbs', Job: 'Job',
  'Song of Songs': 'Song of Songs', 'Song of Solomon': 'Song of Songs', Ruth: 'Ruth', Lamentations: 'Lamentations', Lam: 'Lamentations',
  Ecclesiastes: 'Ecclesiastes', Eccl: 'Ecclesiastes', Esther: 'Esther', Daniel: 'Daniel', Ezra: 'Ezra', Nehemiah: 'Nehemiah',
  'I Chronicles': 'I Chronicles', 'II Chronicles': 'II Chronicles',
};
const TRACTATES = {
  Berachot: 'Berakhot', Berakhot: 'Berakhot', Shabbat: 'Shabbat', Eruvin: 'Eruvin', Pesachim: 'Pesachim', Yoma: 'Yoma', Sukkah: 'Sukkah',
  Beitzah: 'Beitzah', 'Rosh Hashanah': 'Rosh Hashanah', Taanit: 'Taanit', Megillah: 'Megillah', 'Moed Katan': 'Moed Katan', Chagigah: 'Chagigah',
  Yevamot: 'Yevamot', Ketubot: 'Ketubot', Nedarim: 'Nedarim', Nazir: 'Nazir', Sotah: 'Sotah', Gittin: 'Gittin', Kiddushin: 'Kiddushin',
  'Bava Kamma': 'Bava Kamma', 'Bava Metzia': 'Bava Metzia', 'Bava Batra': 'Bava Batra', Sanhedrin: 'Sanhedrin', Makkot: 'Makkot',
  Shevuot: 'Shevuot', 'Avodah Zarah': 'Avodah Zarah', Horayot: 'Horayot', Zevachim: 'Zevachim', Menachot: 'Menachot', Chullin: 'Chullin',
  Bechorot: 'Bekhorot', Arachin: 'Arakhin', Temurah: 'Temurah', Keritot: 'Keritot', Meilah: 'Meilah', Niddah: 'Niddah', Tamid: 'Tamid',
};
const BOOKS_TANACH = new Set(Object.values(BIBLE));
const plainEn = s => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;|&thinsp;/g, ' ').replace(/\s+/g, ' ');
export function footnoteRefs(note) {
  const t = plainEn(note).replace(/[\u2019]/g, "'");
  const out = [];
  const bookRe = Object.keys(BIBLE).sort((a, b) => b.length - a.length).map(b => b.replace(/ /g, '\\s')).join('|');
  // "Psalms 16:5; 73:26" → both
  for (const m of t.matchAll(new RegExp('\\b(' + bookRe + ')\\.?\\s+(\\d+:\\d+(?:[-–]\\d+)?(?:\\s*[;,]\\s*\\d+:\\d+(?:[-–]\\d+)?)*)', 'g'))) {
    const book = BIBLE[m[1].replace(/\s+/g, ' ')];
    for (const cv of m[2].split(/\s*[;,]\s*/)) out.push(book + ' ' + cv.replace('–', '-'));
  }
  const trRe = Object.keys(TRACTATES).sort((a, b) => b.length - a.length).map(b => b.replace(/ /g, '\\s')).join('|');
  for (const m of t.matchAll(new RegExp('\\b(' + trRe + ')\\s+(\\d+[ab])\\b', 'g'))) out.push(TRACTATES[m[1].replace(/\s+/g, ' ')] + ' ' + m[2]);
  for (const m of t.matchAll(/\b(?:Avot|Pirkei Avot|Ethics of the Fathers)\s+(\d+:\d+)/g)) out.push('Pirkei Avot ' + m[1]);
  return [...new Set(out)];
}
// Two refs name the same place (a footnote's "Job 31:2" and Sefaria's "Job 31:2"; a daf and a passage on it)
const sameSpot = (a, b) => {
  const base = r => r.replace(/:\d+(-\d+)?$/, '');
  if (a === b) return true;
  const ga = a.match(/^(.+ \d+[ab])/), gb = b.match(/^(.+ \d+[ab])/);
  if (ga && gb) return ga[1] === gb[1];
  const va = a.match(/^(.+) (\d+):(\d+)(?:-(\d+))?/), vb = b.match(/^(.+) (\d+):(\d+)(?:-(\d+))?/);
  if (va && vb && va[1] === vb[1] && va[2] === vb[2]) {
    const [s1, e1] = [+va[3], +(va[4] || va[3])], [s2, e2] = [+vb[3], +(vb[4] || vb[3])];
    return s1 <= e2 && s2 <= e1;
  }
  return base(a) === base(b) && false;
};

// ── The whole Tanach, to see whether a quote's words are in more than one verse ─────
// ("סור מרע ועשה טוב" is in Tehillim 34:15 and 37:27): then only a footnote can say which
let TANACH = null;   // [[ref, words], …] (verse by verse, loose spelling)
async function loadTanach() {
  if (TANACH) return TANACH;
  TANACH = [];
  for (const book of new Set(Object.values(BIBLE))) {
    const d = await getJson(SEFARIA + '/api/v3/texts/' + encodeURIComponent(book) + '?version=hebrew', 'tanach_' + book);
    (d?.versions?.[0]?.text || []).forEach((ch, c) => (ch || []).forEach((v, i) => TANACH.push([book + ' ' + (c + 1) + ':' + (i + 1), looseAll(heWords(v)).filter(w => w !== '|')])));
  }
  if (TANACH.length < 23000) throw new Error('Tanach incomplete: ' + TANACH.length + ' verses');
  return TANACH;
}
// Every verse (or two verses in a row) with the quote's words
export async function versesWith(pieces) {
  const T = await loadTanach(), out = [];
  for (let i = 0; i < T.length; i++) {
    if (findPieces(T[i][1], pieces) >= 0) { out.push(T[i][0]); continue; }
    const next = T[i + 1];
    if (next && next[0].replace(/:\d+$/, '') === T[i][0].replace(/:\d+$/, '') && findPieces(T[i][1].concat(next[1]), pieces) >= 0) out.push(T[i][0] + '-' + next[0].split(':')[1]);
  }
  return out;
}

// ── One chapter ────────────────────────────────────────────────────────────────
const report = [];
const stats = { quotes: 0, kept: 0, notNamed: 0, manyVerses: 0, oneWord: 0, noSource: 0, twoSources: 0, en: 0 };
async function chapter(slug, report) {
  const d = await getJson(SEFARIA + '/api/texts/' + encodeURIComponent(slug) + '?lang=bi&context=0&commentary=0', 't_' + slug);
  const links = await getJson(SEFARIA + '/api/links/' + encodeURIComponent(slug), 'l_' + slug) || [];
  const he = flat(d.he), en = flat(d.text);
  // Sefaria's sources per paragraph
  const byPara = {};
  for (const x of links) {
    if (!KINDS.has(x.category) || NOT_SOURCES.test(x.ref)) continue;
    const m = String(x.anchorRef).match(/(\d+):(\d+)(?:-(\d+))?$/);
    if (!m) continue;
    for (let p = +m[2]; p <= +(m[3] || m[2]); p++) (byPara[p] = byPara[p] || new Set()).add(x.ref);
  }
  const out = [], outcome = [];   // outcome: [words, ref or null] for every quote of the chapter
  for (let i = 0; i < he.length; i++) {
    const p = i + 1;
    const heHtml = he[i] || '', enHtml = en[i] || '';
    // the English footnotes of this paragraph, each with the English just before it
    const notes = [];
    const enParts = enHtml.split(/<sup class="footnote-marker">[^<]*<\/sup>\s*<i class="footnote">/);
    for (let k = 1; k < enParts.length; k++) {
      // the note runs to its </i> (notes can hold <i>…</i> inside)
      let depth = 1, j = 0, s = enParts[k];
      while (j < s.length && depth) { const o = s.indexOf('<i', j), c = s.indexOf('</i>', j); if (o !== -1 && o < c) { depth++; j = o + 2; } else if (c !== -1) { depth--; j = c + 4; } else break; }
      const before = plainEn(enParts[k - 1].replace(/<i class="footnote">[\s\S]*$/, '')).trimEnd();
      notes.push({ refs: footnoteRefs(s.slice(0, j - 4)), before });
    }
    const fnRefs = notes.flatMap(n => n.refs);
    const plainHe = heHtml.replace(/<i class="footnote">[\s\S]*?<\/i>/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');
    // ״ before a word's last letter is an abbreviation's mark (תרי״ג, רז״ל), not a quote (ו״ממלא opens one)
    const quoted = plainHe.replace(/([\u05D0-\u05EA][\u0591-\u05C7]*)״(?=[\u05D0-\u05EA][\u0591-\u05C7]*(?![\u05D0-\u05EA\u0591-\u05C7]))/g, '$1\u0001');
    const heQuotes = [...quoted.matchAll(/״([^״]{1,400})״/g)].map(m => [m[0], m[1].replace(/\u0001/g, '״')]);
    // the English quotes, in order (a quote in English pairs with the Hebrew one at the same place in the order)
    const enQuotes = [...plainEn(enHtml.replace(/<i class="footnote">[\s\S]*?<\/i>/g, '')).matchAll(/“([^“”]{3,400})”/g)].map(m => m[1].replace(/\s+/g, ' ').trim());
    for (const [qi, m] of heQuotes.entries()) {
      stats.quotes++;
      const inner = m[1].replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '').replace(/\s+/g, ' ').trim();   // (vowels out; a maqaf stays: the app reads it as a space, as in the text)
      outcome.push([inner, null]);
      const words = heWords(m[1]).filter(w => w !== '|');
      if (words.length < 2) { stats.oneWord++; continue; }
      const pieces = piecesOf(heWords(m[1]));
      const cands = [...new Set([...(byPara[p] || []), ...fnRefs])];
      const hits = [];
      for (const ref of cands) {
        const got = await verify(ref, pieces);
        if (got && !hits.some(h => sameSpot(h.ref, got))) hits.push({ ref: got, fromNote: fnRefs.some(r => sameSpot(r, got)) || fnRefs.includes(ref) });
      }
      let pick = null;
      if (hits.length === 1) pick = hits[0];
      else if (hits.length > 1) {
        const named = hits.filter(h => h.fromNote);
        if (named.length === 1) pick = named[0];
      }
      // Words found in a verse are that verse. But a saying found in the Gemara, a Midrash or the Zohar may
      // just be quoted there too (from the prayers, say): it's kept only when Kehot's footnote beside it
      // names that place. So is a short quote (two words), even from a verse
      const verse = pick && BOOKS_TANACH.has(pick.ref.replace(/ \d+:.*$/, ''));
      if (pick && !pick.fromNote && (!verse || words.length < 3)) { stats.notNamed++; report.push(`… ${slug}:${p} ״${inner}״ → ${pick.ref} (not named by a footnote)`); continue; }
      // and a verse no footnote names must be the only one in Tanach with these words
      if (pick && verse && !pick.fromNote) {
        const all = await versesWith(pieces);
        const others = all.filter(r => !sameSpot(r, pick.ref));
        if (others.length) { stats.manyVerses++; report.push(`… ${slug}:${p} ״${inner}״ → ${pick.ref}, but also in ${others.join(', ')} (no footnote says which)`); continue; }
      }
      if (!pick) {
        if (hits.length > 1) stats.twoSources++; else stats.noSource++;
        report.push(`✗ ${slug}:${p} ״${inner}״  candidates: ${cands.join(' | ') || '—'}${hits.length ? '  (found in: ' + hits.map(h => h.ref).join(' | ') + ')' : ''}`);
        continue;
      }
      const entry = { p, he: inner, ref: pick.ref };
      // the English quote this translates: the “…” just before a footnote that names the same place, and
      // in the same place in the order of the paragraph's quotes as the Hebrew (from the start or the end)
      for (const n of notes) {
        if (!n.refs.some(r => sameSpot(r, pick.ref))) continue;
        const q = n.before.match(/“([^“”]{3,400})”[\s.,;:!?)\]]*$/);
        if (!q) continue;
        const words = q[1].replace(/\s+/g, ' ').trim();
        // (a word or two for a long quote is a gloss, not its translation: “action.”)
        if (words.split(' ').length < Math.max(2, Math.ceil(heWords(m[1]).filter(w => w !== '|').length / 2))) continue;
        const idx = enQuotes.map((w, k) => w === words ? k : -1).filter(k => k >= 0);
        if (idx.some(k => k === qi || enQuotes.length - 1 - k === heQuotes.length - 1 - qi)) { entry.en = words; stats.en++; break; }
      }
      stats.kept++;
      report.push(`✓ ${slug}:${p} ״${inner}״ → ${pick.ref}${pick.fromNote ? "" : "  [no footnote]"}${entry.en ? '  EN “' + entry.en + '”' : ''}`);
      out.push(entry);
      outcome[outcome.length - 1][1] = entry.ref;
    }
  }
  // The app finds a quote by its words, anywhere in the day's text: the same words quoted twice in a
  // chapter can't be told apart there. So they're kept only if every time they have the same source
  const key = e => (e.he ?? e).replace(/[^\u05D0-\u05EA ]/g, '').replace(/\s+/g, ' ').trim();
  const clash = new Set(outcome.filter(([w, r]) => outcome.some(([w2, r2]) => key(w2) === key(w) && r2 !== r)).map(([w]) => key(w)));
  stats.kept -= out.filter(e => clash.has(key(e))).length;
  clash.forEach(k => report.push(`✗ ${slug} ״${k}״: quoted more than once in this chapter, not every time with a source`));
  const seen = new Set();
  return out.filter(e => !clash.has(key(e)) && !seen.has(key(e) + '|' + e.ref + '|' + (e.en || '')) && seen.add(key(e) + '|' + e.ref + '|' + (e.en || '')));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  for (const [slug, n, file] of PARTS) {
    const part = {}, todo = Array.from({ length: n }, (_, i) => i + 1);
    // three chapters at a time (Sefaria asks for patience beyond that); the report in order
    const reports = {};
    await Promise.all([0, 1, 2].map(async () => {
      for (let c; (c = todo.shift());) {
        const mine = [];
        const got = await chapter(slug + '.' + c, mine);
        reports[c] = mine;
        if (got.length) part[c] = got;
        process.stderr.write('.');
      }
    }));
    for (let c = 1; c <= n; c++) report.push(...(reports[c] || []));
    writeFileSync(path.join(OUT, file + '.json'), JSON.stringify(part));
  }
  console.log('\n', stats);
  if (REPORT) writeFileSync(REPORT, report.join('\n'));
}
