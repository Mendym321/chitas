/**
 * The admin page's numbers (api/_lib/admin-stats.js): right counts, and
 * nothing personal in what it returns.
 * Run:  cd tools && npm test
 */
import { summarize } from '../api/_lib/admin-stats.js';
let failed = 0;
const check = (name, actual, expected) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
};
const ALL = { chumash: true, tehillim: true, tanya: true, rambam: true };
const TODAY = '2026-10-23';
const users = [
  // learned all four today and yesterday; a 12-day streak; did a quick review today (3 of 4)
  { name: 'Mendy Cohen', email: 'mendy@example.com', city: 'Crown Heights', uid: 'u-secret-1', tehillimPeople: [{ label: 'Savta Rivka' }],
    lastDate: TODAY, done: ALL, pastDone: { '2026-10-22': ALL }, streak: 12, rambamTrack: '3',
    quizDone: { chumash: { quick: { r: 3, n: 4 } } }, extraTracks: ['hayomYom', 'dafYomi', 'kitzur'] },
  // learned Tehillim 5 days ago; streak long gone (stored 40, but not alive)
  { name: 'Someone Else', lastDate: '2026-10-18', done: { tehillim: true }, pastDone: {}, streak: 40, rambamTrack: 'm',
    pastQuizDone: { '2026-10-10': { tanya: { deep: { r: 6, n: 6 } } } }, extraTracks: ['dafYomi'] },
  // signed up, never learned
  { name: 'New Person', lastDate: null, done: {}, pastDone: {}, rambamTrack: '1' },
];
const s = summarize(users, { today: TODAY, signups: ['2026-10-20T10:00:00Z', '2026-10-21T10:00:00Z', '2026-09-01T10:00:00Z'],
  ai: { quizzesSaved: 7, quizDates: ['2026-10-23', '2026-10-23', '2026-10-01'], quizRequestsToday: 5, quizPeopleToday: 2, tanyaGuides: 30, tanyaFailed: 1 } });

console.log('Admin page numbers:');
check('accounts and sign-ins', [s.accounts.total, s.accounts.signIns], [3, 3]);
check('active today / last 7 / last 30 days', s.active, { today: 1, last7: 2, last30: 2 });
check('today: 1 learned, 1 full Chitas day', s.daily.at(-1), { date: TODAY, learned: 1, chitas: 1 });
check('Tehillim learned 3 times in 30 days (2 days by one, 1 by another)', s.sections30.tehillim, 3);
check('a streak only counts while it\'s alive', s.streaks, { 'None now': 2, '1–6 days': 0, '7–29 days': 1, '30+ days': 0 });
check('reviews in 30 days, and how many answers were right', s.reviews, { last30: 2, quick: 1, deep: 1, rightPct: 90 });
check('Rambam tracks', s.rambamTracks, { '3 chapters': 1, '1 chapter': 1, 'Sefer HaMitzvos': 1 });
check('More learning (Hayom Yom isn\'t one of them)', s.moreLearning, { dafYomi: 2, kitzur: 1 });
check('sign-ups this week (from Sunday Oct 18)', s.accounts.signedUpByWeek.at(-1), { week: '2026-10-18', n: 2 });
check('quizzes made today', s.ai.quizzesByDay.at(-1).n, 2);

const out = JSON.stringify(s);
check('nothing personal comes out: no names, emails, cities, ids or Tehillim names',
  ['Mendy', 'mendy@', 'Crown', 'u-secret', 'Savta', 'Someone', 'New Person'].filter(w => out.includes(w)), []);

