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
  // a page of the Zohar that runs over two of Sefaria's sections ("Zohar, Pinchas 3:10-6:18"): the page itself
  if (/^Zohar, /.test(ref) && Array.isArray(d.he) && d.he.some(Array.isArray))
    return findPieces(looseAll(heWords(flat(d.he).join(' '))).filter(w => w !== '|'), pieces) >= 0 ? d.ref || ref : null;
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

// A footnote's source on Sefaria: → { ref (narrowed to the passage with most of the quote's words), share
// (how many of the quote's words are there, 0–1) }, or null if Sefaria hasn't got it
async function near(ref, words) {
  const d = await textOf(ref).catch(() => null);
  if (!d || d.error || !flat(d.he).join('').trim()) return null;
  const r = d.ref || ref;
  const segs = Array.isArray(d.he) && !d.he.some(Array.isArray) ? d.he.map(x => looseAll(heWords(flat(x).join(' '))).filter(w => w !== '|')) : [looseAll(heWords(flat(d.he).join(' '))).filter(w => w !== '|')];
  // how much of the quote is there in runs: each piece's (between וגו׳s) longest run of words, in a row, as in
  // the source; summed, over all its words ("ברוך הוא" alone in a passage is not "אין סוף ברוך הוא")
  const share = ws => {
    if (!words?.length) return 0;
    let got = 0, all = 0;
    for (const piece of words.join(' ').split('|').map(x => x.trim().split(' ').filter(Boolean)).filter(x => x.length)) {
      all += piece.length;
      let best = 0;
      for (let i = 0; i < ws.length; i++) for (let j = 0; j < piece.length; j++) {
        let n = 0; while (ws[i + n] !== undefined && ws[i + n] === piece[j + n]) n++;
        if (n > best) best = n;
      }
      got += best;
    }
    return all ? got / all : 0;
  };
  const whole = share(segs.flat());
  if (segs.length < 2 || !words?.length) return { ref: r, share: whole };
  // a daf or chapter: the passage with the most of the words (only if it alone has the best share)
  const run = r.match(/^(.*\D)(\d+)-(\d+)$/);
  const base = run && /:$/.test(run[1]) ? run[1].slice(0, -1) : !/[:-]/.test(r.replace(/^[^\d]*/, '')) ? r : null, start = run ? +run[2] : 1;
  const sc = segs.map(share), best = Math.max(...sc);
  if (base && best >= 0.6 && sc.filter(x => x === best).length === 1) return { ref: base + ':' + (start + sc.indexOf(best)), share: Math.max(best, whole) };
  return { ref: r, share: whole };
}

