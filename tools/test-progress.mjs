/**
 * Tests for js/progress.js — points, streak, Chitas days. Each test is a small
 * story ("learned 60 days in a row") with a known right answer.
 * Run:  cd tools && npm test
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {};
vm.createContext(ctx);
for (const f of ['../js/holidays-data.js', '../js/progress.js'])
  vm.runInContext(readFileSync(new URL(f, import.meta.url), 'utf8'), ctx);
const P = vm.runInContext('({ computeStreak, countChitasDays, isRestDay, milestoneReached, nextMilestone, welcomeBack, rambamChaptersDone, rambamChapterDone, setRambamChapter, clearRambamChapters, seferFillPlan, seferOwed, isSeferMark, learnedInApp, marksToSend })', ctx);

let failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}
const day = s => new Date(s + 'T12:00:00');
const iso = d => d.toISOString().slice(0, 10);
const ALL = { chumash: true, tehillim: true, tanya: true, rambam: true };
const TODAY = day('2026-10-14'); // a Wednesday

// Build a user who did a Chitas day on each of the given dates
function userWith(dates, todayDone = {}) {
  const pastDone = {};
  for (const s of dates) pastDone[s] = { ...ALL };
  return { done: todayDone, pastDone };
}
function daysBack(n, from = TODAY) { // ISO dates for the n days before `from`
  return Array.from({ length: n }, (_, i) => { const d = new Date(from); d.setDate(d.getDate() - i - 1); return iso(d); });
}

console.log('Streak:');
check('60 days in a row (old bug capped this at 9)',
  P.computeStreak(userWith(daysBack(59), ALL), TODAY), { current: 60, atRisk: false });
check('today not done yet → streak kept, "at risk"',
  P.computeStreak(userWith(daysBack(5)), TODAY), { current: 5, atRisk: true });
check('a missed weekday breaks it',
  P.computeStreak(userWith(['2026-10-13', '2026-10-11']), TODAY), { current: 1, atRisk: true });
check('unmarked Shabbos (Oct 10) is skipped, not a break',
  P.computeStreak(userWith(['2026-10-13', '2026-10-12', '2026-10-11', '2026-10-09']), TODAY), { current: 4, atRisk: true });
check('marked Shabbos counts',
  P.computeStreak(userWith(['2026-10-13', '2026-10-12', '2026-10-11', '2026-10-10', '2026-10-09']), TODAY), { current: 5, atRisk: true });
check('unmarked Yom Kippur (Mon Sep 21) is skipped',
  P.computeStreak(userWith(['2026-09-20'], ALL), day('2026-09-22')), { current: 2, atRisk: false });
check('brand-new user → 0', P.computeStreak({ done: {}, pastDone: {} }, TODAY), { current: 0, atRisk: false });
check('Shabbos is never "at risk" (no nagging on Shabbos)',
  P.computeStreak(userWith(['2026-10-09']), day('2026-10-10')).atRisk, false);

console.log('Totals:');
check('Chitas days counted from history + today',
  P.countChitasDays({ done: ALL, pastDone: { '2026-10-01': ALL, '2026-10-02': { chumash: true } } }, TODAY), 2);

console.log('Milestones:');
check('crossing 17 → 18 is a milestone (חי)', P.milestoneReached(17, 18), 18);
check('6 → 6 is not', P.milestoneReached(6, 6), null);
check('next milestone after 20 is 30', P.nextMilestone(20), 30);
check('Yom Kippur 2026 is a rest day', P.isRestDay(day('2026-09-21')), true);

console.log('Welcome back:');
check('a new user: nothing to come back to', P.welcomeBack({ done: {}, pastDone: {} }, TODAY), null);
check('learned yesterday: no break', P.welcomeBack({ done: {}, pastDone: { '2026-10-13': ALL } }, TODAY), null);
check('missed yesterday after learning before → welcome back, catch up yesterday',
  P.welcomeBack({ done: {}, pastDone: { '2026-10-12': ALL } }, TODAY), { missedOff: -1 });
check('already started today: no card', P.welcomeBack({ done: { chumash: true }, pastDone: { '2026-10-12': ALL } }, TODAY), null);
check('away for weeks: welcome back; yesterday can still be caught up',
  P.welcomeBack({ done: {}, pastDone: { '2026-09-01': ALL } }, TODAY), { missedOff: -1 });
check('yesterday half-done still counts as missed', P.welcomeBack({ done: {}, pastDone: { '2026-10-12': ALL, '2026-10-13': { chumash: true } } }, TODAY), { missedOff: -1 });


console.log('Rambam chapter by chapter:');
{
  const d = { chumash: true };
  P.setRambamChapter(d, 1, true);
  check('one chapter: 1 of 3, Rambam not done', [P.rambamChaptersDone(d), d.rambam], [1, false]);
  check('only the chapter marked is written', Object.keys(d).sort(), ['chumash', 'rambam', 'rambam_c1']);
  P.setRambamChapter(d, 3, true);
  check('two chapters: 2 of 3, chapter 2 not yet', [P.rambamChaptersDone(d), P.rambamChapterDone(d, 2), d.rambam], [2, false, false]);
  P.setRambamChapter(d, 2, true);
  check('third chapter: the day\'s Rambam is done', [P.rambamChaptersDone(d), d.rambam], [3, true]);
  P.setRambamChapter(d, 2, false);
  check('unmark one of a full day: back to 2 of 3', [P.rambamChaptersDone(d), d.rambam, P.rambamChapterDone(d, 2)], [2, false, false]);
  const w = { rambam: true };
  check('a whole-day mark counts all three', [P.rambamChaptersDone(w), P.rambamChapterDone(w, 3)], [3, true]);
  P.setRambamChapter(w, 1, false);
  check('unmark a chapter of a whole-day mark', [P.rambamChaptersDone(w), w.rambam, w.rambam_c2, w.rambam_c3], [2, false, true, true]);
  P.clearRambamChapters(w); w.rambam = false;
  check('the whole day unmarked: no chapters', P.rambamChaptersDone(w), 0);
  check('older app unmarked a full day (all three chapters, rambam false): none',
    P.rambamChaptersDone({ rambam: false, rambam_c1: true, rambam_c2: true, rambam_c3: true }), 0);
  // The streak needs the whole day
  const part = { chumash: true, tehillim: true, tanya: true, rambam_c1: true, rambam_c2: true };
  const u = { done: {}, pastDone: { '2026-10-13': part, '2026-10-12': { ...ALL } } };
  check('a day with 2 of 3 chapters doesn\'t count for the streak', P.computeStreak(u, TODAY).current, 0);
}

console.log('Learning from a sefer:');
{
  const T = '2026-12-29';
  check('nothing chosen: nothing filled', P.seferFillPlan({}, {}, T), []);
  check('chosen today: today filled', P.seferFillPlan({}, { chumash: T }, T), [[T, 'chumash']]);
  check('chosen 3 days ago, app not opened since: all 4 days filled',
    P.seferFillPlan({}, { tehillim: '2026-12-26' }, T).map(x => x[0]), ['2026-12-26', '2026-12-27', '2026-12-28', T]);
  check('days already marked either way are left alone',
    P.seferFillPlan({ '2026-12-27': { chumash: false }, '2026-12-28': { chumash: true } }, { chumash: '2026-12-27' }, T), [[T, 'chumash']]);
  check('days before the choice never touched', P.seferFillPlan({}, { tanya: '2027-01-05' }, T), []);
  check('a bad date in the choice is ignored', P.seferFillPlan({}, { tanya: 'soon', rambam: 5 }, T), []);
  check('two sections, in date order',
    P.seferFillPlan({}, { chumash: '2026-12-28', rambam: '2026-12-29' }, T), [['2026-12-28', 'chumash'], [T, 'chumash'], [T, 'rambam']]);
  const days = { '2026-12-25': { chumash: false }, '2026-12-27': { chumash: false, chumash_s: true, tanya: false }, '2026-12-28': { chumash: true, chumash_s: true }, [T]: { chumash: false, chumash_s: true } };
  check('owed: past days since the choice marked not done, oldest first (not today, not before, not other sections)',
    P.seferOwed(days, { chumash: '2026-12-26' }, T), [{ iso: '2026-12-27', id: 'chumash' }]);
  check('owed: section turned off, nothing owed', P.seferOwed(days, {}, T), []);
  check('from-sefer mark', [P.isSeferMark(days['2026-12-28'], 'chumash'), P.isSeferMark({ chumash: true, chumash_s: false }, 'chumash'), P.isSeferMark(days[T], 'chumash')], [true, false, false]);
  check('learned in the app: not when only counted from a sefer',
    [P.learnedInApp({ chumash: true, chumash_s: true }), P.learnedInApp({ chumash: true, chumash_s: true, tanya: true }), P.learnedInApp({ chumash: true, chumash_s: false })], [false, true, true]);
  check('signed out "not done yet" on a sefer day goes up to the account (a plain unmark doesn\'t)',
    P.marksToSend({}, { [T]: { chumash: false, chumash_s: true, tanya: false } }), [[T, 'chumash', false], [T, 'chumash_s', true]]);
  // The streak reads a sefer day as any learned day
  const all = { chumash: true, tehillim: true, tanya: true, rambam: true, chumash_s: true, tehillim_s: true };
  check('streak counts days from a sefer', P.computeStreak({ done: all, pastDone: { '2026-10-13': all } }, TODAY).current, 2);
}

console.log(failed ? `\n${failed} FAILED` : '\nAll progress tests passed');
process.exit(failed ? 1 : 0);
