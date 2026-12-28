/**
 * Generates ../data/rashi-sources/<Book>.json — where each source Rashi names
 * in brackets, like (ב"ר לז, ז) or (סנהדרין נז:), can be found on Sefaria.
 * The Chumash reader makes those brackets tappable: a tap opens a pop-up with
 * the source itself.
 *
 * Our Rashi (Metsudah, from Sefaria) prints its sources in <small>(…)</small>.
 * Each one is read here and turned into a Sefaria ref:
 *   - a verse with chapter and verse        → that verse
 *   - a Gemara daf                          → that daf, narrowed to the exact
 *     passage when Sefaria links this Rashi to one passage on that daf
 *   - a Midrash (Bereishis Rabbah, Sifri…)  → the passage Sefaria links this
 *     Rashi to in that book, else the chapter and section the bracket gives
 * A bracket that can't be read for sure (no numbers and no link, "לעיל",
 * a manuscript note) is left as plain text: better nothing than a wrong source.
 *
 * Output, per book: { "1:1": [ [ ["(תהלים קיא, ו)", ["תהלים קיא, ו", "Psalms 111:6"]], … ], … ] }
 *   verse → one list per Rashi comment (same order as Sefaria) → [bracket, [its part, ref], …]
 *   (a bracket can name two sources: "(חגיגה טו. — ב"ר)", each part its own tap; a Midrash Rabbah
 *   that Sefaria numbers differently has a third item, its number as printed: ["…", "Shemot Rabbah 1:10", "1:14"])
 *
 * Run:  node tools/generate-rashi-sources.mjs  [--cache /tmp/rashi-cache]
 */
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'data', 'rashi-sources');
const SEFARIA = 'https://www.sefaria.org';
const METSUDAH = 'Rashi Chumash, Metsudah Publications, 2009';
const BOOKS = { Genesis: 50, Exodus: 40, Leviticus: 27, Numbers: 36, Deuteronomy: 34 };
const cacheAt = process.argv.includes('--cache') ? process.argv[process.argv.indexOf('--cache') + 1] : null;