// ── The redesigned page: trends, staying, depth, settings ──
{
  const T = '2026-10-23';   // a Friday; its week began Sunday 2026-10-18
  const d = (iso, all) => ({ [iso]: all ? ALL : { tehillim: true } });
  const u2 = [
    // started the week of Sep 20 and learned every week since (marks saved by date, in `days`)
    { days: { ...d('2026-09-21', 1), ...d('2026-09-28', 1), ...d('2026-10-05'), ...d('2026-10-12', 1), ...d('2026-10-16'), ...d(T, 1) }, streak: 1,
      device: 'ios', remindersOn: true, tehillimCount: 3 },
    // started the week of Sep 20, never came back
    { days: d('2026-09-22'), device: 'web', remindersOn: false, tehillimCount: 0 },
    // learned a week ago today, not today; an old account (no settings saved yet)
    { days: d('2026-10-16', 1) },
  ];
  const t = summarize(u2, { today: T, signups: ['2026-10-20T09:00:00Z', '2026-10-12T09:00:00Z'], ai: { costMonth: 1.234, costPrevMonth: 0.5 } });
  check('marks saved by date (days) are counted', t.active, { today: 1, last7: 1, last30: 2 });
  check('the same span just before', t.before, { sameDayLastWeek: 2, prev7: 2, prev30: 2 });
  check('new people this week and the week before', [t.accounts.new7, t.accounts.newPrev7], [1, 1]);
  const sep20 = t.cohorts.find(c => c.week === '2026-09-20');
  check('do people stay: the week of Sep 20 (2 started; 1 back in each week since; this week not over)', [sep20.people, sep20.stayed], [2, [1, 1, 1, null]]);
  check("a week that hasn't ended isn't counted yet", t.cohorts.find(c => c.week === '2026-10-11').stayed, [null, null, null, null]);
  check('how people learn: days with all four (6 days learned in 30, 4 of them all four)', [t.depth.learnDays, t.depth.fullDays, t.depth.fullPct], [6, 4, 67]);
  check('devices, reminders, Personal Tehillim (only accounts that saved them)', [t.device, t.settings],
    [{ 'iPhone app': 1, 'Android app': 0, 'Website': 1 }, { knownOf: 2, reminders: 1, remindersKnown: 2, tehillim: 1, tehillimKnown: 2, sefer: 0 }]);
  check('AI cost this month and last, to the cent', [t.ai.costMonth, t.ai.costPrevMonth], [1.23, 0.5]);
}

// ── Old and odd saves: the page once stopped with "Invalid time value" ──
{
  const T = '2026-10-23';
  const odd = [
    // the oldest saves: lastDate as "Fri Oct 23 2026", today's marks in done
    { lastDate: 'Fri Oct 23 2026', done: { tanya: true }, pastDone: {} },
    // a key that isn't a date at all, beside a real day
    { pastDone: { 'undefined': ALL, '2026-10-22': ALL } },
    // a lastDate nothing can read
    { lastDate: 'soon', done: ALL },
  ];
  let t = null, err = null;
  try { t = summarize(odd, { today: T, signups: ['2026-10-20T09:00:00Z', 'not a date', ''] }); } catch (e) { err = e.message; }
  check('old and odd dates don\'t stop the counting', err, null);
  check('…the old date counts as its day, the odd ones are left out', t && t.active, { today: 1, last7: 2, last30: 2 });
  check('…an unreadable sign-up date is left out of the weeks', t && t.accounts.signedUpByWeek.reduce((n, w) => n + w.n, 0), 1);
}

