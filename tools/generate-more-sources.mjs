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
 *   Hayom Yom quotes with no source printed (HY_QUOTES below): found by searching all of Tanach for 4 or
 *     more words in a row, then checked by hand (mendel approved the list, 29 Dec 2026). Each is checked
 *     again here: the day's Hebrew must have 4+ words of that verse in a row, and no other verse in Tanach
 *     may have them. The tag goes right after those words in the Hebrew, and in the English after the
 *     words given here (the English's own quote of the same verse).
 *
 * Output: { hy: { "<day>": { "<words as printed>": ref } }, shm: { "<id>": { "<words as printed>": ref } },
 *           hyq: { "<day>": [{ he: "<the Hebrew's words, as shown>", ref, hl: "<Hebrew name>", en?: "<English words>" }] } }
 *
 * Run:  node tools/generate-more-sources.mjs  [--cache /tmp/tc]  [--report /tmp/more.txt]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { heWords, versesWith, loadTanach, heLabel } from './generate-tanya-sources.mjs';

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

// ── Hayom Yom quotes with no source printed ──
// [day, verse, the English words the tag goes after (null: Hebrew only)]. Left out on purpose (not sure):
// Adar I 23 "ראשי אלפי ישראל" (a common phrase), Nissan 26 "ורחץ במים את בשרו" (many immersions),
// Tammuz 17 "קירון עור פני משה" (a reworded hint, 3 verses), Tammuz 27 "כי ירא אלקים אתה" (his own words),
// Elul 27 "גוי אחד בארץ" (2 verses), Cheshvan 6 "עינים להם ולא יראו…" (Yirmiyahu 5 and Tehillim 115, 135).
const HY_QUOTES = [
  ['Tevet_18', 'Genesis 47:28', '"And Yaakov lived in the land of Egypt for seventeen years."'],
  ['Tevet_18', 'Genesis 46:28', 'to prepare the way to Goshen."'],
  ['Shvat_16', 'Deuteronomy 4:24', 'is a consuming fire"'],
  ['Shvat_17', 'Exodus 14:27', 'toward morning to its strength (le\'eisano),"'],
  ['Shvat_19', 'I Chronicles 28:9', 'and serve Him with a whole heart,"'],
  ['Shvat_23', 'Proverbs 12:4', '"A woman of valor is the crown of her husband."'],
  ['Adar_I_1', 'Psalms 104:23', '"Man goes out to his work and to his labor until evening."'],
  ['Adar_I_8', 'Deuteronomy 11:19', '\'and you shall teach them to your children.\''],
  ['Adar_I_12', 'Proverbs 18:16', 'makes room for him and leads him before the great."'],
  ['Adar_I_15', 'Habakkuk 2:11', 'and a beam from the wood shall answer it."'],
  ['Adar_II_14', 'Esther 9:2', '(and no one stood up against them)'],
  ['Adar_II_14', 'Esther 9:29', '(this second letter of Purim)'],
  ['Adar_II_27', 'Leviticus 16:1', 'and they died.”'],
  ['Av_15', 'Zechariah 13:2', '"I will remove the spirit of impurity"'],
  ['Elul_12', 'Genesis 18:17', 'Shall I hide from Avraham."'],
  ['Elul_19', 'Proverbs 19:21', '"many thoughts in a man\'s heart."'],
  ['Tishrei_3', 'Deuteronomy 18:13', '(Be wholehearted with Havayeh your G\u2011d)'],
  ['Tishrei_3', 'Psalms 16:8', '(I have set Havayeh before me always)'],
  ['Tishrei_4', 'Nehemiah 9:8', '"You found his heart faithful before You."'],
  ['Tishrei_5', 'Psalms 16:8', '"I have set Havayeh before me always."'],
  ['Tishrei_11', 'Deuteronomy 4:7', 'whenever we call to Him."'],
  ['Tishrei_23', 'Proverbs 3:18', '"It is a tree of life to those who hold on to it"'],
  ['Tishrei_26', 'Psalms 119:89', 'Your word stands in the heavens"'],
  ['Tishrei_26', 'Leviticus 16:30', 'Ki Vayom Hazeh Yechaper'],
  ['Cheshvan_1', 'Genesis 12:9', 'going on and journeying toward the south."'],
  ['Cheshvan_19', 'Isaiah 40:26', '"and see Who created these."'],
  ['Cheshvan_20', 'Psalms 60:6', 'Nasata Lirei\u2019echa Nes Lehisnoses Mipnei Koshet Selah'],
];
// (the Hebrew as the app shows it: the bracketed expansions left out)
const heShown = t => String(t || '').replace(/\s*\[[^\]\n]*\]/g, '').replace(/ +([,.:;?!])/g, '$1');
out.hyq = {};
{
  const T = await loadTanach(), at = new Map(T.map(([r], i) => [r, i]));
  for (const [day, ref, en] of HY_QUOTES) {
    const shown = heShown(HY[day]?.he), toks = shown.split(/\s+/).filter(Boolean);
    const tw = toks.map(t => loose(heWords(t)));   // each word as loose spelling (a word can be two: "וכמ"ש")
    const verse = T[at.get(ref)]?.[1] || [], vs = ' ' + verse.join(' ') + ' ';
    // the longest run of the Hebrew's words, from a word's start to a word's end, that's in the verse
    let best = null;
    for (let a = 0; a < toks.length; a++) for (let b = a + 1; b <= toks.length; b++) {
      const ws = tw.slice(a, b).flat();
      if (!ws.length || !vs.includes(' ' + ws.join(' ') + ' ')) break;
      if (!best || ws.length > best.n) best = { a, b, n: ws.length, ws };
    }
    const why = !best || best.n < 4 ? 'fewer than 4 words of the verse'
      : T.some(([r, w]) => r !== ref && (' ' + w.join(' ') + ' ').includes(' ' + best.ws.join(' ') + ' ')) ? 'another verse has those words'
      : en && !String(HY[day].en).includes(en) ? 'the English words aren\'t there' : '';
    if (why) { report.push(`✗ HYQ ${day} ${ref}: ${why}`); continue; }
    const he = toks.slice(best.a, best.b).join(' ').replace(/[,.:;?!"'״׳)\-–]+$/, m => m.startsWith("'") && /ה$/.test(toks[best.b - 1].replace(/'.*/, '')) ? m.replace(/[^']+$/, '') : '');
    const hl = await heLabel(ref);
    report.push(`✓ HYQ ${day} ${ref} (${hl}) after "${he}"` + (en ? ` | en after ${en}` : ''));
    (out.hyq[day] = out.hyq[day] || []).push({ he, ref, hl, ...(en ? { en } : {}) });
  }
}

writeFileSync(path.join(ROOT, 'data/more-sources.json'), JSON.stringify(out));
const ok = report.filter(x => x.startsWith('✓')).length;
console.log(`${ok} of ${report.length} sources tappable`);
if (REPORT) writeFileSync(REPORT, report.join('\n'));
