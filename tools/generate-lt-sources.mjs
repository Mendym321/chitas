/**
 * Generates ../data/lt-sources/<maamar>.json: the sources Kehot's "Sources and References" (מראי מקומות)
 * gives for Torah Ohr and Likkutei Torah, as small tappable tags in the maamar (the same pop-up as the
 * Tanya's and Rashi's). Sefaria has those notes, each tied to its paragraph and headed by the maamar's
 * own words: "<b>כי שמש ומגן:</b> תהלים פד, יב."
 *
 * A note gives a tag only when:
 *   - its words are found in that paragraph, as the app shows it (the tag goes right after them);
 *   - each source in it is a whole citation this file can read (Tanach, Gemara, Mishnah, Zohar,
 *     Midrash Rabbah), and Sefaria has it. Anything else in the note ("סה״מ תרנ״ז ע׳ קסד", "לקמן כח, ב")
 *     stays out;
 *   - a verse it names as the source (not "see") has the note's words; a Midrash Rabbah passage
 *     too (Sefaria numbers some of them differently from the print). Gemara, Mishnah, Zohar are used as
 *     named, as Kehot gives them, a daf being the same daf everywhere.
 * "ראה" ("see") is kept in the tag. A note on another version of the text ("שו״ה") is left out.
 *
 * Output per maamar: { "p": [[paragraph (1 = Sefaria's first), "the words as shown", [[ref, label, see?], …]], …] }
 *
 * Run:  node tools/generate-lt-sources.mjs  [--cache /tmp/tc]  [--report /tmp/lt.txt]  [--only "Torah Ohr, Lech Lecha 2"]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { heWords, zoharDaf } from './generate-tanya-sources.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = k => process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null;
const CACHE = arg('--cache'), REPORT = arg('--report'), ONLY = arg('--only');
const SEFARIA = 'https://www.sefaria.org';
if (CACHE) mkdirSync(CACHE, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJson(url, key) {
  const file = CACHE && path.join(CACHE, key.replace(/[\/\\:?*"<>|]/g, '_') + '.json');
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let t = 0; t < 6; t++) {
    try {
      const r = await fetch(url);
      if (r.ok) { const txt = await r.text(); JSON.parse(txt); if (file) writeFileSync(file, txt); return JSON.parse(txt); }
      if (r.status === 404 || r.status === 400) return null;
    } catch (e) { /* again */ }
    await sleep(3000 * (t + 1));
  }
  throw new Error('Could not fetch ' + url);
}
const textOf = ref => getJson(SEFARIA + '/api/texts/' + encodeURIComponent(ref) + '?context=0&commentary=0', 's_' + ref);
const flat = x => !x ? [] : typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(flat) : [];
const loose = w => w.endsWith('#') ? w : (w.replace(/[וי]/g, '') || w);

