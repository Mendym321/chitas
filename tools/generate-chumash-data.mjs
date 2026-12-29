/**
 * Generates ../js/chumash-data.js — which parsha is learned each week, and
 * the 7 aliyos of every parsha — from the Hebcal libraries.
 *
 * Why generated instead of typed by hand: the old hand-typed table had 41
 * wrong aliyah ranges and ran out in Sept 2027. Hebcal matched Chabad.org on
 * every date we spot-checked (see test-chumash.mjs).
 *
 * Run:  cd tools && npm install && npm run generate
 */
import { writeFileSync } from 'node:fs';
import { HDate, Sedra, months, HebrewCalendar, flags } from '@hebcal/core';
import { getLeyningForParsha } from '@hebcal/leyning';

const FIRST_HEBREW_YEAR = 5786; // Sept 2025
const LAST_HEBREW_YEAR  = 5806; // through Sept 2046

// Hebcal spelling → the spelling the rest of the app already uses
// (getParshaForDate's result is also used by the Chumash header, subtitles, etc.)
const APP_NAME = {
  'Bereshit': 'Bereishit',
  'Lech-Lecha': 'Lech Lecha',
  'Shmini': 'Shemini',
  'Achrei Mot': 'Acharei Mot',
  "Sh'lach": 'Shelach',
  "Ha'azinu": 'Haazinu',
};
const appName = hebcalParts => hebcalParts.map(p => APP_NAME[p] || p).join('-');

const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

// ── 1. Every Shabbos → parsha (Diaspora) ────────────────────────────────────
const start = new HDate(1, 'Tishrei', FIRST_HEBREW_YEAR).onOrAfter(6).greg();
const end   = new HDate(1, 'Tishrei', LAST_HEBREW_YEAR + 1).greg();

// il: Israel's calendar (one day of Yom Tov, so in some years a parsha is read
// there a week earlier, until the Diaspora catches up by joining two)
function readings(il) {
  const out = [];
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 7)) {
    const hd = new HDate(new Date(d));
    const res = new Sedra(hd.getFullYear(), il).lookup(hd);
    out.push({ iso: iso(d), hdate: hd, hebcal: res.parsha, name: res.chag ? null : appName(res.parsha) });
  }
  return out;
}
const shabbosim = readings(false), shabbosimIL = readings(true);

// THE RULE: Chitas always learns the parsha that will be read NEXT in shul.
//  • Shabbos is Yom Tov → shul reads the holiday portion, so the upcoming
//    parsha is still the next one: learn it this week, and repeat it next week.
//  • After Haazinu, the next parsha read is Vezos Habracha — on Simchas Torah.
//    So weeks whose Shabbos is Yom Kippur / Sukkos / Shemini Atzeres learn it.
//  • Simchas Torah itself: see section 3 below.
// (Verified against Chabad.org, Oct 2026.)
// In Israel the same rule, by the parsha read in Israel (as Chitas is learned
// there: the weekly parsha read in that place).
const VEZOS = 'Vezot Haberakhah';
const holidayWeeks = [];
function weekly(list, log) {
  const schedule = {};
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (s.name) { schedule[s.iso] = s.name; continue; }
    const isTishreiAfterRoshHashana = s.hdate.getMonth() === months.TISHREI && s.hdate.getDate() >= 10;
    const name = isTishreiAfterRoshHashana ? VEZOS : list.slice(i + 1).find(x => x.name)?.name;
    if (!name) continue;
    schedule[s.iso] = name;
    if (log) log.push(`${s.iso}  (${s.hebcal.join(' ')})  → ${name}`);
  }
  return schedule;
}
const schedule = weekly(shabbosim, holidayWeeks);
const scheduleIL = weekly(shabbosimIL);
// Israel: only the weeks that differ (most weeks are the same everywhere)
const scheduleILDiff = Object.fromEntries(Object.entries(scheduleIL).filter(([d, n]) => schedule[d] !== n));

