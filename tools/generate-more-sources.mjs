/**
 * Generates ../data/more-sources.json: which of the sources already printed in Hayom Yom's English and in
 * our Sefer HaMitzvos texts can be tapped, and what each one opens. The app makes those tappable (the same
 * source pop-up as Rashi's and the Tanya's); one not listed here stays plain text.
 *
 *   Hayom Yom: our English gives a place in brackets, "(Yeshayahu 55:7)", "(Sanhedrin 111a)". It's used
 *     only when the day's Hebrew has the source's own words: three in a row or more, word for word
 *     (vowels and spelling with or without ו/י aside), so the bracket points where the Hebrew quotes.
 *     Two words in a row ("וספרתם לכם") do for a verse when no other verse in Tanach has them.
 *   Sefer HaMitzvos (our own texts, data/sefer-hamitzvos.json): the mitzvah's verse "(Vayikra 25:17)",
 *     used only when the Rambam's Hebrew there has the verse's words, and the "where" line's Rambam
 *     ("Rambam, Laws of Sales, chapter 14"), used when Sefaria has that chapter.
 *
 * Output: { hy: { "<day>": { "<words as printed>": ref } }, shm: { "<id>": { "<words as printed>": ref } } }
 *
 * Run:  node tools/generate-more-sources.mjs  [--cache /tmp/tc]  [--report /tmp/more.txt]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { heWords, versesWith } from './generate-tanya-sources.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = k => process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null;
const CACHE = arg('--cache'), REPORT = arg('--report');
const SEFARIA = 'https://www.sefaria.org';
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
const loose = ws => ws.filter(w => w !== '|').map(w => w.endsWith('#') ? w : (w.replace(/[וי]/g, '') || w));

// The books as our English names them → Sefaria's
const BOOKS = {
  Bereishis: 'Genesis', Shemos: 'Exodus', Vayikra: 'Leviticus', Bamidbar: 'Numbers', Devarim: 'Deuteronomy', Yehoshua: 'Joshua', Shoftim: 'Judges',
  'Shmuel I': 'I Samuel', 'Shmuel II': 'II Samuel', 'Melachim I': 'I Kings', 'Melachim II': 'II Kings', Yeshayahu: 'Isaiah', Yirmeyahu: 'Jeremiah', Yirmiyahu: 'Jeremiah',
  Yechezkel: 'Ezekiel', Hoshea: 'Hosea', Yoel: 'Joel', Amos: 'Amos', Ovadiah: 'Obadiah', Yonah: 'Jonah', Michah: 'Micah', Nachum: 'Nahum', Chavakuk: 'Habakkuk',
  Tzefaniah: 'Zephaniah', Chaggai: 'Haggai', Zechariah: 'Zechariah', Malachi: 'Malachi', Tehillim: 'Psalms', Mishlei: 'Proverbs', Iyov: 'Job',
  'Shir HaShirim': 'Song of Songs', Rus: 'Ruth', Eichah: 'Lamentations', Koheles: 'Ecclesiastes', Esther: 'Esther', Daniel: 'Daniel', Ezra: 'Ezra',
  Nechemiah: 'Nehemiah', 'Divrei HaYamim I': 'I Chronicles', 'Divrei HaYamim II': 'II Chronicles',
};
const GEMARA = { Berachos: 'Berakhot', Shabbos: 'Shabbat', Eruvin: 'Eruvin', Pesachim: 'Pesachim', Yoma: 'Yoma', Sukkah: 'Sukkah', Sukka: 'Sukkah', Taanis: 'Taanit',
  Megillah: 'Megillah', Chagigah: 'Chagigah', Yevamos: 'Yevamot', Kesubos: 'Ketubot', Nedarim: 'Nedarim', Sotah: 'Sotah', Kiddushin: 'Kiddushin',
  'Bava Kamma': 'Bava Kamma', 'Bava Metzia': 'Bava Metzia', 'Bava Basra': 'Bava Batra', Sanhedrin: 'Sanhedrin', Makkos: 'Makkot', 'Avodah Zarah': 'Avodah Zarah',
  Menachos: 'Menachot', Chullin: 'Chullin', Erchin: 'Arakhin', Arachin: 'Arakhin', Niddah: 'Niddah', 'Rosh Hashanah': 'Rosh Hashanah', Beitzah: 'Beitzah' };
// "Yeshayahu 55:7" → "Isaiah 55:7"; "Sanhedrin 111a"; "Avos 2:1"; "Yerushalmi, Sukka 5:1"
function refOf(s) {
  let m = s.match(/^(.+?) (\d+):(\d+)$/);
  if (m && BOOKS[m[1]]) return { ref: BOOKS[m[1]] + ' ' + m[2] + ':' + m[3], kind: 'verse' };
  if (m && m[1] === 'Avos') return { ref: 'Pirkei Avot ' + m[2] + ':' + m[3], kind: 'mishnah' };
  if ((m = s.match(/^Yerushalmi, (.+?) (\d+):(\d+)$/)) && GEMARA[m[1]]) return { ref: 'Jerusalem Talmud ' + GEMARA[m[1]] + ' ' + m[2] + ':' + m[3], kind: 'yerushalmi' };
  if ((m = s.match(/^(.+?) (\d+[ab])$/)) && GEMARA[m[1]]) return { ref: GEMARA[m[1]] + ' ' + m[2], kind: 'daf' };
  return null;
}
// The longest run of a source's words (in a row, as there) in a text's words
function longestRun(src, text) {
  let best = 0;
  for (let i = 0; i < src.length; i++) for (let j = 0; j < text.length; j++) {
    let n = 0; while (src[i + n] !== undefined && src[i + n] === text[j + n]) n++;
    if (n > best) best = n;
  }
  return best;
}
// The source's words in the Hebrew? → the passage they're in (a daf narrowed), or null
async function inHebrew(ref, hebrew, kind) {
  const d = await textOf(ref).catch(() => null);
  if (!d || d.error) return null;
  const text = loose(heWords(hebrew));
  const segs = Array.isArray(d.he) && !d.he.some(Array.isArray) ? d.he.map(x => flat(x).join(' ')) : [flat(d.he).join(' ')];
  let best = { n: 0, i: -1 };
  segs.forEach((s, i) => { const n = longestRun(loose(heWords(s)), text); if (n > best.n) best = { n, i }; });
  if (best.n < 2) return null;
  // two words in a row ("וספרתם לכם", "מאויבי תחכמני"): only a verse, and only if no other verse in Tanach has them
  if (best.n === 2) {
    if (kind !== 'verse') return null;
    const v = loose(heWords(segs[best.i])), pairs = [];
    for (let i = 0; i + 1 < v.length; i++) for (let j = 0; j + 1 < text.length; j++) if (v[i] === text[j] && v[i + 1] === text[j + 1]) pairs.push([v[i], v[i + 1]]);
    let unique = false;
    for (const pr of pairs) { const all = await versesWith([pr]), me = d.ref || ref, [, b, c, vv] = me.match(/^(.+) (\d+):(\d+)$/) || [];
      // (versesWith also gives two verses in a row that hold the words: a pair with this verse is this verse)
      const mine = r => r === me || (() => { const x = r.match(/^(.+) (\d+):(\d+)-(\d+)$/); return x && x[1] === b && x[2] === c && +x[3] <= +vv && +vv <= +x[4]; })();
      if (all.length && all.every(mine)) { unique = true; break; } }
    if (!unique) return null;
  }
  return segs.length > 1 && /\d+[ab]$/.test(d.ref || ref) ? (d.ref || ref) + ':' + (best.i + 1) : d.ref || ref;
}

const report = [], out = { hy: {}, shm: {} };

// ── Hayom Yom ──
const HY = JSON.parse(readFileSync(path.join(ROOT, 'data/hayom-yom.json'), 'utf8'));
for (const [day, x] of Object.entries(HY)) {
  for (const m of String(x.en || '').matchAll(/\(([^()]{3,60})\)/g)) {
    for (const part of m[1].split(/;\s*/)) {
      const r = refOf(part.trim());
      if (!r) continue;
      const got = await inHebrew(r.ref, x.he || '', r.kind);
      report.push(`${got ? '✓' : '✗'} HY ${day} (${part}) → ${got || r.ref + ': its words aren\'t in the day\'s Hebrew'}`);
      if (got) (out.hy[day] = out.hy[day] || {})[part.trim()] = got;
    }
  }
}