const STOP = new Set('the and that this with from your have will shall which there their they them what when were whom who whose into unto upon than then also been being more most such only even very said says said just like over under about after before every other some each many much made make does doth hath thee thou thy thine unto אין'.split(' '));
const stem = w => w.toLowerCase().replace(/[^a-z]/g, '').replace(/(ing|ed|es|s|eth|est|ly)$/, '').slice(0, 5);
async function englishShare(ref, en) {
  const d = await textOf(ref).catch(() => null);
  if (!d) return 0;
  const src = new Set(flat(d.text).join(' ').replace(/<[^>]+>/g, ' ').split(/\s+/).map(stem).filter(Boolean));
  const ws = en.replace(/\[[^\]]*\]/g, ' ').replace(/[–-]/g, '').split(/[^A-Za-z']+/).filter(w => w.length >= 4 && !STOP.has(w.toLowerCase())).map(stem);
  if (!ws.length) return 0;
  return ws.filter(w => src.has(w)).length / ws.length;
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
  const t = plainEn(note).replace(/[\u2019]/g, "'").replace(/(\d)\s*:\s*(\d)/g, '$1:$2');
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
  // "Mishnah, Yoma 8:9", "Bereishit Rabbah 34:11", "Tikkunei Zohar, Introduction 1b"
  for (const m of t.matchAll(new RegExp('\\bMishnah,?\\s+(' + trRe + ')\\s+(\\d+:\\d+)', 'g'))) out.push('Mishnah ' + TRACTATES[m[1].replace(/\s+/g, ' ')] + ' ' + m[2]);
  for (const m of t.matchAll(/\b(Bereishit|Bereshit|Shemot|Vayikra|Bamidbar|Devarim|Kohelet|Shir HaShirim|Eichah) Rabbah,?\s+(\d+:\d+)/g))
    out.push({ Bereishit: 'Bereshit', Bereshit: 'Bereshit' }[m[1]] ? 'Bereshit Rabbah ' + m[2] : m[1] + ' Rabbah ' + m[2]);
  for (const m of t.matchAll(/\bTikkunei Zohar,?\s+(?:Introduction,?\s+)?(\d+[ab])\b/g)) out.push('Tikkunei Zohar ' + m[1]);
  return [...new Set(out)];
}
// A footnote that IS a citation: it starts with the source ("Job 31:2; cf. also …", "Ibid., v. 3."), not
// "Cf. …" or "See …" or an explanation. → the source, or null. `last`: the one source of the note before
// (for "Ibid.")
export function noteSource(note, last) {
  const t = plainEn(note).replace(/[\u2019]/g, "'").trim();
  const first = t.replace(/(\d)\s*:\s*(\d)/g, '$1:$2').split(/;|\.\s+(?=[A-Z“(])|\.$/)[0].trim();
  if (!first || first.length > 45 || /^(cf|comp|see|quoted|literally|i\.e|lit)\b/i.test(first)) return null;
  const ib = first.match(/^Ibid\.?(?:,\s*(?:vs?\.\s*(\d+)|(\d+):(\d+)|(\d+[ab])))?\s*$/i) || t.match(/^Ibid\.?\s*$/i);
  if (ib) {
    if (!last) return null;
    if (ib[1]) return /^(.+ \d+):\d+$/.test(last) ? last.replace(/:\d+$/, ':' + ib[1]) : null;
    if (ib[2]) return /^(.+?) \d+:\d+$/.test(last) ? last.replace(/ \d+:\d+$/, ' ' + ib[2] + ':' + ib[3]) : null;
    if (ib[4]) return /^(.+?) \d+[ab]/.test(last) ? last.replace(/ \d+[ab].*$/, ' ' + ib[4]) : null;
    return last;
  }
  // the chunk is the citation itself: it starts with the source ("Mechilta, Exodus 12:41" is not Exodus)
  const refs = footnoteRefs(first);
  if (refs.length !== 1) return null;
  const head = first.replace(/^Mishnah,?\s+/, '').split(/\s/)[0].replace(/\.$/, '');
  const known = [...Object.keys(BIBLE), ...Object.keys(TRACTATES), 'Avot', 'Pirkei', 'Ethics', 'Bereishit', 'Bereshit', 'Shemot', 'Vayikra', 'Bamidbar', 'Devarim', 'Kohelet', 'Shir', 'Eichah', 'Tikkunei', 'I', 'II', 'Song', 'Bava', 'Rosh', 'Moed', 'Avodah'];
  return known.some(k => k.split(' ')[0] === head) ? refs[0] : null;
}
// ── Every source a footnote names, as a Sefaria ref, with the words that name it ──────────
// "Cf. Zohar III:224a; Maimonides, Hilchot Teshuvah 3:1." → [{ s: 'Zohar III:224a', ref, … }, { s: 'Maimonides,
// Hilchot Teshuvah 3:1', ref, … }]. The words `s` are as the note prints them (the app finds them in the note
// and makes them tappable). Read: the Tanach, the Gemara (Bavli and Yerushalmi), the Mishnah, the Zohar and
// Tikkunei Zohar by daf, the Rambam, the Shulchan Aruch, the Midrashim, Etz Chaim and Pardes; "Ibid." and a
// bare "v. 3", "10:4", "224a" go on from the source before them
export const noteText = html => String(html || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;|&thinsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&rsquo;/g, '\u2019').replace(/&lsquo;/g, '\u2018').replace(/&ldquo;/g, '\u201C').replace(/&rdquo;/g, '\u201D')
  .replace(/&mdash;/g, '\u2014').replace(/&ndash;/g, '\u2013').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/\s+/g, ' ').trim();
// (the key the app finds a note by: its letters and numbers, as the note reads)
export const noteKey = s => String(s).toLowerCase().replace(/[^a-z0-9\u05D0-\u05EA]+/g, '');
const VOLS = { I: 1, II: 2, III: 3 };
let ZOHAR = null;   // 'III:152a' → ['Zohar, Pinchas 9:36-40', …], and back
export async function zoharDaf() {
  if (ZOHAR) return ZOHAR;
  const j = await getJson(SEFARIA + '/api/v2/raw/index/Zohar', 'zohar_index');
  ZOHAR = { byDaf: {}, list: [] };
  (j?.alt_structs?.Daf?.nodes || []).forEach((v, vi) => {
    const walk = (n, title) => {
      const t = title + ' ' + (n.titles || []).map(x => x.text).join(' ');
      if (n.nodes) return n.nodes.forEach(x => walk(x, t));
      if (/Addenda|השמטות/.test(t) || !n.refs || !/^\d+[ab]$/.test(n.startingAddress || '')) return;   // (the addenda have their own pages)
      const m = n.startingAddress.match(/^(\d+)([ab])$/), k0 = (+m[1]) * 2 - (m[2] === 'a' ? 1 : 0);
      n.refs.forEach((r, i) => {
        if (!r) return;
        const k = k0 + i, key = ['I', 'II', 'III'][vi] + ':' + Math.ceil(k / 2) + (k % 2 ? 'a' : 'b');
        (ZOHAR.byDaf[key] = ZOHAR.byDaf[key] || []).push(r);
        ZOHAR.list.push([key, r]);
      });
    };
    walk(v, '');
  });
  return ZOHAR;
}
// "Zohar, Pinchas 12:70" → 'III:216b' (the page it's on in the printed Zohar), or null
export async function zoharPage(ref) {
  const Z = await zoharDaf(), m = ref.match(/^(Zohar, .+?) (\d+):(\d+)/);
  if (!m) return null;
  const at = [+m[2], +m[3]], cmp = (a, b) => a[0] - b[0] || a[1] - b[1];
  for (const [key, r] of Z.list) {
    const x = r.match(/^(Zohar, .+?) (\d+):(\d+)(?:-(?:(\d+):)?(\d+))?$/);
    if (!x || x[1] !== m[1]) continue;
    const from = [+x[2], +x[3]], to = x[5] ? [+(x[4] || x[2]), +x[5]] : from;
    if (cmp(from, at) <= 0 && cmp(at, to) <= 0) return key;
  }
  return null;
}
// Books whose numbering is the same in Kehot's notes and on Sefaria (a daf is a daf, a halachah a halachah).
// The Tanach can differ by a verse (English Bibles: Tehillim without its heading), and so can the
// Midrashim, Etz Chaim and Pardes: those are only used when the quote's words are found there
const SAME_NUMBERING = /^(Mishnah |Pirkei Avot|Jerusalem Talmud |Mishneh Torah, |Shulchan Arukh, |Zohar, |Tikkunei Zohar)/;
const isGemara = ref => Object.values(TRACTATES).includes(ref.replace(/ \d+[ab].*$/, ''));
const SOURCE_BOOKS = /^(Mishnah |Pirkei Avot|Jerusalem Talmud |Mishneh Torah, |Shulchan Arukh, |Zohar, |Tikkunei Zohar|Midrash |Bereshit Rabbah|Shemot Rabbah|Vayikra Rabbah|Bamidbar Rabbah|Devarim Rabbah|Shir HaShirim Rabbah|Kohelet Rabbah|Eichah Rabbah|Ruth Rabbah|Esther Rabbah|Sifrei |Sifra|Mekhilta|Pirkei DeRabbi Eliezer|Tanna DeBei Eliyahu|Pesikta|Yalkut Shimoni|Tosefta |Sefer Etz Chaim|Pardes Rimmonim|Avot DeRabbi Natan)/;
const sourceBook = ref => BOOKS_TANACH.has(ref.replace(/ \d+:.*$/, '')) || isGemara(ref) || SOURCE_BOOKS.test(ref);
async function sefariaName(s) {
  const d = await getJson(SEFARIA + '/api/name/' + encodeURIComponent(s) + '?limit=0', 'n_' + s).catch(() => null);
  return d?.is_ref && d.ref && !d.is_book ? d.ref : null;
}
const RAMBAM = /^(?:Maimonides|Rambam),?\s+(?:Mishneh Torah,?\s+)?(Hilchot|Hilchos|Hilkhot|Laws of)\s+/i;
// one chunk of a note: "Cf. Zohar III:224a" → { lead, title, loc } (or a bare loc, or Ibid)
const LOC = String.raw`(\d+\s*:\s*\d+(?:\s*[-–]\s*\d+|,\s*\d+(?![\d:]))?|\d+[ab](?:[-–]\d*[ab])?)`;
// "40: 8" → "40:8"; "24:3, 4" → "24:3-4" (two verses in a row), "1:1, 8" → "1:1"
const fixLoc = l => l.replace(/\s/g, '').replace('–', '-').replace(/^(\d+):(\d+),(\d+)$/, (_, c, a, b) => +b === +a + 1 ? c + ':' + a + '-' + b : c + ':' + a);
export async function noteCites(note, prev) {
  const t = noteText(note), out = [];
  // the note in chunks, at ; . ( ) — (each chunk names one source at most)
  const chunks = [];
  let at = 0;
  // (not at the dot of "ibid.", "v.", "ch.", "s.v.", "ed.", "p.", "cf.": "ibid. III:70b" is one)
  for (const m of t.matchAll(/;|(?<!\b(?:[Ii]bid|vs?|chs?|pp?|ed|s\.v|[Cc]f|[Cc]omp|beg|[Ll]it|i\.e|e\.g|R|St|Hilch))\.(?=\s+[A-Z“(]|\s*$)|\(|\)|\s?—\s?|,\s+(?=(?:cf\.|see|and|also)\s)|,\s+(?=[a-z]|\d+[ab]\b)|,?\s+and\s+(?=\d)/g)) { chunks.push([at, m.index]); at = m.index + m[0].length; }
  chunks.push([at, t.length]);
  let ctx = null;   // { kind, book } of the source before, for what goes on from it
  let rambam = false;   // a run of "Hilchot …" after "Maimonides,"
  for (const [a, b] of chunks) {
    const raw = t.slice(a, b);
    const lead = raw.match(/^\s*(?:(?:cf\.|comp\.|see(?: also)?|also|and|at length|quoted in|e\.g\.,?|i\.e\.,?|end of|beg(?:inning)?\.? of|beg\.)\s+)*/i)[0];
    const body = raw.slice(lead.length).replace(/[\s,.]+$/, '').replace(/\s+ff$/, '');   // ("70b ff.": from there on)
    const s0 = a + lead.length;
    if (!body) continue;
    if (!RAMBAM.test(body) && !/^(Hilchot|Hilchos|Hilkhot)\s/.test(body)) rambam = false;
    let ref = null, label = null, kind = null, book = null;
    // Ibid. (with a place or not)
    let m = body.match(new RegExp(String.raw`^Ibid\.?(?:,?\s*(?:vs?\.\s*(\d+)|(?:I{1,3}\s*:\s*)?` + LOC + String.raw`))?$`, 'i'));
    const go = ctx || (out.length === 0 ? prev : null);
    if (m || (m = body.match(new RegExp(String.raw`^(?:vs?\.\s*(\d+)|(?:(I{1,3})\s*:\s*)?` + LOC + ')$')))) {
      const v = m[1], loc = fixLoc(m[3] || m[2] || ''), vol = body.match(/^(?:ibid\.?,?\s*)?(I{1,3})\s*:/i)?.[1];
      if (!go) { ctx = null; continue; }
      if (/^Ibid/i.test(body) && !v && !loc) { if (go.ref) ref = go.ref, kind = go.kind, book = go.book; }
      else if (go.kind === 'bible' && v) { const c = go.ref?.match(/ (\d+):\d+/); if (c) ref = go.book + ' ' + c[1] + ':' + v; }
      else if (go.kind === 'bible' && /^\d+:\d+(-\d+)?$/.test(loc)) ref = go.book + ' ' + loc;
      else if (go.kind === 'daf' && /^\d+[ab]$/.test(loc)) ref = go.book + ' ' + loc;
      else if (go.kind === 'zohar' && /^\d+[ab]$/.test(loc)) ref = 'Zohar ' + (vol || go.book) + ':' + loc;
      else if (go.kind === 'chap' && /^\d+:\d+$/.test(loc)) ref = go.book + ' ' + loc;
      if (!ref) { ctx = null; continue; }
      kind = kind || go.kind; book = book || (kind === 'zohar' ? (vol || go.book) : go.book);
    } else if ((m = body.match(/^Zohar,?\s+(I{1,3})\s*[:,]\s*(\d+[ab])$/))) {
      ref = 'Zohar ' + m[1] + ':' + m[2]; kind = 'zohar'; book = m[1];
    } else if ((m = body.match(/^Tikkunei Zohar,?\s+(?:Introduction,?\s+)?(\d+[ab])$/))) {
      ref = 'Tikkunei Zohar ' + m[1]; kind = 'daf'; book = 'Tikkunei Zohar';
    } else if ((m = body.match(new RegExp('^(.{2,70}?)\\s+' + LOC + '$')))) {
      let title = m[1].replace(/[’']/g, "'").replace(/\s+/g, ' ').replace(/,$/, '');
      const loc = fixLoc(m[2]);
      if (/^(Hilchot|Hilchos|Hilkhot)\s/.test(title) && rambam) title = 'Rambam, ' + title;
      if (RAMBAM.test(title)) { rambam = true; title = title.replace(RAMBAM, 'Rambam, Hilkhot '); }
      const bible = BIBLE[title.replace(/\.$/, '')];
      if (bible && /^\d+:\d+(-\d+)?$/.test(loc)) { ref = bible + ' ' + loc; kind = 'bible'; book = bible; }
      else if (/^(Hilchot|Hilchos|Hilkhot)\s/.test(title)) { ctx = null; continue; }   // (Hilchot … without the Rambam: the Alter Rebbe's own, or another's)
      else {
        const t2 = title.replace(/^Mishnah,\s*/, 'Mishnah ').replace(/^Jerusalem Talmud,\s*/, 'Jerusalem Talmud ').replace(/^(?:Avot|Ethics of the Fathers)$/, 'Pirkei Avot')
          .replace(/^Pardes(?: Rimonim)?$/, 'Pardes Rimmonim').replace(/^Etz Chaim$/, 'Sefer Etz Chaim').replace(/^Tanchuma,?\s*/, 'Midrash Tanchuma, ')
          .replace(/^Bereishit Rabbah/, 'Bereshit Rabbah').replace(/^Moed Kat+an/, 'Moed Katan').replace(/^Bava Kama$/, 'Bava Kamma').replace(/^Ketuvot$/, 'Ketubot');
        if (TRACTATES[t2] && /^\d+[ab]$/.test(loc)) { ref = TRACTATES[t2] + ' ' + loc; kind = 'daf'; book = TRACTATES[t2]; }
        else if (/^\d+:\d+$/.test(loc) && TRACTATES[t2]) { ctx = null; continue; }   // ("Berachot 1:2": the Mishnah or the Yerushalmi? not said)
        else {
          // (only works that can be a source are looked up on Sefaria, not every "Likkutei Torah, Shelach 46a")
          if (!/^(Rambam, Hilkhot|Mishnah |Pirkei Avot|Jerusalem Talmud |Midrash|Sifrei|Sifra|Mekhilta|Mechilta|Pirkei D|Tanna D|Pesikta|Yalkut|Tosefta|Sefer Etz Chaim|Pardes Rimmonim|Shulchan Aru|Avot D|(Bereshit|Shemot|Vayikra|Bamidbar|Devarim|Shir HaShirim|Kohelet|Eichah|Ruth|Esther) Rabbah)/.test(t2) && !/^(Bava|Moed|Rosh|Avodah)\b|^[A-Z][a-z]+$/.test(t2)) { ctx = null; continue; }
          const got = await sefariaName(t2 + ' ' + loc);
          if (!got || !sourceBook(got)) { ctx = null; continue; }
          ref = got; kind = /\d+[ab]$/.test(loc) ? 'daf' : 'chap'; book = got.replace(/ [\d:ab-]+$/, '');
        }
      }
    } else { ctx = null; continue; }
    const s = t.slice(s0, s0 + body.length);
    out.push({ s, ref, kind, book, cf: /\b(cf|comp|see)\b/i.test(lead) });
    ctx = { ref, kind, book };
  }
  // the note is the citation alone ("Isaiah 40:8.", "Ibid., v. 3."): nothing else in it
  let rest = t;
  out.forEach(c => { rest = rest.replace(c.s, ' '); });
  const only = out.length >= 1 && !out.some(c => c.cf) && !rest.replace(/\b(ibid|and)\b/gi, '').replace(/[\s;,.]/g, '');
  return { cites: out, only };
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
export async function loadTanach() {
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

// ── A source's name in Hebrew, as a printed note gives it: "ירמיה כג, כד", "ברכות סא, ב", "זח״ג קנב, א" ──
const gem = n => {
  let out = '';
  for (const [v, l] of [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק']]) while (n >= v) { out += l; n -= v; }
  if (n === 15) return out + 'טו';
  if (n === 16) return out + 'טז';
  const T = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'], U = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
  return out + T[Math.floor(n / 10)] + U[n % 10];
};
const zoharHe = key => { const [v, d] = key.split(':'); return 'זח״' + ['א', 'ב', 'ג'][VOLS[v] - 1] + ' ' + gem(parseInt(d)) + ', ' + (d.endsWith('a') ? 'א' : 'ב'); };
export async function heLabel(ref) {
  if (/^Zohar, /.test(ref)) { const k = await zoharPage(ref); return k ? zoharHe(k) : null; }
  let m = ref.match(/^Tikkunei Zohar (\d+)([ab])/);
  if (m) return 'תקו״ז ' + gem(+m[1]) + ', ' + (m[2] === 'a' ? 'א' : 'ב');
  const g = ref.match(/^(.+?) (\d+[ab])(?::[\d-]+)?$/);
  // (a Midrash Rabbah by its chapter only: Sefaria numbers some of its sections differently from the print)
  const rabbah = ref.match(/^((?:\w+ )+Rabbah \d+):\d+/);
  // (Etz Chaim by its gate and chapter, not the paragraph)
  const d = await textOf(g ? g[1] + ' ' + g[2] : rabbah ? rabbah[1] : ref.replace(/^(Sefer Etz Chaim \d+:\d+):[\d-]+$/, '$1')).catch(() => null);
  let h = d?.heRef;
  if (!h) return null;
  h = h.replace(/[׳״]/g, '').replace(/:/g, ', ');
  if (g) h = h.replace(/ ([אב])$/, ', $1');
  return h.replace(/^ירמיהו /, 'ירמיה ').replace(/^תהילים /, 'תהלים ').replace(/^ישעיהו /, 'ישעיה ').replace(/^משנה תורה, הלכות /, 'רמב״ם הל׳ ').replace(/^(?:פרקי|משנה) אבות /, 'אבות ')
    .replace(/^תלמוד ירושלמי /, 'ירושלמי ').replace(/^שולחן ערוך, /, 'שו״ע ').replace(/^ספר /, '');
}
// A footnote's source as Sefaria has it: [{ ref, lb? }] (a page of the Zohar can be two of Sefaria's passages)
async function citeRefs(c) {
  if (c.kind === 'zohar') {
    const key = c.ref.replace(/^Zohar /, ''), Z = await zoharDaf();
    return (Z.byDaf[key] || []).map(r => ({ ref: r, lb: 'Zohar ' + key.replace(':', ', ') }));
  }
  return [{ ref: c.ref }];
}
// Chapters where English Bibles number the verses differently from the Hebrew (and Tehillim: its headings).
// A verse a note names there is used only when the quote's words are found in it
const KJV_DIFFERS = { Genesis: [31, 32], Exodus: [7, 8, 21, 22], Leviticus: [5, 6], Numbers: [16, 17, 29, 30], Deuteronomy: [12, 13, 22, 23, 28, 29],
  'I Samuel': [20, 21, 23, 24], 'II Samuel': [18, 19], 'I Kings': [4, 5, 18, 20, 22], 'II Kings': [11, 12], 'I Chronicles': [5, 6, 12], 'II Chronicles': [1, 2, 13, 14],
  Nehemiah: [3, 4, 9, 10], Job: [39, 40, 41], Ecclesiastes: [4, 5], 'Song of Songs': [6, 7], Isaiah: [8, 9, 63, 64], Jeremiah: [8, 9, 31], Ezekiel: [20, 21],
  Daniel: [3, 4, 5, 6], Hosea: [1, 2, 11, 12, 13, 14], Joel: [2, 3, 4], Jonah: [1, 2], Micah: [4, 5], Nahum: [1, 2], Zechariah: [1, 2], Malachi: [3, 4], Psalms: 'all' };
const numberingMayDiffer = ref => { const m = ref.match(/^(.+) (\d+):/); const k = m && KJV_DIFFERS[m[1]]; return !!k && (k === 'all' || k.includes(+m[2])); };
const lastWords = s => noteKey(String(s).trim().split(/\s+/).slice(-3).join(' '));

// ── One chapter ────────────────────────────────────────────────────────────────
const report = [];
const stats = { quotes: 0, kept: 0, notNamed: 0, manyVerses: 0, enQuotes: 0, enFromNotes: 0, heFromNotes: 0, oneWord: 0, noSource: 0, twoSources: 0, en: 0 };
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
  let last = null;   // the source of the note before, for "Ibid."
  let lastCite = null;   // (the same, as noteCites reads it)
  const noteMap = [];   // [key, prevKey, { c?, l }] for every note with a source
  const allNotes = [];   // every note's key (a note's words can come twice)
  for (let i = 0; i < he.length; i++) {
    const p = i + 1;
    const heHtml = he[i] || '', enHtml = en[i] || '';
    // the English footnotes of this paragraph, each with the English just before it
    const notes = [];
    const enParts = enHtml.split(/<sup class="footnote-marker">[^<]*<\/sup>\s*<i class="footnote">/);
    const ends = [];
    for (let k = 1; k < enParts.length; k++) {
      // the note runs to its </i> (notes can hold <i>…</i> inside)
      let depth = 1, j = 0, s = enParts[k];
      while (j < s.length && depth) { const o = s.indexOf('<i', j), c = s.indexOf('</i>', j); if (o !== -1 && o < c) { depth++; j = o + 2; } else if (c !== -1) { depth--; j = c + 4; } else break; }
      ends[k] = j;
      // (the English before it, from the note before's end on: that note's words aren't in the text)
      const before = plainEn(k > 1 ? enParts[k - 1].slice(ends[k - 1] || 0) : enParts[0]).trimEnd();
      const text = s.slice(0, j - 4), src = noteSource(text, last), refs = footnoteRefs(text);
      const nc = await noteCites(text, lastCite);
      lastCite = nc.cites.length === 1 ? nc.cites[0] : null;
      for (const c of nc.cites) c.cands = await citeRefs(c);
      const named = nc.cites.flatMap(c => c.cands.map(x => x.ref));
      notes.push({ refs: [...new Set([...refs, ...(src ? [src] : []), ...named])], src, before, text: noteText(text), cites: nc.cites, only: nc.only });
      allNotes.push(noteKey(noteText(text)));
      const all = [...new Set([...refs, ...(src ? [src] : [])])];
      last = all.length === 1 ? all[0] : null;   // ("Ibid." after a note with several sources: which? not used)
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
        if (idx.some(k => k === qi || enQuotes.length - 1 - k === heQuotes.length - 1 - qi)) { entry.en = words; stats.en++; n.checked = pick.ref; break; }
      }
      stats.kept++;
      report.push(`✓ ${slug}:${p} ״${inner}״ → ${pick.ref}${pick.fromNote ? "" : "  [no footnote]"}${entry.en ? '  EN “' + entry.en + '”' : ''}`);
      out.push(entry);
      outcome[outcome.length - 1][1] = entry.ref;
    }
    // Kehot's own footnotes: an English quote with a footnote right after it that IS a citation ("Job 31:2.")
    // gets that source, as Kehot gives it. Where the Hebrew and English have as many quotes, the Hebrew one
    // in the same place gets it too, if most of its words are in that source (it may quote loosely)
    const tied = new Set(out.filter(e => e.p === p && e.en).map(e => e.en));
    for (const n of notes) {
      if (!n.src) continue;
      const q = n.before.match(/“([^“”]{3,400})”[\s.,;:!?)\]]*$/);
      if (!q) continue;
      const enWords = q[1].replace(/\s+/g, ' ').trim();
      if (tied.has(enWords) || enWords.split(' ').length < 2) continue;
      stats.enQuotes++;
      // Checked against the Hebrew: one of the paragraph's Hebrew quotes must be in that place, most of it in
      // runs of words. If none is, a verse or two beside it is tried (Kehot sometimes numbers verses as
      // English Bibles do: Yirmiyahu 31:2 for 31:3), and then the fit must be closer
      const quotes = heQuotes.map(hq => [hq, looseAll(heWords(hq[1]))]).filter(([, ws]) => ws.filter(w => w !== '|').length >= 2);
      const fit = async ref => {
        let b = null;
        for (const [hq, ws] of quotes) { const got = await near(ref, ws); if (got && (!b || got.share > b.share)) b = { ...got, hq }; }
        return b;
      };
      let best = await fit(n.src);
      const vm = n.src.match(/^(.+ \d+):(\d+)$/);
      if ((!best || best.share < 0.6) && vm && BOOKS_TANACH.has(n.src.replace(/ \d+:.*$/, ''))) {
        const beside = [];
        // (only for the Hebrew quote in the same place in the order as this English one, the two having as many)
        const k = enQuotes.lastIndexOf(enWords), same = heQuotes.length === enQuotes.length && k >= 0 ? heQuotes[k] : null;
        for (const dv of [-2, -1, 1, 2]) if (same && +vm[2] + dv > 0) { const b = await fit(vm[1] + ':' + (+vm[2] + dv)); if (b && b.share >= 0.8 && b.hq === same) beside.push(b); }
        if (beside.length === 1) { best = beside[0]; best.moved = true; }
      }
      let entry = null, how = '';
      if (best && best.share >= 0.6) {
        const heInner = best.hq[1].replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '').replace(/\s+/g, ' ').trim();
        const other = out.find(e => e.p === p && e.he === heInner);
        if (other && !sameSpot(other.ref, best.ref)) { report.push(`✗ EN ${slug}:${p} “${enWords}” → ${best.ref} (its Hebrew has another source: ${other.ref})`); continue; }
        // (a verse quoted in the Gemara is still the verse: its Hebrew doesn't point to the Gemara)
        const verseItself = !other && !BOOKS_TANACH.has(best.ref.replace(/ \d+:.*$/, '')) && (await versesWith(piecesOf(heWords(best.hq[1])))).length > 0;
        const withHe = !other && !verseItself;
        entry = { p, ...(withHe ? { he: heInner } : {}), ref: best.ref, en: enWords };
        how = (withHe ? '  HE ״' : '  (by HE ״') + heInner + '״ (' + Math.round(best.share * 100) + '%' + (best.moved ? ', Kehot: ' + n.src : '') + ')';
        if (withHe) { stats.heFromNotes++; const o = outcome.find(([w, r]) => w === heInner && r === null); if (o) o[1] = best.ref; }
      } else {
        // no Hebrew quote fits (a paraphrase): Kehot's place as it is, if Sefaria's English there is like this English
        const got = await near(n.src, null);
        if (!got) { report.push(`✗ EN ${slug}:${p} “${enWords}” → ${n.src} (not on Sefaria)`); continue; }
        const enShare = await englishShare(got.ref, enWords);
        const main = enWords.replace(/\[[^\]]*\]/g, ' ').split(/[^A-Za-z']+/).filter(w => w.length >= 4 && !STOP.has(w.toLowerCase())).length;
        if (main < 3) { report.push(`✗ EN ${slug}:${p} “${enWords}” → ${n.src} (no Hebrew quote there, and too short to check by its English)`); continue; }
        if (/Rabbah/.test(n.src) || enShare < 0.6) { report.push(`✗ EN ${slug}:${p} “${enWords}” → ${n.src} (no Hebrew quote there, and its English only ${Math.round(enShare * 100)}% like Sefaria's)`); continue; }
        entry = { p, ref: got.ref, en: enWords };
        how = '  (English ' + Math.round(enShare * 100) + '%)';
      }
      out.push(entry);
      n.checked = entry.ref;
      stats.enFromNotes++;
      report.push(`✓ EN ${slug}:${p} “${enWords}” → ${entry.ref}${how}`);
    }
    // Every source the notes name, for the app: tappable in the note, and a note that's only its citation shown
    // as that source. Each checked as far as it can be: where one of the paragraph's Hebrew quotes is there, it's
    // that passage; a verse where Bibles number differently only then; a Midrash, Etz Chaim or Pardes too
    const quotesHere = heQuotes.map(hq => looseAll(heWords(hq[1]))).filter(ws => ws.filter(w => w !== '|').length >= 2);
    for (const n of notes) {
      const l = [];
      for (const c of n.cites) {
        let use = null;
        for (const x of c.cands) {
          let best = null;
          for (const ws of quotesHere) { const got = await near(x.ref, ws); if (got && got.share >= 0.6 && (!best || got.share > best.share)) best = got; }
          if (best) { use = { ref: /^Zohar, /.test(x.ref) ? x.ref : best.ref, lb: x.lb, how: 'quote' }; break; }
        }
        // the note this English quote's source was checked by (a verse put right, too)
        if (!use && n.checked && c.cands.some(x => sameSpot(x.ref, n.checked) || (c.kind === 'bible' && x.ref.replace(/:\d+$/, '') === n.checked.replace(/:\d+(-\d+)?$/, '')))) use = { ref: n.checked, how: 'checked' };
        if (!use && c.cands.length === 1) {
          const x = c.cands[0], here = await textOf(x.ref).catch(() => null);
          const there = here && !here.error && flat(here.he).join('').trim();
          if (there && (c.kind === 'bible' ? !numberingMayDiffer(x.ref) : c.kind === 'zohar' || isGemara(x.ref) || SAME_NUMBERING.test(x.ref))) use = { ref: here.ref || x.ref, lb: x.lb, how: 'named' };
        }
        if (!use) { report.push(`  note ${slug}:${p} [${c.s}] → ${c.cands.map(x => x.ref).join(' | ') || '—'}: not checked, left plain`); continue; }
        l.push([c.s, use.ref, ...(use.lb ? [use.lb] : [])]);
        report.push(`  note ${slug}:${p} [${c.s}] → ${use.ref} (${use.how})`);
      }
      if (!l.length) continue;
      const info = { l };
      if (n.only && n.cites.length === 1 && l.length === 1) info.c = l[0].slice(1);
      noteMap.push([noteKey(n.text), lastWords(n.before), info]);
    }
  }
  // The app finds a quote by its words, anywhere in the day's text: the same words quoted twice in a
  // chapter can't be told apart there. So they're kept only if every time they have the same source
  const key = e => (typeof e === 'string' ? e : e.he || '').replace(/[^\u05D0-\u05EA ]/g, '').replace(/\s+/g, ' ').trim();
  const clash = new Set(outcome.filter(([w, r]) => outcome.some(([w2, r2]) => key(w2) === key(w) && r2 !== r)).map(([w]) => key(w)));
  stats.kept -= out.filter(e => clash.has(key(e))).length;
  clash.forEach(k => report.push(`✗ ${slug} ״${k}״: quoted more than once in this chapter, not every time with a source`));
  const enClash = new Set(out.filter(e => e.en && out.some(o => o.en === e.en && o.ref !== e.ref)).map(e => e.en));
  enClash.forEach(w => report.push(`✗ EN ${slug} “${w}”: quoted more than once in this chapter, with different sources`));
  out.forEach(e => { if (enClash.has(e.en)) delete e.en; });
  const seen = new Set();
  const list = out.filter(e => e.he || e.en).filter(e => !clash.has(key(e)) && !seen.has(key(e) + '|' + e.ref + '|' + (e.en || '')) && seen.add(key(e) + '|' + e.ref + '|' + (e.en || '')));
  // each source's names: in Hebrew (after the Hebrew quote), and the Zohar's in English by its printed page
  for (const e of list) {
    if (e.he) { const h = await heLabel(e.ref); if (h) e.hl = h; else { report.push(`✗ ${slug}:${e.p} ״${e.he}״ → ${e.ref}: no Hebrew name`); delete e.he; } }
    if (/^Zohar, /.test(e.ref)) { const k = await zoharPage(e.ref); if (k) e.lb = 'Zohar ' + k.replace(':', ', '); }
  }
  // the notes, by their words; where the same words say different things in two places ("Ibid."), by the
  // words before them too
  const n = {}, byKey = {};
  for (const [k, prev, info] of noteMap) (byKey[k] = byKey[k] || []).push([prev, info]);
  for (const [k, all] of Object.entries(byKey)) {
    const one = new Set(all.map(([, i]) => JSON.stringify(i))).size === 1;
    // (a note that says something only in some of its places: by the words before it there)
    const everywhere = one && noteMap.length && allNotes.filter(x => x === k).length === all.length;
    if (everywhere) n[k] = all[0][1];
    else for (const [prev, info] of all) n[k + '|' + prev] = info;
  }
  return { s: list.filter(e => e.he || e.en), n };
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
        if (got.s.length || Object.keys(got.n).length) part[c] = got;
        process.stderr.write('.');
      }
    }));
    for (let c = 1; c <= n; c++) report.push(...(reports[c] || []));
    writeFileSync(path.join(OUT, file + '.json'), JSON.stringify(part));
  }
  console.log('\n', stats);
  if (REPORT) writeFileSync(REPORT, report.join('\n'));
}