// ── 2. Every parsha (single + combined) → 7 aliyah refs ─────────────────────
const aliyot = {};
for (const parts of new Set([...shabbosim, ...shabbosimIL].filter(s => s.name).map(s => s.hebcal.join('|')))) {
  const hebcalParts = parts.split('|');
  const leyning = getLeyningForParsha(hebcalParts.join('-'));
  aliyot[appName(hebcalParts)] = [1, 2, 3, 4, 5, 6, 7].map(n => {
    const a = leyning.fullkriyah[String(n)];
    return `${a.k} ${a.b}-${a.e}`; // e.g. "Genesis 1:1-2:3"
  });
}

// ── 2b. Chabad's own day divisions ──────────────────────────────────────────
// Hebcal gives the standard shul aliyos. Chabad (and Chabad.org's daily
// Chumash) splits a few parshiyos differently, so the daily learning moves a
// few verses from one day to the next. These are all the differences, taken
// from the OpenTorah project's "Chabad" custom (github.com/opentorah) and each
// one checked by hand on chabad.org/dailystudy (Dec 2026).
// Key = parsha, then day index (0 = Sunday … 6 = Shabbos) → the full range.
const CHABAD_DAYS = {
  // Vayigash: Wed starts at 45:28, Thu at 46:8 (Hebcal: Wed 45:19, Thu 45:28)
  Vayigash: { 2: 'Genesis 45:8-45:27', 3: 'Genesis 45:28-46:7', 4: 'Genesis 46:8-46:27' },
  // Terumah: Tue starts at 25:31, the menorah (Hebcal: 26:1)
  Terumah:  { 1: 'Exodus 25:17-25:30', 2: 'Exodus 25:31-26:14' },
  // Nasso: Shabbos starts at 7:84 (Hebcal: 7:72)
  Nasso:    { 5: 'Numbers 7:42-7:83', 6: 'Numbers 7:84-7:89' },
  // Devarim: Mon starts at 1:12 (Hebcal: 1:11)
  Devarim:  { 0: 'Deuteronomy 1:1-1:11', 1: 'Deuteronomy 1:12-1:21' },
};
for (const [parsha, days] of Object.entries(CHABAD_DAYS)) {
  if (!aliyot[parsha]) throw new Error('CHABAD_DAYS: unknown parsha ' + parsha);
  Object.assign(aliyot[parsha], days);
}

// Safety check: every parsha's 7 days must join up with no gap or overlap
// (each day starts on the verse right after the previous day ended).
for (const [parsha, days] of Object.entries(aliyot)) {
  for (let i = 1; i < 7; i++) {
    const [ch, v] = days[i - 1].split('-')[1].split(':').map(Number);
    const [ch2, v2] = days[i].split(' ')[1].split('-')[0].split(':').map(Number);
    const joins = (ch2 === ch && v2 === v + 1) || (ch2 === ch + 1 && v2 === 1);
    if (!joins) throw new Error(`${parsha}: day ${i} (${days[i - 1]}) and day ${i + 1} (${days[i]}) don't join up`);
  }
}

aliyot[VEZOS] = [1, 2, 3, 4, 5, 6, 7].map(n => {
  const a = getLeyningForParsha(VEZOS).fullkriyah[String(n)];
  return `${a.k} ${a.b}-${a.e}`;
});