// ── Sefer HaMitzvos ──
const SHM = JSON.parse(readFileSync(path.join(ROOT, 'data/sefer-hamitzvos.json'), 'utf8'));
// our English names for the Rambam's books → Sefaria's (as js/rambam-names.js has them)
const RAMBAM_ALIAS = { 'Character Traits': 'Human Dispositions', 'One Who Injures': 'One Who Injures a Person or Property', Kings: 'Kings and Wars',
  Sanhedrin: 'The Sanhedrin and the Penalties within their Jurisdiction', 'the Foundations of the Torah': 'Foundations of the Torah' };
for (const [id, o] of Object.entries(SHM)) {
  const v = String(o.verse || '').match(/\(([^()]+ \d+:\d+)\)\s*$/);
  if (v) {
    const r = refOf(v[1]);
    const got = r && r.kind === 'verse' ? await inHebrew(r.ref, (o.he || []).join(' '), 'verse') : null;
    report.push(`${got ? '✓' : '✗'} SHM ${id} (${v[1]}) → ${got || (r ? r.ref : '?') + ': not in the Rambam\'s Hebrew'}`);
    if (got) (out.shm[id] = out.shm[id] || {})[v[1]] = got;
  }
  for (const w of String(o.where || '').split(' · ')) {
    const m = w.match(/^Rambam, Laws of (.+?), chapter (\d+)$/);
    if (!m) continue;
    const book = 'Mishneh Torah, ' + (RAMBAM_ALIAS[m[1]] || m[1]);
    const d = await textOf(book + ' ' + m[2]).catch(() => null);
    const ok = d && !d.error && flat(d.he).join('').trim();
    report.push(`${ok ? '✓' : '✗'} SHM ${id} [${w}] → ${book} ${m[2]}`);
    if (ok) (out.shm[id] = out.shm[id] || {})[w] = book + ' ' + m[2];
  }
}

writeFileSync(path.join(ROOT, 'data/more-sources.json'), JSON.stringify(out));
const ok = report.filter(x => x.startsWith('✓')).length;
console.log(`${ok} of ${report.length} sources tappable`);
if (REPORT) writeFileSync(REPORT, report.join('\n'));
