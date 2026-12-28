/**
 * Tests for the Chumash schedule. Loads the SAME js/chumash-data.js and
 * js/chumash.js files the app uses, then checks known answers.
 *
 * Run:  cd tools && npm test
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Load the app's files into a sandbox, like the browser does with <script> tags
const ctx = {};
vm.createContext(ctx);
for (const f of ['../js/chumash-data.js', '../js/chumash.js']) {
  vm.runInContext(readFileSync(new URL(f, import.meta.url), 'utf8'), ctx);
}
const { getChumashAliyaRef, getParshaForDate, getChumashDayLabel } =
  vm.runInContext('({ getChumashAliyaRef, getParshaForDate, getChumashDayLabel })', ctx);

let failed = 0;
function check(name, actual, expected) {
  if (actual === expected) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}
const day = s => new Date(s + 'T12:00:00');

// ── Verified by hand on Chabad.org (Oct 2026) ───────────────────────────────
console.log('Chabad.org verified dates:');
check('Dec 5 2026  Vayeshev 7',   getChumashAliyaRef(day('2026-12-05')), 'Genesis 40:1-40:23');
check('Feb 21 2027 Ki Tisa 1',    getChumashAliyaRef(day('2027-02-21')), 'Exodus 30:11-31:17');
check('Mar 22 2027 Tzav 2',       getChumashAliyaRef(day('2027-03-22')), 'Leviticus 6:12-7:10');
check('Jun 17 2027 Nasso 5',      getChumashAliyaRef(day('2027-06-17')), 'Numbers 7:1-7:41');
check('Sep 7 2027  Ki Teitzei 3', getChumashAliyaRef(day('2027-09-07')), 'Deuteronomy 22:8-23:7');
check('Jan 8 2027  Va\'eira 6',    getChumashAliyaRef(day('2027-01-08')), 'Exodus 8:19-9:16');

console.log('Chabad.org verified Chabad-only divisions (Dec 2026):');
check('Dec 15 2026 Vayigash 3', getChumashAliyaRef(day('2026-12-15')), 'Genesis 45:8-45:27');
check('Dec 16 2026 Vayigash 4', getChumashAliyaRef(day('2026-12-16')), 'Genesis 45:28-46:7');
check('Dec 17 2026 Vayigash 5', getChumashAliyaRef(day('2026-12-17')), 'Genesis 46:8-46:27');
check('Feb 9 2027  Terumah 3',  getChumashAliyaRef(day('2027-02-09')), 'Exodus 25:31-26:14');
check('Jun 12 2027 Nasso 7',    getChumashAliyaRef(day('2027-06-12')), 'Numbers 7:84-7:89');
check('Aug 2 2027  Devarim 2',  getChumashAliyaRef(day('2027-08-02')), 'Deuteronomy 1:12-1:21');
check('Jul 28 2027 Matot-Masei 4 (unchanged)', getChumashAliyaRef(day('2027-07-28')), 'Numbers 32:20-33:49');

console.log('Chabad.org verified holiday weeks:');
check('Sep 8 2026  Rosh Hashana week → Haazinu 3',   getChumashAliyaRef(day('2026-09-08')), 'Deuteronomy 32:13-32:18');
check('Sep 22 2026 after Yom Kippur → Vezos 3',      getChumashAliyaRef(day('2026-09-22')), 'Deuteronomy 33:13-33:17');
check('Sep 29 2026 Sukkos week → Vezos 3',           getChumashAliyaRef(day('2026-09-29')), 'Deuteronomy 33:13-33:17');
check('Apr 20 2027 Pesach week → Acharei 3',         getChumashAliyaRef(day('2027-04-20')), 'Leviticus 16:25-16:34');
check('Oct 4 2026  Simchas Torah → all Vezos + Bereishis 1',
      getChumashAliyaRef(day('2026-10-04')), 'Deuteronomy 33:1-34:12|Genesis 1:1-2:3');
check('Oct 15 2025 Wednesday Simchas Torah → Vezos 4-7 + Bereishis 1-4',
      getChumashAliyaRef(day('2025-10-15')), 'Deuteronomy 33:18-34:12|Genesis 1:1-4:18');
check('Oct 5 2026  day after → Bereishis 2',         getChumashAliyaRef(day('2026-10-05')), 'Genesis 2:4-2:19');
check('label on Sukkos week', getChumashDayLabel(day('2026-09-29')), 'Vezot Haberakhah · Aliya 3');

// ── Safety rules for every single day ───────────────────────────────────────
console.log('Every day Oct 2025 – Aug 2046:');
const ONE = '(Genesis|Exodus|Leviticus|Numbers|Deuteronomy) \\d+:\\d+-\\d+:\\d+';
const RANGE = new RegExp('^' + ONE + '(\\|' + ONE + ')*$'); // several refs joined by "|"

let missing = [], badFormat = [];
for (let d = day('2025-10-01'); d < day('2046-08-01'); d.setDate(d.getDate() + 1)) {
  const ref = getChumashAliyaRef(d);
  if (!ref) missing.push(d.toDateString());
  else if (!RANGE.test(ref)) badFormat.push(ref);
}
check('has a Chumash portion', missing.slice(0, 3).join(', '), '');
check('every ref is "Book ch:v-ch:v" (or several joined by |)', badFormat.slice(0, 3).join(', '), '');

// The parsha name is shared with other features (the Chumash header, subtitles)
check('uses app spelling ("Bereishit")', getParshaForDate(day('2026-10-10')), 'Bereishit');

// ── In Israel ───────────────────────────────────────────────────────────────
// Chitas learns the parsha read where you are. Some years Israel reads a
// parsha a week earlier (one day of Yom Tov: after Pesach or Shavuos when the
// Diaspora's last day is Shabbos), until the Diaspora joins two.
const { setChumashIsrael } = vm.runInContext('({ setChumashIsrael })', ctx);
const both = iso => { setChumashIsrael(false); const out = getChumashAliyaRef(day(iso)); setChumashIsrael(true); const il = getChumashAliyaRef(day(iso)); setChumashIsrael(false); return [out, il]; };
const bothParsha = iso => { setChumashIsrael(false); const out = getParshaForDate(day(iso)); setChumashIsrael(true); const il = getParshaForDate(day(iso)); setChumashIsrael(false); return out + ' / ' + il; };
console.log('In Israel (5786: Shavuos\'s second day was Shabbos 23 May 2026):');
check('the week after Shavuos: Nasso outside Israel, Beha\'alosecha in Israel', bothParsha('2026-05-25'), 'Nasso / Beha\'alotcha');
check('…Monday\'s Chumash in Israel is Beha\'alosecha 2', both('2026-05-25')[1], 'Numbers 8:15-8:26');
check('…and outside Israel Nasso 2, as before', both('2026-05-25')[0], 'Numbers 4:38-4:49');
check('a week ahead until the Diaspora joins Chukas-Balak', ['2026-06-06', '2026-06-13', '2026-06-20', '2026-06-27'].map(bothParsha).join(', '),
  'Beha\'alotcha / Shelach, Shelach / Korach, Korach / Chukat, Chukat-Balak / Balak');
check('then the same everywhere: Pinchas', bothParsha('2026-07-04'), 'Pinchas / Pinchas');
check('the week of Shavuos itself is the same (Nasso)', bothParsha('2026-05-21'), 'Nasso / Nasso');
console.log('In Israel, Simchas Torah is Shemini Atzeres (22 Tishrei):');
check('Tue 14 Oct 2025 in Israel: the rest of Vezos and Bereishis through day 3', both('2025-10-14')[1], 'Deuteronomy 33:13-34:12|Genesis 1:1-3:21');
check('…outside Israel it\'s still Vezos 3 that day', both('2025-10-14')[0], 'Deuteronomy 33:13-33:17');
check('Thu 15 Oct 2025 (Simchas Torah outside Israel): Israel is on Bereishis 4', both('2025-10-15')[1], 'Genesis 3:22-4:18');
check('…outside Israel, as before', both('2025-10-15')[0], 'Deuteronomy 33:18-34:12|Genesis 1:1-4:18');
check('Shabbos Simchas Torah in Israel (3 Oct 2026): the last of Vezos and Bereishis\'s first aliyah', both('2026-10-03')[1], 'Deuteronomy 34:1-34:12|Genesis 1:1-2:3');
check('…then from Sunday Bereishis in order', both('2026-10-04')[1], 'Genesis 1:1-2:3');

// Every week's parsha, in Israel and outside it: each week is the same parsha
// as the week before (a Yom Tov week) or the very next one, and every parsha
// comes once a year in order: nothing skipped, nothing learned twice over
const ORDER = ['Bereishit','Noach','Lech Lecha','Vayera','Chayei Sara','Toldot','Vayetzei','Vayishlach','Vayeshev','Miketz','Vayigash','Vayechi',
  'Shemot','Vaera','Bo','Beshalach','Yitro','Mishpatim','Terumah','Tetzaveh','Ki Tisa','Vayakhel','Pekudei','Vayikra','Tzav','Shemini','Tazria','Metzora',
  'Acharei Mot','Kedoshim','Emor','Behar','Bechukotai','Bamidbar','Nasso',"Beha'alotcha",'Shelach','Korach','Chukat','Balak','Pinchas','Matot','Masei',
  'Devarim','Vaetchanan','Eikev',"Re'eh",'Shoftim','Ki Teitzei','Ki Tavo','Nitzavim','Vayeilech','Haazinu','Vezot Haberakhah'];
for (const il of [false, true]) {
  setChumashIsrael(il);
  const bad = []; let prev = null;
  for (let d = day('2025-10-18'); d < day('2046-08-01'); d.setDate(d.getDate() + 7)) {
    const parts = (getParshaForDate(d) || '?').split('-');
    if (parts.some(p => !ORDER.includes(p))) { bad.push(d.toDateString() + ' ' + parts); continue; }
    if (prev && parts.join() !== prev.join()) {
      const want = ORDER[(ORDER.indexOf(prev.at(-1)) + 1) % ORDER.length];
      if (parts[0] !== want) bad.push(d.toDateString() + ': ' + parts.join('-') + ' after ' + prev.join('-'));
    }
    prev = parts;
  }
  check((il ? 'Israel' : 'outside Israel') + ': every week 2025–2046 follows on from the one before', bad.slice(0, 3).join('; '), '');
  const missing = [], badFormat = [];
  for (let d = day('2025-10-01'); d < day('2046-08-01'); d.setDate(d.getDate() + 1)) {
    const ref = getChumashAliyaRef(d);
    if (!ref) missing.push(d.toDateString()); else if (!RANGE.test(ref)) badFormat.push(ref);
  }
  check((il ? 'Israel' : 'outside Israel') + ': a well-formed Chumash portion every day', [missing.length, badFormat.length].join(), '0,0');
}
setChumashIsrael(false);

// Israel never changes anything outside Israel: a fresh copy of the files
// (never switched) gives the same answer for every day
{
  const fresh = {}; vm.createContext(fresh);
  for (const f of ['../js/chumash-data.js', '../js/chumash.js']) vm.runInContext(readFileSync(new URL(f, import.meta.url), 'utf8'), fresh);
  const f = vm.runInContext('({ getChumashAliyaRef, getChumashDayLabel })', fresh);
  setChumashIsrael(true); setChumashIsrael(false);
  const diff = [];
  let ilDays = 0;
  for (let d = day('2025-10-01'); d < day('2046-08-01'); d.setDate(d.getDate() + 1)) {
    if (f.getChumashAliyaRef(d) !== getChumashAliyaRef(d) || f.getChumashDayLabel(d) !== getChumashDayLabel(d)) diff.push(d.toDateString());
    setChumashIsrael(true); if (getChumashAliyaRef(d) !== f.getChumashAliyaRef(d)) ilDays++; setChumashIsrael(false);
  }
  check('outside Israel: every day 2025–2046 exactly as before (switched on and off again)', diff.slice(0, 3).join(', '), '');
  check('Israel differs only on a few weeks a year (fewer than 1 day in 12)', ilDays > 300 && ilDays < 7300 / 12, true);
}

console.log(failed ? `\n${failed} FAILED` : '\nAll tests passed');
process.exit(failed ? 1 : 0);