// ── 3. Simchas Torah (Diaspora 23 Tishrei, Israel 22) — day-by-day exceptions
// Vezos Habracha is read on Simchas Torah, so from that day the upcoming
// parsha becomes Bereishis. Finish the rest of Vezos Habracha, then start
// Bereishis and "catch up" through that weekday's aliyah, so tomorrow is back
// on track. Earlier days of that same week are still Vezos Habracha.
// (Verified on Chabad.org for a Sunday and a Wednesday Simchas Torah.)
// Multiple refs are joined with "|".
function simchasTorah(day) {
  const dayOverrides = {};
  for (let y = FIRST_HEBREW_YEAR; y <= LAST_HEBREW_YEAR; y++) {
    const st = new HDate(day, months.TISHREI, y).greg();
    const dow = st.getDay();
    // Finish the REST of Vezos Habracha (from today's aliyah to the end) —
    // earlier aliyos were already learned this week. On a Sunday that's all of it.
    const vezosStart   = aliyot[VEZOS][dow].split(' ')[1].split('-')[0]; // e.g. "33:18"
    // In Israel Simchas Torah can be Shabbos (never in the Diaspora). Catching up
    // all of Bereishis then would learn it twice (the week from Sunday is
    // Bereishis again), so on a Shabbos only its first aliyah, as read in shul.
    // ⚠ Not checked against a Chabad source: next Shabbos Simchas Torah in Israel is 2030.
    const bereishisEnd = aliyot.Bereishit[dow === 6 ? 0 : dow].split('-')[1]; // e.g. "4:18"
    dayOverrides[iso(st)] = 'Deuteronomy ' + vezosStart + '-34:12|Genesis 1:1-' + bereishisEnd;
    for (let back = 1; back <= dow; back++) {
      const d = new Date(st); d.setDate(st.getDate() - back);
      dayOverrides[iso(d)] = aliyot[VEZOS][d.getDay()];
    }
  }
  return dayOverrides;
}
const dayOverrides = simchasTorah(23), dayOverridesIL = simchasTorah(22);

// ── 4. Write the file ───────────────────────────────────────────────────────
const out = `// ⚠️ GENERATED FILE — do not edit by hand.
// Source: tools/generate-chumash-data.mjs (Hebcal ${FIRST_HEBREW_YEAR}–${LAST_HEBREW_YEAR}, Diaspora and Israel)
// To update: cd tools && npm run generate

// Shabbos date → parsha learned that week (Sun–Shabbos)
const PARSHA_SCHEDULE = ${JSON.stringify(schedule)};

// Parsha → 7 aliyos (index 0 = Sunday … index 6 = Shabbos)
const PARSHA_ALIYOT = ${JSON.stringify(aliyot, null, 1)};

// Specific days that don't follow the weekly pattern (Simchas Torah week)
const CHUMASH_DAY_OVERRIDES = ${JSON.stringify(dayOverrides, null, 1)};

// In Israel (js/chumash.js: setChumashIsrael): the weeks whose parsha differs
// there (Shabbos date → parsha), and Israel's Simchas Torah week (22 Tishrei)
const PARSHA_SCHEDULE_IL = ${JSON.stringify(scheduleILDiff)};
const CHUMASH_DAY_OVERRIDES_IL = ${JSON.stringify(dayOverridesIL, null, 1)};
`;
writeFileSync(new URL('../js/chumash-data.js', import.meta.url), out);

// ── 5. Yom Tov days (no phone use) — streaks are never broken by these or Shabbos
const yomTov = HebrewCalendar.calendar({ start, end, il: false, noMinorFast: true, noModern: true,
  noRoshChodesh: true, noSpecialShabbat: true })
  .filter(e => e.getFlags() & flags.CHAG)
  .map(e => iso(e.getDate().greg()));
writeFileSync(new URL('../js/holidays-data.js', import.meta.url), `// ⚠️ GENERATED FILE — do not edit by hand. Source: tools/generate-chumash-data.mjs
// Yom Tov days (Diaspora), ${FIRST_HEBREW_YEAR}–${LAST_HEBREW_YEAR}. Used so Shabbos/Yom Tov never break a streak.
const YOM_TOV_DATES = ${JSON.stringify(yomTov)};
`);
console.log(`Wrote js/holidays-data.js: ${yomTov.length} Yom Tov days`);

console.log(`Wrote js/chumash-data.js: ${Object.keys(schedule).length} weeks, ${Object.keys(aliyot).length} parshiyos; Israel differs in ${Object.keys(scheduleILDiff).length} weeks`);
console.log(`\nHoliday weeks:\n  ` + holidayWeeks.slice(0, 12).join('\n  '));
console.log(`\nSimchas Torah overrides (first years):`);
Object.entries(dayOverrides).slice(0, 8).forEach(([d, r]) => console.log('  ' + d + '  ' + r));
