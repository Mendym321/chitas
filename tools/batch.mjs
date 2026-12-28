/**
 * The daily guide batch's helper (see docs/guides-batch.md, the playbook).
 *
 *   node batch.mjs plan  [--from YYYY-MM-DD] [--days 14]   what's coming, and what still needs a guide
 *   node batch.mjs tanya "Likkutei Amarim 5|1|7" [--notes]  a Tanya portion's text, to write its guide; --notes adds
 *                                                           each segment's footnotes (the translator's, the Rebbe's) and linked sources
 *   node batch.mjs pieces "Likkutei Amarim 5|1|7"           a written portion's pieces, with word counts
 *   node batch.mjs rambam "Hiring 11" [--comm]              a Rambam chapter's text, to write its guide and splits;
 *                                                           --comm adds, under each halacha, what the commentaries say
 *                                                           (Steinsaltz, Maggid Mishneh, Kesef Mishneh, Lechem Mishneh, Raavad)
 *   node batch.mjs quizzes [--from YYYY-MM-DD] [--days 14]  each day's quizzes (passage + level, as the app asks for them), ✓ written / ✗ to write
 *   node batch.mjs quiz "<key>"                             a quiz's passage, exactly as the quiz server reads it, to write its questions
 *   node batch.mjs quiz-save "<key>" draft.json             checks drafted questions against the passage and saves the quiz in data/quizzes/
 *   node batch.mjs digest [--from YYYY-MM-DD] [--days 14]   everything written for those days, as readable Markdown for the owner to
 *                                                           review in the pull request (guides, reminder lines, quizzes with answers)
 *   node batch.mjs check [--from YYYY-MM-DD] [--days 14]    everything written for those days, against the real text
 *                        [--all-quizzes]                   (quizzes: only new or changed ones are re-checked, unless --all-quizzes)
 *   node batch.mjs hayom "Tevet_26"                         a Hayom Yom day: the original (Yiddish/Hebrew) and its English now
 *   node batch.mjs shm "N10"                                a Sefer HaMitzvos mitzvah: Ibn Tibbon's Hebrew (Warsaw 1883) and Nataf's
 *                                                           English, from Sefaria, to write our own text
 *   node batch.mjs shm-hebrew "N10"                         our Hebrew for a written mitzvah against the Warsaw text, word by word
 *
 * Run from tools/ with: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt
 * `check` exits 1 if anything written doesn't fit the text: then nothing goes live.
 */
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import vm from 'node:vm';
import { HDate } from '@hebcal/core';

const ROOT = new URL('..', import.meta.url);
const read = p => readFileSync(new URL(p, ROOT), 'utf8');
const json = p => JSON.parse(read(p));
const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name, def) => { const i = args.indexOf('--' + name); return i > 0 ? args[i + 1] : def; };
const nyToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const FROM = opt('from', addDays(nyToday(), 1)), DAYS = +opt('days', 14);
const dates = Array.from({ length: DAYS }, (_, i) => addDays(FROM, i));

const { tanyaPortion, tanyaYomiItem } = await import('../api/_lib/tanya-portion.js');
const { writtenKey } = await import('../api/_lib/tanya-written.js');
const { WRITTEN } = await import('../api/_lib/tanya-written-data.js');
const { fetchChapter, writtenBlocks } = await import('../api/_lib/tanya-guide.js');
const { writtenGuide } = await import('../api/_lib/tanya-written.js');
const { cleanTanyaHtml, isHagahahHtml, withoutNotes } = await import('../api/_lib/tanya-text.js');
const { hebrewStarts } = await import('../api/_lib/tanya-split.js');
const { cleanHe, enParagraphs } = await import('../api/_lib/rambam-paras.js');

// The Chumash day (parsha and aliyah), from the app's own code
const ctx = { console, Date, Math, JSON, Intl };
vm.createContext(ctx);
for (const f of ['js/chumash-data.js', 'js/chumash.js', 'js/sefer-hamitzvos-data.js', 'js/sefer-hamitzvos.js', 'js/rambam-words.js']) vm.runInContext(read(f), ctx);
// Outside Israel and in Israel (some weeks Israel learns the next parsha a
// week early): whatever either asks for that day is made ahead
const bothPlaces = f => { const out = []; for (const il of [false, true]) { vm.runInContext(`setChumashIsrael(${il})`, ctx); out.push(f()); } vm.runInContext('setChumashIsrael(false)', ctx); return out; };
const chumashKeys = iso => [...new Set(bothPlaces(() => { const d = vm.runInContext(`getChumashDay(new Date('${iso}T12:00:00'))`, ctx); return d ? d.parsha.split('-').map(p => p + ' ' + d.aliyah) : []; }).flat())];

// Hayom Yom: the day's entry key(s) in data/hayom-yom.json, as the app builds them (index.html, _hayomYomKeys)
const HY_MONTH = { Tishrei: 'Tishrei', Cheshvan: 'Cheshvan', Kislev: 'Kislev', Tevet: 'Tevet', "Sh'vat": 'Shvat', Shvat: 'Shvat', Nisan: 'Nissan',
  Iyyar: 'Iyyar', Sivan: 'Sivan', Tamuz: 'Tamuz', Av: 'Av', Elul: 'Elul', 'Adar I': 'Adar_I', 'Adar II': 'Adar_II' };