// ── Hebrew numbers: "קכח" → 128, "טו" → 15 ──
const GEM = { א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9, י: 10, כ: 20, ך: 20, ל: 30, מ: 40, ם: 40, נ: 50, ן: 50, ס: 60, ע: 70, פ: 80, ף: 80, צ: 90, ץ: 90, ק: 100, ר: 200, ש: 300, ת: 400 };
const num = s => { s = s.replace(/["'״׳]/g, ''); if (!/^[א-ת]{1,4}$/.test(s)) return 0; let n = 0; for (const c of s) n += GEM[c]; return n; };
const N = String.raw`[א-ת]{1,3}(?:["״][א-ת])?['׳]?`;   // a Hebrew number as printed: "פד", "קי"ח", "ט'"

// ── The books, as Kehot prints their names ──
const TANACH = {
  'בראשית': 'Genesis', 'שמות': 'Exodus', 'ויקרא': 'Leviticus', 'במדבר': 'Numbers', 'דברים': 'Deuteronomy', 'יהושע': 'Joshua', 'שופטים': 'Judges',
  'ש"א': 'I Samuel', 'ש"ב': 'II Samuel', 'שמואל א': 'I Samuel', 'שמואל ב': 'II Samuel', 'מ"א': 'I Kings', 'מ"ב': 'II Kings', 'מלכים א': 'I Kings', 'מלכים ב': 'II Kings',
  "ישעי'": 'Isaiah', 'ישעיה': 'Isaiah', 'ישעיהו': 'Isaiah', "ירמי'": 'Jeremiah', 'ירמיה': 'Jeremiah', 'ירמיהו': 'Jeremiah', 'יחזקאל': 'Ezekiel',
  'הושע': 'Hosea', 'יואל': 'Joel', 'עמוס': 'Amos', "עובדי'": 'Obadiah', 'עובדיה': 'Obadiah', 'יונה': 'Jonah', 'מיכה': 'Micah', 'נחום': 'Nahum',
  'חבקוק': 'Habakkuk', "צפני'": 'Zephaniah', 'צפניה': 'Zephaniah', 'חגי': 'Haggai', "זכרי'": 'Zechariah', 'זכריה': 'Zechariah', 'מלאכי': 'Malachi',
  'תהלים': 'Psalms', 'תהילים': 'Psalms', 'משלי': 'Proverbs', 'איוב': 'Job', 'שה"ש': 'Song of Songs', 'שיר השירים': 'Song of Songs', 'רות': 'Ruth',
  'איכה': 'Lamentations', 'קהלת': 'Ecclesiastes', 'אסתר': 'Esther', 'דניאל': 'Daniel', 'עזרא': 'Ezra', "נחמי'": 'Nehemiah', 'נחמיה': 'Nehemiah',
  'דה"א': 'I Chronicles', 'דה"ב': 'II Chronicles', 'דברי הימים א': 'I Chronicles', 'דברי הימים ב': 'II Chronicles',
};
const BAVLI = {
  'ברכות': 'Berakhot', 'שבת': 'Shabbat', 'עירובין': 'Eruvin', 'פסחים': 'Pesachim', 'יומא': 'Yoma', 'סוכה': 'Sukkah', 'ביצה': 'Beitzah',
  'ר"ה': 'Rosh Hashanah', 'ראש השנה': 'Rosh Hashanah', 'תענית': 'Taanit', 'מגילה': 'Megillah', 'מו"ק': 'Moed Katan', 'חגיגה': 'Chagigah',
  'יבמות': 'Yevamot', 'כתובות': 'Ketubot', 'נדרים': 'Nedarim', 'נזיר': 'Nazir', 'סוטה': 'Sotah', 'גיטין': 'Gittin', 'קידושין': 'Kiddushin', 'קדושין': 'Kiddushin',
  'ב"ק': 'Bava Kamma', 'ב"מ': 'Bava Metzia', 'ב"ב': 'Bava Batra', 'סנהדרין': 'Sanhedrin', 'מכות': 'Makkot', 'שבועות': 'Shevuot',
  'ע"ז': 'Avodah Zarah', 'הוריות': 'Horayot', 'זבחים': 'Zevachim', 'מנחות': 'Menachot', 'חולין': 'Chullin', 'בכורות': 'Bekhorot',
  'ערכין': 'Arakhin', 'תמורה': 'Temurah', 'כריתות': 'Keritot', 'מעילה': 'Meilah', 'נדה': 'Niddah', 'תמיד': 'Tamid',
};
const RABBAH = { 'ב"ר': 'Bereshit Rabbah', 'שמו"ר': 'Shemot Rabbah', 'שמ"ר': 'Shemot Rabbah', 'ויק"ר': 'Vayikra Rabbah', 'במ"ר': 'Bamidbar Rabbah',
  'במדב"ר': 'Bamidbar Rabbah', 'דב"ר': 'Devarim Rabbah', 'שהש"ר': 'Shir HaShirim Rabbah', 'קה"ר': 'Kohelet Rabbah', 'איכ"ר': 'Eichah Rabbah', 'אסת"ר': 'Esther Rabbah', 'רו"ר': 'Ruth Rabbah' };
const alt = o => Object.keys(o).sort((a, b) => b.length - a.length).map(k => k.replace(/["'']/g, m => '[' + m + '״׳]')).join('|');
const key = (o, s) => o[s.replace(/״/g, '"').replace(/׳/g, "'")];
const RE_TANACH = new RegExp(`^(${alt(TANACH)}) (${N}), (${N})$`);
const RE_BAVLI = new RegExp(`^(${alt(BAVLI)}) (${N}), ([אב])$`);
const RE_AVOT = new RegExp(`^(?:אבות|פ?ירקי אבות|משנה אבות) (${N}), (${N})$`);
const RE_RABBAH = new RegExp(`^(${alt(RABBAH)}) (${N}), (${N})$`);
const RE_ZOHAR = new RegExp(`^זח["״]([אבג]) (${N}), ([אב])$`);

// One chunk ("ראה זח״א עח, א") → { ref, label, see, kind } or null
function cite(chunk) {
  let t = chunk.trim().replace(/\s+/g, ' ').replace(/[.,;]$/, ''), see = false;
  const lead = t.match(/^(?:ו?ראה(?: גם)?|ו?ע(?:י)?['׳](?: גם)?|ולהעיר מ?) /);
  if (lead) { see = true; t = t.slice(lead[0].length); }
  let m;
  if ((m = t.match(RE_TANACH))) { const c = num(m[2]), v = num(m[3]); return c && v ? { ref: key(TANACH, m[1]) + ' ' + c + ':' + v, label: t, see, kind: 'verse' } : null; }
  if ((m = t.match(RE_BAVLI))) { const d = num(m[2]); return d > 1 ? { ref: key(BAVLI, m[1]) + ' ' + d + (m[3] === 'א' ? 'a' : 'b'), label: t, see, kind: 'gemara' } : null; }
  if ((m = t.match(RE_AVOT))) { const c = num(m[1]), v = num(m[2]); return c && v ? { ref: 'Pirkei Avot ' + c + ':' + v, label: t, see, kind: 'avot' } : null; }
  if ((m = t.match(RE_RABBAH))) { const c = num(m[2]), v = num(m[3]); return c && v ? { ref: key(RABBAH, m[1]) + ' ' + c + ':' + v, label: t, see, kind: 'rabbah' } : null; }
  if ((m = t.match(RE_ZOHAR))) { const d = num(m[2]); return d ? { zohar: ['I', 'II', 'III']['אבג'.indexOf(m[1])] + ':' + d + (m[3] === 'א' ? 'a' : 'b'), label: t, see, kind: 'zohar' } : null; }
  return null;
}

// The words of a text, each with where it is in the string (tags out, page markers kept as a stop)
function tokens(s) {
  const out = [];
  for (const m of s.matchAll(/\S+/g)) out.push({ w: m[0], i: m.index, e: m.index + m[0].length });
  return out;
}
const bare = w => w.normalize('NFKD').replace(/[\u0591-\u05C7]/g, '').replace(/[^א-ת'"׳״]/g, '').replace(/[״]/g, '"').replace(/[׳]/g, "'");
const L = w => loose(bare(w).replace(/["]/g, '').replace(/'$/, "'"));
function sameWord(head, text) {
  const h = bare(head), x = bare(text).replace(/'$/, '');
  if (!h || !x) return false;
  if (h.endsWith("'") && !h.slice(0, -1).includes("'")) {   // "יחי'" ~ "יחיה", "פי'" ~ "פירוש"
    const st = loose(h.slice(0, -1).replace(/"/g, ''));
    return loose(x.replace(/["']/g, '')).startsWith(st);
  }
  return loose(h.replace(/["']/g, '')) === loose(x.replace(/["']/g, ''));
}
// Where the note's words are in the paragraph: the text's own words, as shown (or null)
function findWords(text, head) {
  const parts = head.split(/\s*\.\s*\.\s*|\s*—\s*/).map(p => p.trim().split(/\s+/).filter(w => bare(w))).filter(p => p.length);
  if (!parts.length) return null;
  const last = parts[parts.length - 1];
  if (parts.reduce((n, p) => n + p.length, 0) < 2) return null;   // (one word could be anywhere)
  const T = tokens(text);
  let from = 0, found = null;
  for (const p of parts) {
    found = null;
    for (let i = from; i + p.length <= T.length; i++) {
      if (p.every((w, k) => sameWord(w, T[i + k].w))) { found = [i, i + p.length]; break; }
    }
    if (!found) return null;
    from = found[1];
  }
  // the last piece, as shown (to where its last word ends, without the punctuation after it)
  const a = T[found[1] - last.length], b = T[found[1] - 1];
  const words = text.slice(a.i, b.e).replace(/[.,:;!?)\]]+$/, '').replace(/^[(\["״]+/, '');
  if (words.includes('\u0001') || last.length < 2 && parts.length < 2) return null;
  return words;
}
// A maamar paragraph as the app shows its words (see _ltHtml): tags out, page markers a stop
const shown = raw => String(raw || '').replace(/<i\b[^>]*data-value="[^"]*"[^>]*><\/i>/g, ' \u0001 ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;|\u00a0/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// Does a passage have the note's words? (2 in a row, loose spelling)
async function hasWords(ref, head) {
  const d = await textOf(ref).catch(() => null);
  if (!d || d.error) return false;
  // (tags out with no space: "שמ<big>ע</big>"; the Name with or without a prefix letter: "וה׳")
  const W = t => heWords(t).filter(w => w !== '|').map(w => w.replace(/^[והבכלמש]+#$/, '#')).map(loose);
  const src = ' ' + W(flat(d.he).join(' ').replace(/<[^>]+>/g, '')).join(' ') + ' ';
  const hw = W(head.replace(/\.\s*\./g, ' '));
  if (hw.length < 2) return hw.length === 1 && src.includes(' ' + hw[0] + ' ');
  for (let i = 0; i + 1 < hw.length; i++) if (src.includes(' ' + hw[i] + ' ' + hw[i + 1] + ' ')) return true;
  return false;
}
const exists = async ref => { const d = await textOf(ref).catch(() => null); return !!(d && !d.error && flat(d.he).join('').trim()); };

// ── The maamarim ──
const LT = JSON.parse(readFileSync(path.join(ROOT, 'data/likkutei-torah.json'), 'utf8'));
const refs = [...new Set(Object.values(LT).flat().map(m => m.r))].filter(r => !ONLY || r === ONLY);
const OUT = path.join(ROOT, 'data/lt-sources');
mkdirSync(OUT, { recursive: true });
if (!ONLY) for (const f of readdirSync(OUT)) unlinkSync(path.join(OUT, f));
export const fileOf = ref => ref.replace(/[, ]+/g, '_') + '.json';
const report = [];
let notes = 0, tagged = 0, tags = 0;
const Z = await zoharDaf();
async function one(ref, report) {
  const [text, links] = await Promise.all([textOf(ref), getJson(SEFARIA + '/api/links/' + encodeURIComponent(ref) + '?with_text=0', 'l_' + ref)]);
  const paras = flat(text?.he);
  const by = (links || []).filter(l => /^Sources and References on /.test(l.index_title || l.ref));
  const out = [];
  for (const l of by) {
    const p = +(l.anchorRef.match(/:(\d+)$/) || [])[1];
    if (!p || !paras[p - 1]) continue;
    const nref = l.ref, sec = nref.replace(/:\d+$/, '');
    const sd = await getJson(SEFARIA + '/api/texts/' + encodeURIComponent(sec) + '?context=0&commentary=0', 's_' + sec);
    const note = flat(sd?.he)[+nref.match(/:(\d+)$/)[1] - 1];
    if (!note) continue;
    notes++;
    const m = note.match(/^<b>([\s\S]*?):?\s*<\/b>:?\s*([\s\S]*)$/);
    if (!m) continue;
    const head = m[1].replace(/<[^>]+>/g, '').replace(/:$/, '').trim(), body = m[2].split(/<br\s*\/?>/)[0].replace(/<[^>]+>/g, '').trim();
    if (/^שו["״]ה/.test(head)) continue;
    // the note's first line, in chunks: "נדרים ח, ב. ע״ז ג, ב. ב״ר ו, י. זח״ג יז, א. תניא ח״ב פ״ד."
    const cites = [];
    for (const ch of body.split(/\.\s+|\.$|;\s*/).map(x => x.trim()).filter(Boolean)) {
      const c = cite(ch);
      if (!c) continue;
      if (c.kind === 'zohar') {
        const rs = Z.byDaf[c.zohar] || [];
        let pick = null;
        for (const r of rs) if (await hasWords(r, head)) { pick = r; break; }
        c.ref = pick || rs[0];
        if (!c.ref) { report.push(`✗ ${ref} ${p} [${head}] ${c.label}: no such page`); continue; }
      } else if (!(await exists(c.ref))) { report.push(`✗ ${ref} ${p} [${head}] ${c.label}: not on Sefaria (${c.ref})`); continue; }
      if ((c.kind === 'verse' && !c.see || c.kind === 'rabbah') && !(await hasWords(c.ref, head))) { report.push(`✗ ${ref} ${p} [${head}] ${c.label}: words not in ${c.ref}`); continue; }
      cites.push([c.ref, c.label.replace(/"/g, '״').replace(/'/g, '׳'), ...(c.see ? [1] : [])]);
    }
    if (!cites.length) continue;
    const words = findWords(shown(paras[p - 1]), head);
    if (!words) { report.push(`✗ ${ref} ${p} [${head}] not found in the paragraph`); continue; }
    // the same words with the same paragraph: one tag, its sources together
    const same = out.find(x => x[0] === p && x[1] === words);
    if (same) cites.forEach(c => { if (!same[2].some(y => y[0] === c[0])) same[2].push(c); });
    else out.push([p, words, cites]);
    tagged++; tags += cites.length;
    report.push(`✓ ${ref} ${p} [${words}] ${cites.map(c => (c[2] ? 'ראה ' : '') + c[1] + ' → ' + c[0]).join(' · ')}`);
  }
  if (out.length) writeFileSync(path.join(OUT, fileOf(ref)), JSON.stringify({ p: out }));
}
// (8 maamarim at a time; the report in the maamarim's order)
const queue = refs.slice(), done = {}, failed = [];
await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) { const r = queue.shift(), mine = []; try { await one(r, mine); } catch (e) { mine.push(`✗ ${r}: ${e.message}`); failed.push(r); } done[r] = mine; } }));
report.push(...refs.flatMap(r => done[r] || []));
console.log(`${refs.length} maamarim, ${notes} notes, ${tagged} with a tag (${tags} sources)`);
if (failed.length) { console.error(failed.length + " maamarim could not be fetched: run again"); process.exitCode = 1; }
if (REPORT) writeFileSync(REPORT, report.join('\n'));