// ── Deeper numbers (insights) ──
{
  const T = '2026-10-23';   // a Friday
  const day = (iso, v = ALL) => ({ [iso]: v });
  const u3 = [
    // started Oct 1, learned every day since: a regular, all four each day; 23-day streak going; Daf Yomi too
    { days: Object.assign({}, ...Array.from({ length: 23 }, (_, i) => day('2026-10-' + String(i + 1).padStart(2, '0'), { ...ALL, dafYomi: i < 3 }))),
      streak: 23, longestStreak: 23, extraTracks: ['dafYomi'], device: 'ios', lifetime: { psalmChaps: 100, tanyaChaps: 20, rambamChaps: 69 },
      prefs: { chitas_lang_tehillim: { v: 'en', t: 5 } }, reviews: { [T]: { tanya: { quick: { r: 2, n: 4 } } } } },
    // new today: Tehillim only
    { days: day(T, { tehillim: true }), streak: 1, device: 'android' },
    // learned two weeks ago, then this week again: came back
    { days: { ...day('2026-10-05', { tehillim: true, chumash: true }), ...day('2026-10-20', { rambam_c1: true }) }, streak: 0, extraTracks: ['kitzur'] },
    // learned last week only: slipping
    { days: day('2026-10-14', { tanya: true }) },
    // never learned
    {},
  ];
  const x = summarize(u3, { today: T }).insights;
  check('90 days, today: 2 learned, 1 new, 1 all four', [x.daily.length, x.daily.at(-1).learned, x.daily.at(-1).new, x.daily.at(-1).chitas], [90, 2, 1, 1]);
  check('everyone right now', x.now, { new: 1, regular: 1, back: 1, slipping: 1, quiet: 0, gone: 0, never: 1 });
  check('this week\'s flow: 3 active (1 new, 1 kept, 1 back), 1 lost', (({ active, new: nw, kept, back, lost }) => [active, nw, kept, back, lost])(x.flow.at(-1)), [3, 1, 1, 1, 1]);
  check('how far people get', x.funnel.map(f => f.n), [5, 4, 1, 1, 0, 1, 1]);
  check('how often (30 days)', x.freq, { '1 day': 2, '2–3 days': 1, '4–7 days': 0, '8–14 days': 0, '15–24 days': 1, '25–30 days': 0 });
  check('the usual mixes', [x.mixes['All four'], x.mixes['Tehillim only'], x.mixes['Chumash + Tehillim']], [23, 1, 1]);
  check('a Rambam day with only 1 chapter counts as part-learned', x.rambam, { days: 24, partial: 1 });
  check('More learning: added vs actually marked', x.extra, { dafYomi: { added: 1, people: 1, days: 3 }, kitzur: { added: 1, people: 0, days: 0 } });
  check('Review by section', [x.reviewBySection.Tanya, x.reviewers], [{ n: 1, rightPct: 50 }, 1]);
  check('streaks going and best ever', [x.streaks.going, x.streaks.bestNow, x.streaks.bestEver], [2, 23, 23]);
  check('everyone together', x.life, { psalmChaps: 100, tanyaChaps: 20, rambamChaps: 69, learningDays: 27, fullDays: 23 });
  check('reading language (only accounts with synced choices)', [x.language.known, x.language.bySection.Tehillim, x.language.bySection.Chumash], [1, { Hebrew: 0, English: 1, Both: 0 }, { Hebrew: 0, English: 0, Both: 1 }]);
  check('this week\'s learners by device', x.devicesActive, { 'iPhone app': 1, 'Android app': 1, 'Website': 0, 'Not known yet': 1 });
  check('weekdays: 7 of them, Mondays averaged', [x.weekdays.length, x.weekdays[1].day], [7, 'Mon']);
}

console.log('Learning from a sefer:');
{
  const T = '2026-12-29';
  const u = [
    { sefer: true, streak: 3, days: { [T]: { chumash: true, chumash_s: true, tehillim: true, tehillim_s: true } } },     // only counted: not app use
    { sefer: true, streak: 3, days: { [T]: { chumash: true, chumash_s: true, tanya: true } } },                          // Tanya in the app
    { days: { [T]: { chumash: true, tehillim: true, tanya: true, rambam: true } } },
  ];
  const s = summarize(u, { today: T });
  check('days only from a sefer don\'t count as learning in the app', s.active.today, 2);
  check('the day\'s sections: sefer ones left out', s.sections30, { chumash: 1, tehillim: 1, tanya: 2, rambam: 1 });
  check('how many count from a sefer', s.settings.sefer, 2);
}

console.log(failed ? `\n${failed} FAILED` : '\nAll admin-stats tests passed');
process.exit(failed ? 1 : 0);