// ── Hebrew numbers ─────────────────────────────────────────────────────────
const GEM = { א:1,ב:2,ג:3,ד:4,ה:5,ו:6,ז:7,ח:8,ט:9,י:10,כ:20,ך:20,ל:30,מ:40,ם:40,נ:50,ן:50,ס:60,ע:70,פ:80,ף:80,צ:90,ץ:90,ק:100,ר:200,ש:300,ת:400 };
export function num(s) {
  const t = String(s || '').replace(/["'״׳]/g, '');
  if (t === 'שם') return null;   // "the same place", not 340
  if (!t || !/^[א-ת]+$/.test(t) || t.length > 4) return null;
  // a number's letters go from big to small (טו and טז aside): "פסוק" is a word, not 246
  const v = [...t].map(ch => GEM[ch]);
  if (!/^(טו|טז)$/.test(t.slice(-2)) && v.some((x, i) => i && x > v[i - 1])) return null;
  if (/^(טו|טז)$/.test(t.slice(-2)) && v.slice(0, -2).some((x, i) => (i && x > v[i - 1]) || x < 10)) return null;
  return v.reduce((a, b) => a + b, 0) || null;
}

// ── The books Rashi names ─────────────────────────────────────────────────
const TANACH = {
  'בראשית': 'Genesis', 'שמות': 'Exodus', 'ויקרא': 'Leviticus', 'במדבר': 'Numbers', 'דברים': 'Deuteronomy',
  'יהושע': 'Joshua', 'שופטים': 'Judges', 'שמואל־א': 'I Samuel', 'שמואל א': 'I Samuel', 'ש"א': 'I Samuel',
  'שמואל־ב': 'II Samuel', 'שמואל ב': 'II Samuel', 'ש"ב': 'II Samuel', 'מלכים־א': 'I Kings', 'מלכים א': 'I Kings', 'מ"א': 'I Kings',
  'מלכים_א': 'I Kings', 'מלכים_ב': 'II Kings', 'שמואל_א': 'I Samuel', 'שמואל_ב': 'II Samuel',
  'מלכים־ב': 'II Kings', 'מלכים ב': 'II Kings', 'מ"ב': 'II Kings', 'ישעיה': 'Isaiah', "ישעי'": 'Isaiah', 'ישעיהו': 'Isaiah',
  'ירמיה': 'Jeremiah', "ירמי'": 'Jeremiah', 'ירמיהו': 'Jeremiah', 'יחזקאל': 'Ezekiel', 'הושע': 'Hosea', 'יואל': 'Joel', 'עמוס': 'Amos',
  'עובדיה': 'Obadiah', 'יונה': 'Jonah', 'מיכה': 'Micah', 'נחום': 'Nahum', 'חבקוק': 'Habakkuk', 'צפניה': 'Zephaniah', 'חגי': 'Haggai',
  'זכריה': 'Zechariah', 'מלאכי': 'Malachi', 'תהלים': 'Psalms', 'תהילים': 'Psalms', 'משלי': 'Proverbs', 'איוב': 'Job',
  'שיר השירים': 'Song of Songs', 'שה"ש': 'Song of Songs', 'רות': 'Ruth', 'איכה': 'Lamentations', 'קהלת': 'Ecclesiastes',
  'אסתר': 'Esther', 'דניאל': 'Daniel', 'עזרא': 'Ezra', 'נחמיה': 'Nehemiah',
  'דה"א': 'I Chronicles', 'ד"ה־א': 'I Chronicles', 'ד"ה א': 'I Chronicles', 'דברי הימים־א': 'I Chronicles', 'דברי הימים א': 'I Chronicles',
  'דה"ב': 'II Chronicles', 'ד"ה־ב': 'II Chronicles', 'ד"ה ב': 'II Chronicles', 'דברי הימים־ב': 'II Chronicles', 'דברי הימים ב': 'II Chronicles',
};
const TALMUD = {
  'ברכות': 'Berakhot', 'שבת': 'Shabbat', 'עירובין': 'Eruvin', 'פסחים': 'Pesachim', 'יומא': 'Yoma', 'סוכה': 'Sukkah', 'ביצה': 'Beitzah',
  'ראש השנה': 'Rosh Hashanah', 'ר"ה': 'Rosh Hashanah', 'תענית': 'Taanit', 'מגילה': 'Megillah', 'מועד קטן': 'Moed Katan', 'מ"ק': 'Moed Katan',
  'חגיגה': 'Chagigah', 'יבמות': 'Yevamot', 'כתובות': 'Ketubot', 'נדרים': 'Nedarim', 'נזיר': 'Nazir', 'סוטה': 'Sotah', 'גיטין': 'Gittin',
  'קידושין': 'Kiddushin', 'בבא קמא': 'Bava Kamma', 'ב"ק': 'Bava Kamma', 'בבא מציעא': 'Bava Metzia', 'ב"מ': 'Bava Metzia',
  'בבא בתרא': 'Bava Batra', 'ב"ב': 'Bava Batra', 'סנהדרין': 'Sanhedrin', 'מכות': 'Makkot', 'שבועות': 'Shevuot', 'עבודה זרה': 'Avodah Zarah',
  'ע"ז': 'Avodah Zarah', 'הוריות': 'Horayot', 'זבחים': 'Zevachim', 'מנחות': 'Menachot', 'חולין': 'Chullin', 'בכורות': 'Bekhorot',
  'ערכין': 'Arakhin', 'תמורה': 'Temurah', 'כריתות': 'Keritot', 'מעילה': 'Meilah', 'נדה': 'Niddah',
};
// Midrash: [Sefaria title, can a bare chapter:section from the bracket be trusted]
const MIDRASH = {
  'ב"ר': ['Bereshit Rabbah', true], 'בראשית רבה': ['Bereshit Rabbah', true], 'בר"ר': ['Bereshit Rabbah', true],
  'שמו"ר': ['Shemot Rabbah', true], 'שמות רבה': ['Shemot Rabbah', true],
  'ויק"ר': ['Vayikra Rabbah', true], 'ויקרא רבה': ['Vayikra Rabbah', true],
  'במ"ר': ['Bamidbar Rabbah', true], 'במד"ר': ['Bamidbar Rabbah', true], 'במדבר רבה': ['Bamidbar Rabbah', true],
  'דב"ר': ['Devarim Rabbah', true], 'דברים רבה': ['Devarim Rabbah', true],
  'ספרי': ['Sifrei', false], 'ת"כ': ['Sifra', false], 'תו"כ': ['Sifra', false], 'תורת כהנים': ['Sifra', false],
  'מכילתא': ['Mekhilta DeRabbi Yishmael', false], 'תנחומא': ['Midrash Tanchuma', false],
  'מדרש רבי תנחומא': ['Midrash Tanchuma', false], 'פדר"א': ['Pirkei DeRabbi Eliezer', false],
  'פרקי דר"א': ['Pirkei DeRabbi Eliezer', false], 'סדר עולם': ['Seder Olam Rabbah', false],
  'מדרש רבה': ['Rabbah', false], 'במדרש רבה': ['Rabbah', false], 'מדרש תהלים': ['Midrash Tehillim', false],
};
const RABBAH_OF = { Genesis: 'Bereshit Rabbah', Exodus: 'Shemot Rabbah', Leviticus: 'Vayikra Rabbah', Numbers: 'Bamidbar Rabbah', Deuteronomy: 'Devarim Rabbah' };
const SIFREI_OF = { Numbers: 'Sifrei Bamidbar', Deuteronomy: 'Sifrei Devarim' };

const byLength = o => Object.keys(o).sort((a, b) => b.length - a.length);
const TANACH_K = byLength(TANACH), TALMUD_K = byLength(TALMUD), MIDRASH_K = byLength(MIDRASH);
const startsWord = (s, k) => s === k || (s.startsWith(k) && /^[\s,.:]/.test(s.slice(k.length)));

// "לז, ז" / "לז,ז" / "פ"כ" → [37, 7] / [20]
function nums(rest) {
  const parts = rest.replace(/^פ(?:["'״׳]\s*|(?=["'״׳]?[א-ת]["'״׳]))/, '').split(/[,\s־-]+/).map(x => x.trim()).filter(Boolean);
  const out = [];
  for (const p of parts) { const n = num(p); if (n == null) break; out.push(n); }
  return out;
}
// "נז:" / "נז." / "לה, א" (= amud) → "57b"
function daf(rest) {
  let m = rest.match(/^([א-ת"'״׳]+)\s*([.:])/);
  if (m && num(m[1])) return num(m[1]) + (m[2] === '.' ? 'a' : 'b');
  m = rest.match(/^([א-ת"'״׳]+)\s*,\s*([אב])(?![א-ת])/);
  if (m && num(m[1])) return num(m[1]) + (m[2] === 'א' ? 'a' : 'b');
  return null;
}

// One bracket part → { kind, title, ref?, n? } or null
function readPart(p, ctx) {
  const s = p.replace(/^ו?(?:עי'|עיין|ע"ש|וע"ע|ועיין|ועי')\s+/, '').trim();
  for (const k of MIDRASH_K) if (startsWord(s, k)) {
    let [title, trust] = MIDRASH[k];
    if (title === 'Rabbah') title = RABBAH_OF[ctx.book];
    if (title === 'Sifrei') title = SIFREI_OF[ctx.book] || 'Sifrei';
    const rest = s.slice(k.length).trim();
    const same = /^שם(?![א-ת])/.test(rest);
    return { kind: 'midrash', title, trust, n: same ? [] : nums(rest), same };
  }
  for (const k of TALMUD_K) if (startsWord(s, k)) {
    const rest = s.slice(k.length).trim();
    if (/^שם(?![א-ת])/.test(rest)) return { kind: 'same', n: [], talmud: TALMUD[k] };
    return { kind: 'talmud', title: TALMUD[k], daf: daf(rest) };
  }
  for (const k of TANACH_K) if (startsWord(s, k)) {
    const n = nums(s.slice(k.length));
    return { kind: 'tanach', title: TANACH[k], n };
  }
  // Elsewhere in this book: (לעיל ו, ה) (להלן יא, י) (לקמן כד, מ); (פסוק יד) in this chapter
  let m = s.match(/^(?:לעיל|להלן|לקמן)\s+(.+)$/);
  if (m) { const n = nums(m[1]); return n.length === 2 ? { kind: 'tanach', title: ctx.book, n } : null; }
  m = s.match(/^פסוק\s+([א-ת"'״׳]+)$/);
  if (m && num(m[1])) return { kind: 'tanach', title: ctx.book, n: [ctx.ch, num(m[1])] };
  // (דף לז.) / (שם נח.): another daf of the tractate just named
  m = s.match(/^(?:דף|שם)\s+(.+)$/);
  if (m && daf(m[1].trim())) return { kind: 'same', daf: daf(m[1].trim()), n: [] };
  if (/^שם(?![א-ת])/.test(s)) return { kind: 'same', n: nums(s.slice(2)) };
  // "(ב, ד)": chapter and verse in this book
  const n = nums(s);
  if (n.length === 2 && /^[א-ת"'״׳]+\s*,\s*[א-ת"'״׳]+$/.test(s)) return { kind: 'tanach', title: ctx.book, n };
  return null;
}

function resolve(part, links, prev) {
  if (!part) return null;
  if (part.kind === 'midrash' && part.same) return prev && prev.kind === 'midrash' && prev.title === part.title ? prev : null;
  if (part.kind !== 'same') return part;
  if (!prev) return null;
  if (part.talmud) return prev.kind === 'talmud' && prev.title === part.talmud ? prev : null;
  if (part.daf) return prev.kind === 'talmud' ? { ...prev, daf: part.daf } : null;
  if (prev.kind === 'tanach' && part.n.length === 2) return { ...prev, n: part.n };
  if (part.n.length === 0) return prev;
  return null;
}

function refFor(part, links) {
  if (part.kind === 'tanach') {
    if (part.n.length !== 2) return null;
    return part.title + ' ' + part.n[0] + ':' + part.n[1];
  }
  if (part.kind === 'talmud') {
    if (!part.daf) return null;
    const exact = links.filter(r => r.startsWith(part.title + ' ' + part.daf + ':'));
    return exact.length === 1 ? exact[0] : part.title + ' ' + part.daf;
  }
  if (part.kind === 'midrash') {
    const mine = links.filter(r => r.startsWith(part.title + ' ') || r.startsWith(part.title + ','));
    // Sefaria's link agrees with the numbers in the bracket, or there are none
    const fits = mine.filter(r => {
      if (!part.n.length || !part.trust) return true;
      const m = r.match(/(\d+)(?::(\d+))?$/);
      return m && +m[1] === part.n[0] && (part.n.length < 2 || !m[2] || +m[2] === part.n[1]);
    });
    if (fits.length === 1) return fits[0];
    if (fits.length > 1) return null;   // which one? don't guess
    if (part.trust && part.n.length === 2) return part.title + ' ' + part.n[0] + ':' + part.n[1];
    return null;
  }
  return null;
}

// ── Fetching (with an optional cache, so a rerun doesn't ask Sefaria again) ──
async function getJson(url, key) {
  const f = cacheAt && path.join(cacheAt, key.replace(/[^\w.-]+/g, '_') + '.json');
  if (f && existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  for (let t = 0; t < 4; t++) {
    try {
      const r = await fetch(url);
      if (r.ok) { const j = await r.json(); if (f) { mkdirSync(cacheAt, { recursive: true }); writeFileSync(f, JSON.stringify(j)); } return j; }
    } catch {}
    await new Promise(res => setTimeout(res, 1500 * (t + 1)));
  }
  throw new Error('Sefaria did not answer: ' + url);
}

export function citations(html) {
  return [...String(html || '').matchAll(/<small>\s*(\([^<]*?\))[,.]?\s*<\/small>/g)].map(m => m[1]);
}

async function chapter(book, ch) {
  const r = `Rashi on ${book} ${ch}:1-200`;
  const [t, l, torah] = await Promise.all([
    getJson(`${SEFARIA}/api/texts/${encodeURIComponent(r)}?context=0&commentary=0&ven=${encodeURIComponent(METSUDAH)}&vhe=${encodeURIComponent(METSUDAH)}`, 't-' + r),
    getJson(`${SEFARIA}/api/links/${encodeURIComponent('Rashi on ' + book + ' ' + ch)}?with_text=0`, 'l-' + book + ch),
    getJson(`${SEFARIA}/api/texts/${encodeURIComponent(book + ' ' + ch)}?context=0&commentary=0`, 'v-' + book + ' ' + ch),
  ]);
  const linksOf = {};
  for (const x of l) if (/^(Talmud|Midrash|Tanakh)$/.test(x.category)) (linksOf[x.anchorRef] ||= []).push(x.ref);
  const out = {}, stats = { brackets: 0, tapped: 0 };
  let prev = null;   // what "(שם)" points back to
  (t.he || []).forEach((comments, vi) => {
    if (!Array.isArray(comments)) return;
    const verse = vi + 1, per = [];
    prev = null;   // "(שם)" only back to a source of the same verse's Rashi
    let any = false;
    comments.forEach((c, ci) => {
      const links = linksOf[`Rashi on ${book} ${ch}:${verse}:${ci + 1}`] || [];
      const mine = [];
      const plain = c.replace(/<small>[\s\S]*?<\/small>/g, m => ' '.repeat(m.length)).replace(/<[^>]+>/g, m => ' '.repeat(m.length));
      let from = 0;
      for (const b of citations(c)) {
        stats.brackets++;
        // the words around the bracket: a verse Rashi names should be the one he quotes there
        const at = c.indexOf(b, from); from = at + b.length;
        const near = plain.slice(Math.max(0, at - 90), at + b.length + 90);
        const body = b.slice(1, -1);
        const parts = body.split(/\s*(?:—|;|\.\s)\s*/).map(x => x.trim()).filter(Boolean);
        const refs = [], linked = new Set();
        for (const p of parts) {
          const part = resolve(readPart(p, { book, ch }), links, prev);
          prev = part;   // a source we couldn't read: a "(שם)" after it can't be read either
          const ref = part && refFor(part, links);
          if (ref && links.includes(ref)) linked.add(ref);
          // a Midrash Rabbah as printed ("1:14"), kept for its name in the app when Sefaria numbers it differently
          const printed = part?.kind === 'midrash' && part.trust && part.n.length === 2 ? part.n.join(':') : null;
          if (ref && !refs.some(r => r[1] === ref)) refs.push(printed ? [p, ref, printed] : [p, ref]);
        }
        if (refs.length) { const x = [b, ...refs]; x.near = near; x.whole = plain; x.linked = linked; x.verse = (torah.he || [])[vi] || ''; x.at = at; x.he = c; x.en = ((t.text || [])[vi] || [])[ci] || ''; mine.push(x); }
      }
      per.push(mine);
    });
    void any;
    out[ch + ':' + verse] = per;
  });
  return { out, stats };
}

// ── Where a source goes in the English ───────────────────────────────────
// Metsudah's English prints no sources, but it follows the Hebrew closely: a verse Rashi
// quotes is quoted in the English too (“…”), in the same order. So a verse's source goes
// right after its quote (by order when the English has one quote for each verse bracket in
// the Hebrew, else the quote nearest the same place, if near enough), and a Midrash or
// Gemara after the sentence nearest the same place (most come at the end). Kept as the
// English words just before the spot, which the app finds in the comment.
const TANACH_REFS = new Set(Object.values(TANACH));
const isTanach = ref => TANACH_REFS.has(ref.replace(/ \d+:\d+(-\d+)?$/, ''));
const VERSE_BRACKET = new RegExp('^\\((?:' + Object.keys(TANACH).map(k => k.replace(/["'־_]/g, '.')).join('|') + '|לעיל|להלן|לקמן|שם [א-ת"\']+, ?[א-ת"\']+\\)|[א-ת"\']+, ?[א-ת"\']+\\))');
export function englishPlaces(he, en, items) {
  const strip = t => String(t || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  const heBody = he.replace(/^\s*<b>[\s\S]*?<\/b>/, m => ' '.repeat(m.length));   // (the opening words: not part of the flow)
  const H = strip(heBody).trim().length || 1;
  const E = strip(en), enStart = strip((en.match(/^\s*<b>[\s\S]*?<\/b>/) || [''])[0]).length;
  const body = E.length - enStart || 1;
  const rel = i => (i - enStart) / body;
  // (a quoted verse: three words or more; "they" in quotes is a word being explained)
  const quotes = [...E.matchAll(/“[^”]+”/g)].filter(m => m[0].trim().split(/\s+/).length >= 3).map(m => m.index + m[0].length).filter(i => i > enStart);
  const ends = [...E.matchAll(/[.?!;:](?:[”’)\]])?(?=\s|$)/g)].map(m => m.index + m[0].length).filter(i => i > enStart);
  const verseBrs = [...he.matchAll(/<small>\s*(\([^<]*?\))/g)].filter(m => VERSE_BRACKET.test(m[1]) && !/רבה/.test(m[1])).map(m => m.index);
  const used = new Set();
  return items.map(({ at, tanach }) => {
    const pos = strip(heBody.slice(0, at)).trim().length / H;
    let i = -1;
    if (tanach) {
      const k = verseBrs.indexOf(verseBrs.find(x => Math.abs(x - at) < 20));
      if (k >= 0 && verseBrs.length === quotes.length) i = quotes[k];
      else {
        const near = quotes.filter(q => !used.has(q)).sort((a, b) => Math.abs(rel(a) - pos) - Math.abs(rel(b) - pos))[0];
        if (near != null && Math.abs(rel(near) - pos) < 0.15) i = near;
      }
    }
    if (i < 0) {
      if (pos > 0.85 || !ends.length) i = E.trimEnd().length;
      else {
        const near = ends.slice().sort((a, b) => Math.abs(rel(a) - pos) - Math.abs(rel(b) - pos))[0];
        i = Math.abs(rel(near) - pos) < 0.15 ? near : E.trimEnd().length;
      }
    }
    used.add(i);
    return i > enStart ? E.slice(Math.max(0, i - 40), i) : null;
  });
}

// ── Checking every ref before it's kept ────────────────────────────────────
const bare = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/\u05BE/g, ' ').replace(/[\u0591-\u05C7]/g, '').replace(/[^א-ת\s]/g, ' ').replace(/\s+/g, ' ').trim();
// Sefaria has it (a daf or chapter that exists), and a verse is the one quoted beside the bracket
export const overlap = (a, b, not = '') => {
  const w = t => bare(t).split(' ').map(x => x.replace(/^[ווהבלמשכ](?=[א-ת]{3})/, '')).filter(x => x.length > 1);
  const pairs = t => { const x = w(t); return new Set(x.slice(1).map((y, i) => x[i] + ' ' + y)); };
  const A = pairs(a), B = pairs(b), N = pairs(not);   // (not: the verse's own words, which both quote)
  return [...A].filter(x => B.has(x) && !N.has(x)).length;
};
// A ref that's kept, or null. Sefaria has it, and:
//  - a verse: it's the one quoted beside the bracket (two words in a row the same)
//  - Midrash and Gemara: Sefaria's numbering doesn't always follow the printed one Rashi's
//    brackets use (Shemos Rabbah 1), and its own links can be a passage or two off, so the
//    passage of that chapter (or daf) that shares the most of Rashi's words, two word pairs at least.
//    A daf Rashi names that has no such passage: the passage Sefaria links, if any, else dropped
async function checked(ref, near, whole, linked, verse) {
  const flat = x => Array.isArray(x) ? x.flatMap(flat) : x ? [String(x)] : [];
  const get = async r => { try { const d = await getJson(`${SEFARIA}/api/texts/${encodeURIComponent(r)}?context=0&commentary=0`, 'v-' + r); return d && !d.error ? d : null; } catch { return null; } };
  const d = await get(ref);
  if (!d || !flat(d.he).join('').trim()) return null;
  if (/^Tanakh/.test((d.categories || []).join('/'))) {
    const words = bare(flat(d.he).join(' ')).split(' ').map(w => w.replace(/^ו/, '')).filter(Boolean);
    const text = ' ' + bare(near).split(' ').map(w => w.replace(/^ו/, '')).join(' ') + ' ';
    return words.some((w, i) => i + 1 < words.length && text.includes(' ' + w + ' ' + words[i + 1] + ' ')) ? ref : null;
  }
  const talmud = /^Talmud/.test((d.categories || []).join('/'));
  const chapterRef = ref.replace(/:\d+(-\d+)?$/, '');
  const ch = chapterRef === ref ? d : await get(chapterRef);
  const segs = ch && Array.isArray(ch.he) ? ch.he.map(x => flat(x).join(' ')) : [];
  // the passage given (Sefaria's link, or the bracket's number) wins a tie
  const given = chapterRef === ref ? -1 : +(ref.match(/:(\d+)(?:-\d+)?$/) || [, 0])[1] - 1;
  let best = -1, bestN = 1;
  segs.forEach((t, i) => { const n = overlap(t, whole, verse); if (n > bestN || (n === bestN && n > 1 && i === given)) { best = i; bestN = n; } });
  if (STATS) STATS.push([ref, bestN, best + 1]);
  if (best >= 0) return segs.length > 1 ? chapterRef + ':' + (best + 1) : chapterRef;
  if (talmud && linked) return ref;
  return null;
}
const STATS = process.argv.includes('--stats') ? [] : null;
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k]); } }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  const total = { brackets: 0, tapped: 0, dropped: [] };
  for (const [book, n] of Object.entries(BOOKS)) {
    const all = {};
    const res = await Promise.all(Array.from({ length: n }, (_, i) => chapter(book, i + 1)));
    for (const { out, stats } of res) { Object.assign(all, out); total.brackets += stats.brackets; }
    const jobs = [];
    for (const [cv, per] of Object.entries(all)) per.forEach(list => list.forEach(x => x.slice(1).forEach(pr => jobs.push({ cv, x, pr }))));
    await pool(jobs, 12, async j => {
      const r = await checked(j.pr[1], j.x.near, j.x.whole, j.x.linked?.has(j.pr[1]), j.x.verse);
      if (r) { j.pr[1] = r; if (j.pr[2] && r.endsWith(' ' + j.pr[2])) j.pr.length = 2; } else total.dropped.push(book + ' ' + j.cv + ' ' + j.x[0] + ' → ' + j.pr[1]);
      j.ok = !!r;
    });
    const keep = {};
    for (const [cv, per] of Object.entries(all)) {
      const lists = per.map(list => {
        const kept = list.map(x => { const y = [x[0], ...x.slice(1).filter(pr => jobs.find(j => j.pr === pr).ok).filter((pr, i, a) => a.findIndex(q => q[1] === pr[1]) === i)]; y.src = x; return y; }).filter(x => x.length > 1);
        // where each goes in the English (which prints no sources): { en: the English words just before it }
        const at = kept.length ? englishPlaces(kept[0].src.he, kept[0].src.en, kept.map(y => ({ at: y.src.at, tanach: y.slice(1).every(pr => isTanach(pr[1])) }))) : [];
        return kept.map((y, i) => at[i] ? [...y, { en: at[i] }] : [...y]);
      });
      total.tapped += lists.reduce((a, l) => a + l.length, 0);
      if (lists.some(l => l.length)) keep[cv] = lists;
    }
    writeFileSync(path.join(OUT, book + '.json'), JSON.stringify(keep));
    console.log(book, Object.keys(keep).length, 'verses');
  }
  if (STATS) writeFileSync('/tmp/rashi-src-stats.json', JSON.stringify(STATS));
  if (process.argv.includes('--dropped')) console.log(total.dropped.join('\n'));
  console.log(`${total.tapped} of ${total.brackets} brackets tappable (${total.dropped.length} refs dropped by the check)`);
}