const hayomKeys = iso => {
  const h = new HDate(new Date(iso + 'T12:00:00')), m = h.getMonthName(), d = h.getDate();
  if (m === 'Elul' && d === 18) return ['Chai_18_Elul'];
  if (m === 'Adar') return ['Adar_I_' + d, 'Adar_II_' + d];
  return HY_MONTH[m] ? [HY_MONTH[m] + '_' + d] : [];
};
// Sefer HaMitzvos: the day's mitzvos (js/sefer-hamitzvos.js); days that aren't mitzvos (the introduction, the principles) have none
const shmDayOf = iso => vm.runInContext(`shmReading(new Date('${iso}T12:00:00'))`, ctx);
const shmIds = iso => shmDayOf(iso).items.map(i => i.id).filter(Boolean);
const SHM_HE = 'Sefer HaMitzvot, Warsaw 1883', SHM_NATAF = 'Sefaria Edition 2021, Translated by Rabbi Francis Nataf';
const sefariaJson = async url => {
  for (const wait of [0, 20000, 60000, 120000]) {
    if (wait) await new Promise(r => setTimeout(r, wait));
    const r = await fetch(url).catch(() => null);
    if (r?.ok) return r.json();
  }
  throw new Error('Sefaria kept refusing ' + url);
};
const flatText = x => typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(flatText) : [];
async function fetchShm(id) {
  const ref = 'Sefer HaMitzvot, ' + (id[0] === 'P' ? 'Positive' : 'Negative') + ' Commandments ' + id.slice(1);
  const d = await sefariaJson('https://www.sefaria.org/api/texts/' + encodeURIComponent(ref) + '?context=0&commentary=0&vhe=' + encodeURIComponent(SHM_HE) + '&ven=' + encodeURIComponent(SHM_NATAF));
  const he = flatText(d?.he || []).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return { ref, he: he.replace(/\s*\([^()]*\):?\s*$/, ''), source: (he.match(/\(([^()]*)\):?\s*$/) || [])[1] || '',
    en: d?.versionTitle === SHM_NATAF ? flatText(d.text || []).join(' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '' };
}
// Our Hebrew against the Warsaw text, word by word. Allowed without a note: punctuation, spacing, and an
// abbreviation written out (אע"פ → אף על פי, ר"ל → רוצה לומר, פ"ג → פרק ג), and a printer's gloss "(*…)" left out.
// Anything else is listed, and
// must be explained in the entry's "changes" (a misprint fixed, a gloss left out).
const heLetters = s => String(s).replace(/[\u0591-\u05C7]/g, '').replace(/[^\u05D0-\u05EA]/g, '');
const isAbbr = w => /["'״׳]/.test(w);
const subseq = (a, b) => { let i = 0; for (const ch of b) if (ch === a[i]) i++; return i === a.length; };
function shmHebrewDiffs(orig, ours) {
  const A = orig.split(/\s+/).filter(w => heLetters(w)), B = ours.split(/\s+/).filter(w => heLetters(w));
  const a = A.map(heLetters), b = B.map(heLetters), n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const diffs = []; let i = 0, j = 0, hi = 0, hj = 0;
  const flush = () => {
    const x = A.slice(hi, i), y = B.slice(hj, j);
    if (!x.length && !y.length) return;
    const xl = x.map(heLetters).join(''), yl = y.map(heLetters).join('');
    if (xl === yl) return;                                                         // spacing only
    if (!y.length && /^\(\*[^()]*\)[.:]?$/.test(x.join(' '))) return;             // a printer's gloss "(*…)", left out
    if (x.length && x.some(isAbbr) && yl[0] === xl[0] && subseq(xl, yl) && y.length <= xl.length + x.length) return;   // written out
    diffs.push(`«${x.join(' ') || '—'}» → «${y.join(' ') || '—'}»`);
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { flush(); i++; j++; hi = i; hj = j; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) j++;
    else i++;
  }
  flush();
  return diffs;
}

// Tanya: the book name in a written key ↔ Sefaria's address
const PARTS = { 'Likkutei Amarim': 'Tanya,_Part_I;_Likkutei_Amarim', 'Shaar HaYichud VehaEmunah': 'Tanya,_Part_II;_Shaar_HaYichud_VehaEmunah',
  'Iggeret HaTeshuvah': 'Tanya,_Part_III;_Iggeret_HaTeshuvah', 'Iggeret HaKodesh': 'Tanya,_Part_IV;_Iggeret_HaKodesh', 'Kuntres Acharon': 'Tanya,_Part_V;_Kuntres_Acharon' };
// The opening pages and Chinuch Katan ("…Likkutei_Amarim,_Approbation.3") have their own built-in reader
const builtIn = p => p && /;_[^.]*,_/.test(p.chapterSlug) ? null : p;
const keyToSlug = key => { const m = key.split('|')[0].match(/^(.*) (\d+)$/); return PARTS[m[1]] + '.' + m[2]; };

// Rambam: the day's chapters on each track, from Hebcal (the app's own source)
const OPENING = /^(Transmission of the Oral Law|Positive Mitzvot|Negative Mitzvot|Overview of Mishneh Torah Contents)$/;
async function rambamDays() {
  const r = await fetch(`https://www.hebcal.com/hebcal?v=1&cfg=json&dr3=on&dr1=on&start=${dates[0]}&end=${dates.at(-1)}`).then(r => r.json());
  const out = {};
  for (const it of r.items || []) {
    const track = it.category === 'dailyRambam3' ? '3' : it.category === 'dailyRambam1' ? '1' : null;
    if (!track) continue;
    const chapters = [];
    for (const part of it.title.split(/(?<=\d), /)) {
      const m = part.match(/^(.+?) (\d+)(?::\d+)?(?:-(\d+)(?::\d+)?)?$/);
      if (!m || OPENING.test(m[1])) continue;   // the opening pieces have their own reader
      // Hebcal spells one book differently from Sefaria, whose names the app shows and files guides under
      const book = m[1].replace(/ within their Jurisdiction$/, ' within Their Jurisdiction');
      for (let c = +m[2]; c <= +(m[3] || m[2]); c++) chapters.push(book + ' ' + c);
    }
    (out[it.date] ||= {})[track] = chapters;
  }
  return out;
}

// A halacha's English as the reader shows it: the translator's notes (a marker and its <i class="footnote">,
// which can hold more <i>) left out, his [brackets] dropped, no tags
function rambamShownEn(html) {
  let s = String(html || '').replace(/<sup[^>]*>[\s\S]*?<\/sup>/g, ''), out = '', i = 0;
  while (i < s.length) {
    const at = s.indexOf('<i class="footnote"', i);
    if (at < 0) { out += s.slice(i); break; }
    out += s.slice(i, at);
    let depth = 0, j = at;
    for (; j < s.length; j++) {
      if (s.startsWith('<i', j) && /[\s>]/.test(s[j + 2])) depth++;
      else if (s.startsWith('</i>', j) && --depth === 0) { j += 4; break; }
    }
    i = j;
  }
  return out.replace(/<[^>]+>/g, '').replace(/[\[\]]/g, '');
}
async function fetchRambam(title) {
  const ref = 'Mishneh Torah, ' + title, enc = encodeURIComponent(ref);
  const V = 'english|Mishneh Torah, trans. by Eliyahu Touger. Jerusalem, Moznaim Pub. c1986-c2007';
  const flat = x => typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(flat) : [];
  // Sefaria sometimes answers a burst of requests with an error page: wait and ask again
  const json = async url => {
    for (let tries = 0; ; tries++) {
      try { return await fetch(url).then(r => r.json()); }
      catch (e) { if (tries >= 4) throw e; await new Promise(r => setTimeout(r, 15000 * (tries + 1))); }
    }
  };
  const [en, he] = await Promise.all([
    json(`https://www.sefaria.org/api/v3/texts/${enc}?version=${encodeURIComponent(V)}&fill_in_missing_segments=1`),
    json(`https://www.sefaria.org/api/texts/${enc}?context=0&commentary=0&lang=he`),
  ]);
  return { en: flat(en?.versions?.[0]?.text || []), he: flat(he?.he || []).map(cleanHe) };
}
// Quizzes: the passages the app asks /api/quiz about, worked out the way the app does (index.html,
// _quizPassage), so a quiz written ahead has the very key the app's request will have
const { validateQuizRequest, checkQuestions, LEVELS } = await import('../api/_lib/quiz-core.js');
const { fetchPassage, MAX_CHARS } = await import('../api/_lib/quiz-passage.js');
const { writtenQuiz, writtenQuizId, WRITTEN_QUIZ_DIR } = await import('../api/_lib/quiz-written.js');
// One list of refs for each place whose Chumash that day differs (usually one)
const chumashRefSets = iso => [...new Set(bothPlaces(() => vm.runInContext(`getChumashAliyaRef(new Date('${iso}T12:00:00'))`, ctx) || ''))].map(r => r.split('|').filter(Boolean)).filter(r => r.length);
// Rambam refs as the app's reader builds them from Hebcal (_loadRambamNative): note Hebcal's own
// spelling ("within their Jurisdiction"), which the app keeps in the ref, so the key keeps it too
async function rambamRefDays() {
  const r = await fetch(`https://www.hebcal.com/hebcal?v=1&cfg=json&dps=on&dr3=on&dr1=on&d=on&start=${dates[0]}&end=${dates.at(-1)}&lg=s`).then(r => r.json());
  const toRef = url => { const c = decodeURIComponent(url.split('sefaria.org/').pop().split('?')[0]).replace(/_/g, ' '); const m = c.match(/^(.*?)\.(\d[\d.\-]*)$/); return m ? m[1] + ' ' + m[2].replace(/\./g, ':') : c; };
  const expand = ref => { const m = ref.match(/^(.+?)\s+(\d+)-(\d+)$/); return m ? Array.from({ length: +m[3] - +m[2] + 1 }, (_, i) => m[1] + ' ' + (+m[2] + i)) : [ref]; };
  const out = {};
  for (const it of r.items || []) {
    const track = it.category === 'dailyRambam3' ? '3' : it.category === 'dailyRambam1' ? '1' : null;
    if (!track) continue;
    let refs = [];
    if (it.refs?.length) refs = it.refs;
    else if (it.memo?.includes('sefaria.org/')) refs = (it.memo.match(/https:\/\/www\.sefaria\.org\/[^\s]+/g) || []).map(toRef).flatMap(expand);
    else if (it.link?.includes('sefaria.org/')) refs = expand(toRef(it.link));
    else if (it.title) refs = expand('Mishneh Torah, ' + it.title);
    refs = [...new Set(refs)];
    // the opening pieces (introduction, mitzvos, contents) get no Review in the app
    if (refs.some(x => OPENING.test(x.replace(/^Mishneh Torah, /, '').replace(/ [\d:\-]+$/, '')))) continue;
    (out[it.date] ||= {})[track] = refs.slice(0, 3);
  }
  return out;
}
// Every quiz the app can ask for on these days: { iso, key, body }
async function quizDays() {
  const rr = await rambamRefDays(), out = [];
  for (const iso of dates) {
    const bodies = [];
    for (const ch of chumashRefSets(iso)) bodies.push({ section: 'chumash', refs: ch });
    for (const t of ['3', '1']) if (rr[iso]?.[t]?.length) bodies.push({ section: 'rambam', refs: rr[iso][t] });
    const p = builtIn(await tanyaPortion(iso));
    if (p) bodies.push({ section: 'tanya', tanya: { chapterSlug: p.chapterSlug, startVerse: p.startVerse, endVerse: p.endVerse ?? null } });
    for (const b of bodies) for (const level of ['quick', 'deep']) {
      const q = validateQuizRequest({ ...b, level });
      if (!q.error) out.push({ iso, key: q.key, body: { ...b, level } });
    }
  }
  return out;
}
const bodyFromKey = key => {
  const [section, ...rest] = key.split('|'), level = rest.pop();
  if (section === 'tanya') { const [from, to] = rest[1].split('-'); return { section, level, tanya: { chapterSlug: rest[0], startVerse: +from, endVerse: to === 'end' ? null : +to } }; }
  return { section, level, refs: rest };
};
const noVowels = s => String(s).replace(/[֑-ֽֿ-ׇ]/g, '').normalize('NFKD').replace(/[֑-ׇ]/g, '');
const words = s => String(s || '').split(/\s+/).filter(Boolean).length;
// The words that carry meaning (for "does this note only repeat the text?"): 4+ letters, not the little ones
const STOP = new Set('that this with from they their have will would been were when then than them into only also does over such some what which there these those your just like before after other while because since being where about upon each even more most much many very same'.split(' '));
const contentWords = s => (String(s || '').toLowerCase().replace(/<[^>]+>/g, ' ').match(/[a-z']+/g) || []).filter(w => w.length > 3 && !STOP.has(w));
// Rambam notes are written question first from this day on (earlier days are upgraded ahead of time)
const QUESTION_FIRST_FROM = '2027-01-08';

if (cmd === 'plan') {
  const rambamAi = json('data/guides/rambam-ai.json'), chumash = json('data/guides/chumash.json');
  const rd = await rambamDays();
  const todo = { tanya: [], rambam: new Set(), chumash: [], hayom: [], shm: [] };
  const hy = json('data/hayom-yom.json'), shm = json('data/sefer-hamitzvos.json');
  for (const iso of dates) {
    const p = builtIn(await tanyaPortion(iso));
    let tanya;
    if (p) { const key = writtenKey(p.chapterSlug, p.startVerse, p.endVerse); tanya = key + (WRITTEN[key] ? (WRITTEN[key].flow === 'bridges' ? '  ✓ written' : '  (old style)') : '  ✗ to write'); if (!WRITTEN[key] || WRITTEN[key].flow !== 'bridges') todo.tanya.push(key); }
    else tanya = ((await tanyaYomiItem(iso))?.url || 'none') + '  (built-in: not chapters)';
    const ch = chumashKeys(iso).map(k => k + (chumash[k] ? ' ✓' : ' ✗'));
    chumashKeys(iso).filter(k => !chumash[k]).forEach(k => todo.chumash.push(k));
    const rm = ['3', '1'].map(t => (rd[iso]?.[t] || []).map(c => { if (!rambamAi[c]) todo.rambam.add(c); return c + (rambamAi[c] ? ' ✓' : ' ✗'); }).join(', '));
    const hk = hayomKeys(iso).map(k => { if (!hy[k]?.checked) todo.hayom.push(k); return k + (hy[k]?.checked ? ' ✓' : ' ✗'); });
    const sd = shmDayOf(iso), ids = shmIds(iso);
    ids.filter(id => !shm[id]).forEach(id => todo.shm.push(id));
    const sm = ids.length ? 'day ' + sd.day + ': ' + ids.map(id => id + (shm[id] ? ' ✓' : ' ✗')).join(', ') : 'day ' + sd.day + ' (' + sd.items.map(x => x.en).join(', ') + ': built-in)';
    console.log(`${iso}\n  Tanya:   ${tanya}\n  Rambam:  3 chapters: ${rm[0] || '(built-in)'}\n           1 chapter:  ${rm[1] || '(built-in)'}\n  Chumash: ${ch.join(', ') || '(none)'}\n  Hayom Yom: ${hk.join(', ')}\n  Sefer HaMitzvos: ${sm}`);
  }
  console.log('\nTO WRITE\n  Tanya:   ' + (todo.tanya.join('  ·  ') || 'nothing') + '\n  Rambam:  ' + ([...todo.rambam].join('  ·  ') || 'nothing') + '\n  Chumash: ' + ([...new Set(todo.chumash)].join('  ·  ') || 'nothing')
    + '\n  Hayom Yom: ' + ([...new Set(todo.hayom)].join('  ·  ') || 'nothing') + '\n  Sefer HaMitzvos: ' + ([...new Set(todo.shm)].join('  ·  ') || 'nothing'));
} else if (cmd === 'tanya') {
  const key = args[1], [, from, to] = key.split('|');
  const c = await fetchChapter(keyToSlug(key));
  const end = to === 'end' ? c.allHe.length : +to;
  console.log(key, '·', end - from + 1, 'segments (of', c.allHe.length + ')');
  // --notes: under each segment, the translation's footnotes (many are the Rebbe's) and the sources
  // Sefaria links it to: a bridge's explanation must come from these, the Tanya itself, or Lessons in Tanya
  const withNotes = args.includes('--notes');
  const links = {};
  if (withNotes) {
    const ref = keyToSlug(key).replace(/_/g, ' ').replace(/\.(\d+)$/, ' $1');
    const ls = await fetch('https://www.sefaria.org/api/links/' + encodeURIComponent(ref) + '?with_text=0').then(r => r.json()).catch(() => []);
    for (const l of Array.isArray(ls) ? ls : []) {
      const n = +((l.anchorRef || '').match(/:(\d+)$/) || [])[1];
      if (n && l.category !== 'Chasidut') (links[n] ||= new Set()).add(l.ref);
    }
  }
  for (let i = +from - 1; i < end; i++) {
    console.log('\n[' + (i + 1) + ']' + (isHagahahHtml(c.allHe[i], c.allEn[i]) ? ' (GLOSS: no bridge on it)' : ''));
    console.log('HE: ' + noVowels(cleanTanyaHtml(c.allHe[i])));
    const notes = [];
    console.log('EN: ' + withoutNotes(cleanTanyaHtml(c.allEn[i], notes)));
    if (withNotes) {
      notes.forEach((n, k) => console.log('  note ' + (k + 1) + ': ' + String(n).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()));
      if (links[i + 1]) console.log('  sources: ' + [...links[i + 1]].join(' · '));
    }
  }
} else if (cmd === 'pieces') {
  // A written portion as the reader shows it: each piece's English word count (>> over 15), and the bridges
  const key = args[1], [, from, to] = key.split('|'), slug = keyToSlug(key);
  const c = await fetchChapter(slug);
  const s = +from - 1, e = to === 'end' ? c.allHe.length : +to;
  const he = c.allHe.slice(s, e), en = c.allEn.slice(s, e);
  const blocks = writtenBlocks(writtenGuide(slug, +from, to === 'end' ? null : +to), he.map(x => cleanTanyaHtml(x)), en.map(x => cleanTanyaHtml(x, [])), he.map((x, i) => isHagahahHtml(x, en[i])), +from);
  if (!blocks) { console.log(key + ': no written entry, or a cut not in the text'); process.exit(1); }
  for (const b of blocks) {
    if (b.heading) console.log('   [bridge] ' + b.heading);
    const t = withoutNotes(String(b.en || '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t) console.log((words(t) > 15 ? '>> ' : '   ') + String(words(t)).padStart(2) + ' | ' + t);
  }
} else if (cmd === 'rambam') {
  const { en, he } = await fetchRambam(args[1]);
  // The commentaries printed with the Rambam, by halacha: a note's reason must come from the
  // Rambam himself or from one of these (cited), never from the writer's own guess
  const comm = {};
  if (args.includes('--comm')) {
    const COMM = ['Steinsaltz', 'Maggid Mishneh', 'Kessef Mishneh', 'Lechem Mishneh', "Hasagot HaRa'avad"];
    const links = await fetch('https://www.sefaria.org/api/links/' + encodeURIComponent('Mishneh Torah, ' + args[1]) + '?with_text=1').then(r => r.json()).catch(() => []);
    const flat = x => (Array.isArray(x) ? x.flat(9).join(' ') : String(x || '')).replace(/<[^>]+>/g, '').replace(/[\u0591-\u05C7]/g, '').replace(/\s+/g, ' ').trim();
    for (const l of Array.isArray(links) ? links : []) {
      const who = l.collectiveTitle?.en, h = +((l.anchorRef || '').match(/:(\d+)/) || [])[1];
      if (!COMM.includes(who) || !h) continue;
      const t = flat(l.he);
      // with its own ref, to cite as a note's source: "Steinsaltz on Mishneh Torah, Hiring 11:6:2" (that one comment)
      if (t) (comm[h] ||= []).push([COMM.indexOf(who) * 1000 + (+((l.ref || '').match(/:(\d+)$/) || [])[1] || 0), who.replace('Kessef', 'Kesef').replace("Hasagot HaRa'avad", 'Raavad'), t, l.ref]);
    }
  }
  console.log(args[1], '·', en.length, 'halachos');
  en.forEach((e, i) => {
    const paras = enParagraphs(e);
    console.log('\n[halacha ' + (i + 1) + ']' + (paras.length > 1 ? ' ' + paras.length + ' English paragraphs: splits needed for 2..' + paras.length : ''));
    console.log('HE: ' + noVowels(he[i] || ''));
    paras.forEach((p, k) => console.log('EN ' + (k + 1) + ': ' + p));
    (comm[i + 1] || []).sort((a, b) => a[0] - b[0]).forEach(([, who, t, ref]) => console.log('  ' + who + ' [' + ref + ']: ' + t));
  });
} else if (cmd === 'quizzes') {
  const all = await quizDays();
  let todo = 0;
  for (const iso of dates) {
    console.log(iso);
    for (const x of all.filter(x => x.iso === iso)) { const ok = !!writtenQuiz(x.key); if (!ok) todo++; console.log('  ' + (ok ? '✓' : '✗') + ' ' + x.key); }
  }
  console.log(`\n${todo} quizzes to write`);
} else if (cmd === 'quiz') {
  const q = validateQuizRequest(bodyFromKey(args[1]));
  if (q.error) { console.log(args[1] + ': ' + q.error); process.exit(1); }
  const p = await fetchPassage(q), text = p.text.slice(0, MAX_CHARS);
  console.log(`${q.key} · ${p.label} · ${LEVELS[q.level].label}: write ${LEVELS[q.level].count + 1} questions (${LEVELS[q.level].count} are kept)${p.text.length > MAX_CHARS ? ' · passage cut at ' + MAX_CHARS + ' characters, as the server cuts it' : ''}\n`);
  console.log(text);
} else if (cmd === 'quiz-save') {
  const q = validateQuizRequest(bodyFromKey(args[1]));
  if (q.error) { console.log(args[1] + ': ' + q.error); process.exit(1); }
  const draft = JSON.parse(readFileSync(args[2], 'utf8'));
  const raw = Array.isArray(draft) ? draft : draft.questions;
  const p = await fetchPassage(q), text = p.text.slice(0, MAX_CHARS);
  // The same checks the server runs on the AI's quizzes: four different options, the answer not given
  // away by its length, and the quote really in the passage. Each dropped question is named.
  for (const r of raw || []) if (!checkQuestions([r], text, q.level).length) console.log('  ✗ dropped: ' + r?.question + '  (check its quote is copied exactly, its 4 options differ, and the answer isn\'t the longest by far)');
  const questions = checkQuestions(raw, text, q.level);
  if (questions.length < LEVELS[q.level].count) { console.log(`${q.key}: only ${questions.length} of ${LEVELS[q.level].count} questions passed: fix and save again`); process.exit(1); }
  const { writeFileSync, mkdirSync } = await import('node:fs');
  mkdirSync(WRITTEN_QUIZ_DIR, { recursive: true });
  writeFileSync(new URL(writtenQuizId(q.key) + '.json', WRITTEN_QUIZ_DIR), JSON.stringify({ key: q.key, questions, writtenAt: new Date().toISOString().slice(0, 10) }, null, 1) + '\n');
  console.log(`✓ ${q.key}: ${questions.length} questions saved (data/quizzes/${writtenQuizId(q.key)}.json)`);
} else if (cmd === 'hayom') {
  const key = args[1], e = json('data/hayom-yom.json')[key];
  if (!e) { console.log(key + ': no such day in data/hayom-yom.json'); process.exit(1); }
  const paras = t => String(t || '').split(/\n\s*\n/).filter(x => x.trim());
  console.log(`${key} · ${paras(e.he).length} paragraph(s) · ${e.checked ? 'written and checked' : 'old English (to rewrite)'}\n`);
  paras(e.he).forEach((x, i) => console.log(`[${i + 1}] HE: ${x}\n`));
  paras(e.en).forEach((x, i) => console.log(`[${i + 1}] EN now: ${x}\n`));
} else if (cmd === 'shm') {
  const id = args[1], t = await fetchShm(id), own = json('data/sefer-hamitzvos.json')[id];
  console.log(`${id} · ${t.ref}${own ? ' · already written' : ''}\n\nHEBREW (Warsaw 1883), by sentence:`);
  t.he.replace(/([.:])\s+/g, '$1\u0001').split('\u0001').forEach((x, i) => console.log(`  ${i + 1}. ${x}`));
  console.log(`\nSource note (left out): ${t.source || 'none'}\n\nNATAF (a backstop to compare with, never to copy):\n${t.en || '(none)'}`);
} else if (cmd === 'shm-hebrew') {
  const id = args[1], own = json('data/sefer-hamitzvos.json')[id];
  if (!own) { console.log(id + ': not written'); process.exit(1); }
  const d = shmHebrewDiffs((await fetchShm(id)).he, own.he.join(' '));
  console.log(d.length ? d.join('\n') : 'Same as the Warsaw text (apart from punctuation and abbreviations written out)');
  if (own.changes) console.log('\nchanges:\n' + own.changes.join('\n'));
} else if (cmd === 'digest') {
  const rambamAi = json('data/guides/rambam-ai.json'), chumash = json('data/guides/chumash.json'), rem = json('data/guides/reminders.json');
  const hy = json('data/hayom-yom.json'), shm = json('data/sefer-hamitzvos.json');
  const rd = await rambamDays(), qd = await quizDays();
  const src = t => String(t || '').replace(/\s*\{\{src:([^|}]*)\|?[^}]*\}\}\s*$/, (_, l) => ' _(source: ' + l + ')_');
  const out = [], seen = new Set();
  const quiz = x => {
    const w = writtenQuiz(x.key);
    if (!w) return `- ${x.body.level === 'quick' ? 'Quick review' : 'Deep dive'}: _not written (the app's AI will write it)_`;
    return `<details><summary>${x.body.level === 'quick' ? 'Quick review' : 'Deep dive'} · ${w.length} questions</summary>\n\n` + w.map((q, i) => `${i + 1}. **${q.q}**\n` + q.options.map((o, k) => `   - ${k === q.answer ? '✅ **' + o + '**' : o}`).join('\n') + `\n\n   _${q.explanation}_`).join('\n\n') + '\n\n</details>';
  };
  for (const iso of dates) {
    out.push(`## ${new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })}`);
    const day = qd.filter(x => x.iso === iso);
    // Chumash
    for (const k of chumashKeys(iso)) out.push(`### Chumash · ${k}\n${chumash[k] || '_no line_'}\n\n🔔 ${rem.chumash?.[k] || '_no reminder line_'}`);
    day.filter(x => x.body.section === 'chumash').forEach(x => out.push(quiz(x)));
    // Tanya
    const p = builtIn(await tanyaPortion(iso));
    if (p) {
      const key = writtenKey(p.chapterSlug, p.startVerse, p.endVerse), w = WRITTEN[key];
      out.push(`### Tanya · ${key.replace(/\|/g, ' · ').replace(/ · (\d+) · /, ' · $1 to ')}`);
      if (!w || w.flow !== 'bridges') out.push('_not written (the app\'s AI will write it)_');
      else {
        out.push(`**${w.intro ? 'Opening' : 'So far'}:** ${w.intro || w.recap}`);
        const items = [];
        for (const [bridge, cuts, title] of w.segs || []) {
          if (bridge) items.push('- 💬 ' + src(bridge));
          if (title) items.push('- **' + title + '**');
          for (const c of cuts || []) { if (c[2]) items.push('- 💬 ' + src(c[2])); if (c[3]) items.push('- **' + c[3] + '**'); }
        }
        if (items.length) out.push('Titles (**bold**) and bridges (💬), in reading order:\n' + items.join('\n'));
        out.push(`**Summary:** ${w.summary}`);
      }
      out.push(`🔔 ${rem.tanya?.[key] || '_no reminder line_'}`);
      day.filter(x => x.body.section === 'tanya').forEach(x => out.push(quiz(x)));
    }
    // Rambam, each track
    for (const [t, name] of [['3', '3 chapters'], ['1', '1 chapter']]) {
      const chs = rd[iso]?.[t] || [];
      if (!chs.length) continue;
      out.push(`### Rambam (${name}) · ${chs.join(', ')}`);
      for (const c of chs) {
        const g = rambamAi[c];
        if (seen.has(c)) { out.push(`**${c}**: _shown above_`); continue; }
        seen.add(c);
        if (!g) { out.push(`**${c}**: _not written (the app's AI will write it)_`); continue; }
        const notes = Object.entries(g.notes || {}).map(([h, n]) => `- ${h}: ${n.q ? '**' + n.q + '** ' : ''}${[n.term, n.text].filter(Boolean).join(' · ')}${n.on ? ' _(on "' + n.on.en + '")_' : ''}${n.src ? ' _(source: ' + n.src + ')_' : ''}`);
        out.push(`<details><summary><b>${c}</b>: ${g.about || ''}</summary>\n\n**Headings:** ${(g.heads || []).map(([h, x]) => h + '. ' + x).join(' · ')}\n\n${notes.length ? '**Notes:**\n' + notes.join('\n') + '\n\n' : ''}**Takeaways:** ${(g.takeaways || []).join(' · ')}${g.examples ? '\n\n_(includes a worked example table)_' : ''}\n\n</details>`);
      }
      out.push(`🔔 ${rem.rambam?.[chs[0]] || '_no reminder line_'}`);
      day.filter(x => x.body.section === 'rambam' && x.body.refs.length === chs.length).forEach(x => out.push(quiz(x)));
    }
    // Hayom Yom and Sefer HaMitzvos: our own English
    for (const k of hayomKeys(iso)) {
      const e = hy[k];
      out.push(`### Hayom Yom · ${k.replace('_', ' ')}\n` + (e?.checked ? e.en.split(/\n\s*\n/).map(x => '> ' + x.trim()).join('\n>\n') : '_not rewritten yet (the old English shows)_'));
    }
    const ids = shmIds(iso);
    if (ids.length) {
      const own = ids.map(id => shm[id] ? `<details><summary><b>${id}</b> · ${shm[id].name}</summary>\n\n**Summary:** ${shm[id].digest}\n\n_${shm[id].verse}_ · ${shm[id].where}\n\n${shm[id].en.map(x => '> ' + x).join('\n>\n')}${shm[id].changes ? '\n\n**Hebrew changes:** ' + shm[id].changes.join(' · ') : ''}\n\n</details>` : `**${id}**: _not written (Nataf's English shows)_`);
      out.push(`### Sefer HaMitzvos · day ${shmDayOf(iso).day}\n` + own.join('\n\n'));
    }
  }
  console.log(out.join('\n\n'));
} else if (cmd === 'check') {
  let errors = 0, warnings = 0;
  const err = m => { errors++; console.log('  ✗ ' + m); };
  const warn = m => { warnings++; console.log('  ! ' + m); };
  let rambamAi, chumash;
  try { rambamAi = json('data/guides/rambam-ai.json'); chumash = json('data/guides/chumash.json'); json('data/guides/rambam.json'); json('data/guides/rambam-heads.json'); }
  catch (e) { err('a guide file is not valid JSON: ' + e.message); }
  const tanyaSrcs = [];   // [where, label, ref] of each bridge's source, checked after the Tanya
  // Tanya: every written bridges entry for these days fits its text
  console.log('Tanya');
  for (const iso of dates) {
    const p = builtIn(await tanyaPortion(iso));
    if (!p) continue;
    const key = writtenKey(p.chapterSlug, p.startVerse, p.endVerse), w = WRITTEN[key];
    if (!w) { warn(`${iso} ${key}: no written guide (the server's AI will write one)`); continue; }
    if (w.flow !== 'bridges') continue;
    const c = await fetchChapter(p.chapterSlug);
    const s = p.startVerse - 1, e = p.endVerse ?? c.allHe.length;
    const he = c.allHe.slice(s, e), en = c.allEn.slice(s, e);
    const blocks = writtenBlocks(writtenGuide(p.chapterSlug, p.startVerse, p.endVerse), he.map(x => cleanTanyaHtml(x)), en.map(x => cleanTanyaHtml(x, [])), he.map((x, i) => isHagahahHtml(x, en[i])), p.startVerse);
    if (!blocks) { err(`${iso} ${key}: a segment or cut isn't in the text`); continue; }
    const bridges = blocks.filter(b => b.heading);
    // No bridge on the day's first piece: the opening box (intro or recap) already says where we are
    if (w.segs?.[0]?.[0]) warn(`${iso} ${key}: a bridge on the first piece repeats the opening box`);
    const noSrc = t => String(t || '').replace(/\s*\{\{src:[^}]*\}\}\s*$/, '');   // a bridge's source marker isn't part of its words
    if (bridges.some(b => words(noSrc(b.heading)) > 30)) warn(`${iso} ${key}: a bridge over 30 words`);
    bridges.forEach(b => { const m = String(b.heading).match(/\{\{src:([^|}]+)\|([^}]*)\}\}\s*$/); if (m && m[2].trim()) tanyaSrcs.push([iso + ' ' + key, m[1], m[2]]); });
    if (bridges.length > 5) warn(`${iso} ${key}: ${bridges.length} bridges (only where a reader needs one; usually 1 to 3)`);
    const titles = blocks.filter(b => b.title);
    if (!titles.length) warn(`${iso} ${key}: no titles (usually 3 to 6)`);
    titles.filter(b => words(b.title) < 3 || words(b.title) > 7).forEach(b => warn(`${iso} ${key}: the title "${b.title}" (3 to 7 words that say something, not a label)`));
    if (!w.summary || !(w.intro || w.recap)) err(`${iso} ${key}: needs an intro (chapter start) or recap, and a summary`);
    // Over 28 words (the app's own "too long on a phone", LONG_PIECE in tanya-guide.js) stops the batch;
    // 23 to 28 is only a warning
    const tooLong = blocks.filter(b => words(withoutNotes(b.en)) > 28);
    tooLong.forEach(b => err(`${iso} ${key}: a piece of ${words(withoutNotes(b.en))} words, over 28 ("${withoutNotes(b.en).split(/\s+/).slice(0, 6).join(' ')}…"): cut it at a break both languages share`));
    const long = blocks.filter(b => words(withoutNotes(b.en)) > 22).length - tooLong.length;
    if (long) warn(`${iso} ${key}: ${long} pieces of 23 to 28 words: cut them at a break both languages share`);
    console.log(`  ✓ ${iso} ${key}: ${blocks.length} pieces, ${bridges.length} bridges, ${titles.length} titles`);
  }
  const refOk = new Set();   // sources already opened in this run
  // A source opens in the app's bubble, which shows its first 12 lines: so it points at the lines it
  // means ("Likkutei Amarim 3:3"), not a whole chapter
  const tooWide = (r, what, ref = '') => {
    const lines = [r.versions[0]?.text].flat(Infinity).filter(Boolean).length;
    if (lines > 12) warn(`${what} is ${lines} lines: point it at the lines it means (the bubble shows 12)`);
    // A commentary on the Rambam (Steinsaltz, Maggid Mishneh) is a list of comments on each halacha: point at the comment ("…3:2:4")
    else if (lines > 1 && / on Mishneh Torah, .+ \d+:\d+$/.test(ref)) warn(`${what} is the whole halacha's ${lines} comments: point it at the comment that says it ("…:n", the number --comm shows)`);
  };
  // A bridge's Sefaria source must open (a chabad.org link is checked by the writer, by reading it)
  for (const [where, label, ref] of tanyaSrcs) {
    if (/^https:\/\//.test(ref)) { if (!/^https:\/\/www\.chabad\.org\//.test(ref)) warn(`${where}: the source "${label}" links outside Sefaria and chabad.org`); continue; }
    let ok = false;
    for (const wait of [400, 3000, 8000]) {
      await new Promise(res => setTimeout(res, wait));
      const r = await fetch('https://www.sefaria.org/api/v3/texts/' + encodeURIComponent(ref)).then(r => r.json()).catch(() => null);
      if (r && !r.error && r.versions?.length) { ok = true; tooWide(r, `${where}: the bridge source "${ref}"`); break; }
    }
    if (!ok) err(`${where}: the bridge source "${ref}" doesn't open on Sefaria`);
  }
  // Rambam: every written entry's splits are found in the Hebrew, notes and headings on real halachos
  console.log('Rambam');
  const rd = await rambamDays();
  const titles = [...new Set(dates.flatMap(iso => [...(rd[iso]?.['3'] || []), ...(rd[iso]?.['1'] || [])]))];
  const dayOf = {};   // the first day in this run each chapter is learned
  for (const iso of dates) for (const t of [...(rd[iso]?.['3'] || []), ...(rd[iso]?.['1'] || [])]) dayOf[t] = dayOf[t] || iso;
  for (const t of titles) {
    const g = rambamAi?.[t];
    if (!g) { warn(`${t}: no written guide (the server's AI will write one)`); continue; }
    const { en, he } = await fetchRambam(t);
    const n = en.length;
    let bad = 0;
    for (const [h, starts] of Object.entries(g.splits || {})) {
      const i = +h - 1, paras = enParagraphs(en[i] || '');
      if (!he[i] || paras.length < 2) { err(`${t} ${h}: splits for a halacha without English paragraphs`); bad++; continue; }
      if (starts.length !== paras.length - 1) { err(`${t} ${h}: ${starts.length} starts for ${paras.length} English paragraphs (need ${paras.length - 1})`); bad++; continue; }
      const found = hebrewStarts(he[i], starts);
      found.forEach((at, k) => { if (at < 0 && starts[k]) { err(`${t} ${h}: start "${starts[k]}" (paragraph ${k + 2}) isn't in the Hebrew`); bad++; } });
    }
    // A note on a halacha ("4") or on one of its parts ("4.2", the part's number among its English paragraphs)
    for (const h of Object.keys(g.notes || {})) {
      const [hal, part] = h.split('.').map(Number);
      if (!(hal >= 1 && hal <= n)) { err(`${t}: a note on halacha ${h}, of ${n}`); bad++; continue; }
      const parts = (g.splits?.[hal] || []).length + 1;
      if (part !== undefined && !(part >= 1 && part <= parts)) { err(`${t}: a note on part ${h}, but halacha ${hal} has ${parts} part${parts > 1 ? 's' : ''}`); bad++; }
    }
    // A word note's words must be in its halacha as the app shows it (see js/rambam-words.js): the English
    // without the translator's notes and [brackets], the Hebrew. A word not found stays in the note's box
    for (const [h, x] of Object.entries(g.notes || {})) {
      if (x.at === undefined) continue;
      if (!x.term || !Array.isArray(x.at) || !x.at.length) { err(`${t} ${h}: "at" needs a "term" and a list of the words it explains`); bad++; continue; }
      const i = +h.split('.')[0] - 1, shownEn = rambamShownEn(en[i]);
      x.at.forEach((a, k) => {
        if (x.at.length > 1 && !a.term) { err(`${t} ${h}: "at" ${k + 1}: a note on several words gives each its own "term"`); bad++; }
        if (a.en && !ctx._rbMark(shownEn, a.en, false, 0)) { err(`${t} ${h}: "${a.en}" isn't in the English of halacha ${i + 1} (exact words, as shown)`); bad++; }
        if (a.he && !ctx._rbMark(he[i] || '', a.he, true, 0)) { err(`${t} ${h}: "${a.he}" isn't in the Hebrew of halacha ${i + 1}`); bad++; }
      });
    }
    // An explanation on its words (`on`), opened by a tap: its words must be in that halacha too, and it
    // names the reader's question it answers (`q`, the pop-up's label)
    for (const [h, x] of Object.entries(g.notes || {})) {
      if (x.on === undefined) continue;
      if (!x.text || !x.q || typeof x.on !== 'object') { err(`${t} ${h}: "on" needs a "text" and a "q" (the reader's question it answers)`); bad++; continue; }
      const i = +h.split('.')[0] - 1, shownEn = rambamShownEn(en[i]);
      if (x.on.en && !ctx._rbMark(shownEn, x.on.en, false, 0)) { err(`${t} ${h}: "${x.on.en}" isn't in the English of halacha ${i + 1} (exact words, as shown)`); bad++; }
      if (x.on.he && !ctx._rbMark(he[i] || '', x.on.he, true, 0)) { err(`${t} ${h}: "${x.on.he}" isn't in the Hebrew of halacha ${i + 1}`); bad++; }
      if (!x.on.en || !x.on.he) { err(`${t} ${h}: "on" gives the words in both languages`); bad++; }
    }
    // Question first (docs/guides-batch.md section 3): every explanation names the reader's question it answers.
    // Days from QUESTION_FIRST_FROM must; days written before it are upgraded ahead of time (a warning until then)
    for (const [h, x] of Object.entries(g.notes || {})) {
      if (!x.text) continue;
      if (!x.q) {
        if ((dayOf[t] || '') >= QUESTION_FIRST_FROM) { err(`${t} ${h}: a note with no "q" (the reader's question it answers): write the question first`); bad++; }
        else warn(`${t} ${h}: an old-style note, no "q": rewrite it question-first (or drop it)`);
      }
      // A note that only says the halacha again: most of its words are already in that halacha's English
      const i = +h.split('.')[0] - 1, mine = contentWords(x.text), there = new Set(contentWords(rambamShownEn(en[i] || '')));
      const share = mine.length ? mine.filter(w => there.has(w)).length / mine.length : 0;
      if (mine.length >= 5 && share > 0.4) warn(`${t} ${h}: ${Math.round(share * 100)}% of the note's words are already in the halacha: it may only repeat the text. The second read keeps it only if it adds what the text doesn't say`);
    }
    // A source must be a real text: its ref has to open on Sefaria (checking that it says what the note says is the writer's job)
    for (const [h, x] of Object.entries(g.notes || {})) {
      if (!x.src && !x.ref) continue;
      if (!x.src || !x.ref) { err(`${t} ${h}: a source needs both "src" (the label) and "ref" (the Sefaria ref)`); bad++; continue; }
      // Each ref is opened once per run, a moment apart, with two slower retries: Sefaria refuses a burst
      const ok = refOk.has(x.ref) ? true : await (async () => {
        for (const wait of [400, 3000, 8000]) {
          await new Promise(res => setTimeout(res, wait));
          const r = await fetch('https://www.sefaria.org/api/v3/texts/' + encodeURIComponent(x.ref)).then(r => r.json()).catch(() => null);
          if (r && !r.error && r.versions?.length) { refOk.add(x.ref); tooWide(r, `${t} ${h}: the source "${x.ref}"`, x.ref); return true; }
        }
        return false;
      })();
      const r = ok ? { versions: [1] } : null;
      if (!r || r.error || !r.versions?.length) { err(`${t} ${h}: the source "${x.ref}" doesn't open on Sefaria`); bad++; }
    }
    // As many as the text needs, but one explanation per stretch of text (a halacha, or one of its parts)
    const perPart = {};
    for (const [h, x] of Object.entries(g.notes || {})) if (x.text) perPart[h] = (perPart[h] || 0) + 1;
    Object.keys(perPart).filter(h => h.includes('.') && perPart[h.split('.')[0]])
      .forEach(h => warn(`${t} ${h}: a note on part of halacha ${h.split('.')[0]} and another on the whole of it: one per stretch of text`));
    if (!(g.takeaways || []).length) warn(`${t}: no takeaways`);
    (g.takeaways || []).forEach(x => { if (words(x) > 12) warn(`${t}: a takeaway of ${words(x)} words (12 or fewer, got at a glance)`); });
    for (const [h] of g.heads || []) if (!(+h >= 1 && +h <= n)) { err(`${t}: a heading on halacha ${h}, of ${n}`); bad++; }
    for (const [h, x] of g.heads || []) if (words(x) < 3 || words(x) > 7) warn(`${t} ${h}: the heading "${x}" (3 to 7 words that say something, not a label)`);
    if (!g.about) err(`${t}: no "about" line`);
    else if (words(g.about) > 12) warn(`${t}: an "about" line of ${words(g.about)} words (12 or fewer, got at a glance)`);
    Object.entries(g.notes || {}).forEach(([h, x]) => { if (words(x.text) > 30) warn(`${t} ${h}: a note of ${words(x.text)} words (keep it under 30)`); });
    const multi = en.filter(e => enParagraphs(e).length > 1).length, done = Object.keys(g.splits || {}).length;
    if (done < multi) warn(`${t}: splits for ${done} of ${multi} halachos with English paragraphs`);
    if (!bad) console.log(`  ✓ ${t}: ${n} halachos, ${done} split, ${Object.keys(g.notes || {}).length} notes`);
  }
  // Chumash: a line for every day
  console.log('Chumash');
  for (const iso of dates) for (const k of chumashKeys(iso)) if (!chumash?.[k]) warn(`${iso} ${k}: no line`);
  // Quizzes: each saved file is valid, and still passes the checks against today's passage
  console.log('Quizzes');
  // A quiz already on main, unchanged, was checked when it went live: by default only new or changed ones are
  // re-checked (Sefaria refuses long bursts, and a refused check would hold up the batch). --all-quizzes checks every one.
  const allQuizzes = args.includes('--all-quizzes');
  const onMain = f => { try { return execSync(`git show origin/main:data/quizzes/${f}`, { cwd: new URL('.', ROOT), stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return null; } };
  for (const x of await quizDays()) {
    const w = writtenQuiz(x.key);
    if (!w) { warn(`${x.iso} ${x.key}: no quiz written (the server's AI will write one)`); continue; }
    const file = writtenQuizId(x.key) + '.json';
    if (!allQuizzes && onMain(file) === read('data/quizzes/' + file)) { console.log(`  ✓ ${x.iso} ${x.key} (on main, unchanged)`); continue; }
    let text = null;
    for (const wait of [0, 30000, 90000, 180000]) {
      if (wait) await new Promise(r => setTimeout(r, wait));
      try { text = (await fetchPassage(validateQuizRequest(x.body))).text.slice(0, MAX_CHARS); break; } catch {}
    }
    if (text === null) { err(`${x.iso} ${x.key}: couldn't re-check: Sefaria kept refusing (try again later)`); continue; }
    const again = checkQuestions(w.map(z => ({ question: z.q, options: z.options, correctIndex: z.answer, explanation: z.explanation, quote: z.quote })), text, x.body.level);
    if (again.length < LEVELS[x.body.level].count || w.length !== LEVELS[x.body.level].count) err(`${x.iso} ${x.key}: ${again.length} of ${w.length} questions pass (need ${LEVELS[x.body.level].count})`);
    else console.log(`  ✓ ${x.iso} ${x.key}`);
  }
  // Hayom Yom: the original is never changed; a written day's English is whole and clean
  console.log('Hayom Yom');
  try {
    const hy = json('data/hayom-yom.json');
    let main = null;
    try { main = JSON.parse(execSync('git show origin/main:data/hayom-yom.json', { cwd: new URL('.', ROOT), stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }).toString()); } catch { warn('couldn\'t read data/hayom-yom.json on main (run git fetch origin main): the original wasn\'t compared'); }
    if (main) for (const k of Object.keys(main)) if (main[k].he !== hy[k]?.he) err(`${k}: the original (he) was changed or removed: it must never change`);
    const paras = t => String(t || '').split(/\n\s*\n/).filter(x => x.trim());
    for (const iso of dates) for (const k of hayomKeys(iso)) {
      const e = hy[k];
      if (!e) { warn(`${iso} ${k}: no such day in the file`); continue; }
      if (!e.checked) { warn(`${iso} ${k}: not rewritten yet (the old English shows)`); continue; }
      const en = String(e.en || ''), bad0 = errors;
      if (!en.trim()) err(`${iso} ${k}: no English`);
      for (const [o, c] of [['[', ']'], ['(', ')'], ['“', '”']]) if (en.split(o).length !== en.split(c).length) err(`${iso} ${k}: unbalanced ${o}${c}`);
      if ((en.match(/"/g) || []).length % 2) err(`${iso} ${k}: an odd number of " marks`);
      if (/christmas|\[this is a|translator|\bsic\b|\[note/i.test(en)) err(`${iso} ${k}: a word or note the English mustn't have (Christmas, [This is a…], translator, sic, [Note…])`);
      if (/[\u05D0-\u05EA]{2,}/.test(en.replace(/\[[^\]]*\]/g, ''))) warn(`${iso} ${k}: Hebrew letters in the English: transliterate, or explain in [brackets]`);
      if (paras(en).length !== paras(e.he).length) err(`${iso} ${k}: ${paras(en).length} English paragraph(s) for ${paras(e.he).length} in the original`);
      const r = words(en) / Math.max(1, words(e.he));
      if (r < 0.7 || r > 2.6) warn(`${iso} ${k}: the English is ${r.toFixed(1)}× the original's length: check nothing was left out or added`);
      if (errors === bad0) console.log(`  ✓ ${iso} ${k}: ${words(en)} words`);
    }
  } catch (e) { err('data/hayom-yom.json: ' + e.message); }
  // Sefer HaMitzvos: each written mitzvah of these days is whole, its Hebrew is the Warsaw text, its parts line up
  console.log('Sefer HaMitzvos');
  try {
    const shm = json('data/sefer-hamitzvos.json'), seen = new Set();
    for (const iso of dates) for (const id of shmIds(iso)) {
      if (seen.has(id)) continue; seen.add(id);
      const e = shm[id];
      if (!e) { warn(`${iso} ${id}: not written (Nataf's English shows)`); continue; }
      const bad0 = errors;
      for (const f of ['name', 'verse', 'digest', 'where']) if (!String(e[f] || '').trim()) err(`${id}: no "${f}"`);
      if (!Array.isArray(e.en) || !Array.isArray(e.he) || !e.en.length || e.en.length !== e.he.length || e.en.some(x => !String(x).trim()) || e.he.some(x => !String(x).trim()))
        err(`${id}: "en" and "he" must be lists of paragraphs, the same number, none empty`);
      if (!/^Parshas [^·]+ · Rambam, Laws of .+, chapters? \d/.test(e.where || '')) err(`${id}: "where" should read "Parshas X · Rambam, Laws of Y, chapter N"`);
      if (words(e.digest) > 50) warn(`${id}: a summary of ${words(e.digest)} words (keep it short)`);
      if (/\[\d+\]|footnote/i.test((e.en || []).join(' '))) err(`${id}: footnotes in the English (we write none)`);
      if (Array.isArray(e.he) && e.he.length) {
        const d = shmHebrewDiffs((await fetchShm(id)).he, e.he.join(' '));
        if (d.length && !e.changes?.length) err(`${id}: the Hebrew differs from the Warsaw text, and "changes" doesn't explain it: ${d.join('; ')}`);
        else if (d.length) warn(`${id}: differences from the Warsaw text, make sure "changes" covers each: ${d.join('; ')}`);
      }
      if (errors === bad0) console.log(`  ✓ ${iso} ${id}: ${e.name}`);
    }
  } catch (e) { err('Sefer HaMitzvos: ' + e.message); }
  console.log(`\n${errors} errors, ${warnings} warnings`);
  process.exit(errors ? 1 : 0);
} else {
  console.log(readFileSync(new URL(import.meta.url)).toString().split('*/')[0]);
}
