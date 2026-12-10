// What the admin page shows: how the app is used, as counts only.
// Nothing here returns a name, email, city, Tehillim names, user id or any
// one person's history; each number is a count of people or of things.
// Pure (no database), so tools/test-admin-stats.mjs can check it.

export const SECTIONS = ['chumash', 'tehillim', 'tanya', 'rambam'];

const iso = d => d.toISOString().slice(0, 10);
const addDays = (isoDate, n) => { const d = new Date(isoDate + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const isChitas = day => SECTIONS.every(id => day && day[id]);

// The last day's date, as the app reads it (js/progress.js): "2026-10-26",
// or in the oldest saves "Mon Oct 26 2026"; anything else, none
const ISO = /^\d{4}-\d{2}-\d{2}$/;
function lastISO(u) {
  if (!u.lastDate) return null;
  const s = String(u.lastDate);
  if (ISO.test(s.slice(0, 10))) return s.slice(0, 10);
  const d = new Date(s + ' 12:00 UTC');
  return isNaN(d) ? null : iso(d);
}
// Only real dates: one odd key in one account must not stop the counting
function daysOf(u) {
  const all = daysOfAny(u), days = {};
  for (const k in all) if (ISO.test(k) && !isNaN(new Date(k + 'T12:00:00Z'))) days[k] = all[k];
  return days;
}
// The days someone marked anything, as { iso: { chumash: true, … } }
function daysOfAny(u) {
  const days = { ...(u.pastDone || {}) };
  const last = lastISO(u);
  // Newer saves file the last day's marks under its date; then the loose list may be stale
  if (last && !(last in days) && u.done && Object.values(u.done).some(Boolean)) days[last] = { ...u.done };
  for (const iso in (u.days || {})) days[iso] = { ...(days[iso] || {}), ...u.days[iso] };   // marks by date (the app's record now)
  return days;
}

// Reviews taken: { iso: { section: { quick: {r, n} | number, deep: … } } }
function reviewsOf(u) {
  const out = { ...(u.pastQuizDone || {}) };
  const last = lastISO(u);
  if (last && !(last in out) && u.quizDone && Object.keys(u.quizDone).length) out[last] = { ...u.quizDone };
  for (const iso in (u.reviews || {})) out[iso] = { ...(out[iso] || {}), ...u.reviews[iso] };
  return out;
}

// users: the user documents; ai: counts from the server's own collections;
// signups: when each sign-in was created (ISO strings), no one's name with it
export function summarize(users, { today, signups = [], ai = {} }) {
  const from30 = addDays(today, -29), from7 = addDays(today, -6);
  const daily = Array.from({ length: 30 }, (_, i) => ({ date: addDays(from30, i), learned: 0, chitas: 0 }));
  const dayIndex = Object.fromEntries(daily.map((d, i) => [d.date, i]));
  const sections30 = Object.fromEntries(SECTIONS.map(id => [id, 0]));
  const active = { today: 0, last7: 0, last30: 0 };
  const streaks = { 'None now': 0, '1–6 days': 0, '7–29 days': 0, '30+ days': 0 };
  const reviews = { last30: 0, quick: 0, deep: 0, right: 0, asked: 0 };
  const rambamTracks = { '3 chapters': 0, '1 chapter': 0, 'Sefer HaMitzvos': 0 };
  const moreLearning = {};

  for (const u of users) {
    const days = daysOf(u);
    const learnedOn = Object.keys(days).filter(d => Object.values(days[d] || {}).some(Boolean));
    if (learnedOn.includes(today)) active.today++;
    if (learnedOn.some(d => d >= from7 && d <= today)) active.last7++;
    if (learnedOn.some(d => d >= from30 && d <= today)) active.last30++;
    for (const d of learnedOn) {
      if (!(d in dayIndex)) continue;
      daily[dayIndex[d]].learned++;
      if (isChitas(days[d])) daily[dayIndex[d]].chitas++;
      for (const id of SECTIONS) if (days[d][id]) sections30[id]++;
    }
    // A streak only counts while it's alive (learned today or yesterday)
    const recent = learnedOn.includes(today) || learnedOn.includes(addDays(today, -1));
    const s = recent ? (u.streak || 0) : 0;
    streaks[s >= 30 ? '30+ days' : s >= 7 ? '7–29 days' : s >= 1 ? '1–6 days' : 'None now']++;

    const rv = reviewsOf(u);
    for (const d in rv) {
      if (d < from30 || d > today) continue;
      for (const sec in rv[d] || {}) for (const level of ['quick', 'deep']) {
        const r = rv[d][sec]?.[level];
        if (r == null || r === false) continue;
        reviews.last30++; reviews[level]++;
        if (typeof r === 'object' && r.n) { reviews.right += r.r || 0; reviews.asked += r.n; }
      }
    }
    const t = { '3': '3 chapters', '1': '1 chapter', m: 'Sefer HaMitzvos' }[u.rambamTrack];
    if (t) rambamTracks[t]++;
    for (const id of u.extraTracks || []) if (id !== 'hayomYom') moreLearning[id] = (moreLearning[id] || 0) + 1;
  }

  // ── Context for the headline numbers: the same span just before ──
  const learnedSets = users.map(u => { const d = daysOf(u); return new Set(Object.keys(d).filter(x => Object.values(d[x] || {}).some(Boolean))); });
  const activeIn = (from, to) => learnedSets.filter(set => [...set].some(d => d >= from && d <= to)).length;
  const before = {
    sameDayLastWeek: activeIn(addDays(today, -7), addDays(today, -7)),
    prev7: activeIn(addDays(today, -13), addDays(today, -7)),
    prev30: activeIn(addDays(today, -59), addDays(today, -30)),
  };

  // ── Do people stay? Grouped by the week they first learned (weeks start Sunday) ──
  const weekStart = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return iso(x); };
  const nowWeek = weekStart(today);
  const cohorts = Array.from({ length: 8 }, (_, i) => ({ week: addDays(nowWeek, -7 * (7 - i)), people: 0, stayed: [0, 0, 0, 0] }));
  const cIndex = Object.fromEntries(cohorts.map((c, i) => [c.week, i]));
  learnedSets.forEach(set => {
    if (!set.size) return;
    const first = [...set].sort()[0], w = weekStart(first);
    if (!(w in cIndex)) return;
    const c = cohorts[cIndex[w]]; c.people++;
    for (let k = 1; k <= 4; k++) {
      const from = addDays(w, 7 * k), to = addDays(from, 6);
      if ([...set].some(d => d >= from && d <= to)) c.stayed[k - 1]++;
    }
  });
  // A later week that hasn't ended yet can't be counted
  cohorts.forEach(c => { c.stayed = c.stayed.map((n, k) => addDays(c.week, 7 * (k + 1)) >= nowWeek ? null : n); });

  // ── How people learn: of the days someone learned (30 days), how many were all four ──
  const learnDays = daily.reduce((t, d) => t + d.learned, 0), fullDays = daily.reduce((t, d) => t + d.chitas, 0);
  const sectionsPerDay = learnDays ? Math.round(SECTIONS.reduce((t, id) => t + sections30[id], 0) / learnDays * 10) / 10 : null;

  // ── Settings people use (saved with the account from app version 119 on; older accounts unknown) ──
  const known = f => users.filter(u => u[f] != null);
  const device = { 'iPhone app': 0, 'Android app': 0, 'Website': 0 };
  for (const u of users) { const k = { ios: 'iPhone app', android: 'Android app', web: 'Website' }[u.device]; if (k) device[k]++; }
  const settings = {
    knownOf: known('device').length,
    reminders: known('remindersOn').filter(u => u.remindersOn).length, remindersKnown: known('remindersOn').length,
    tehillim: known('tehillimCount').filter(u => u.tehillimCount > 0).length, tehillimKnown: known('tehillimCount').length,
  };

  // Sign-ups per week (weeks start on Sunday), the last 12 weeks
  const weekOf = d => { const x = new Date(d.slice(0, 10) + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return iso(x); };
  const thisWeek = weekOf(today);
  const weeks = Array.from({ length: 12 }, (_, i) => ({ week: addDays(thisWeek, -7 * (11 - i)), n: 0 }));
  const wIndex = Object.fromEntries(weeks.map((w, i) => [w.week, i]));
  // A sign-up date that can't be read is left out of the weeks, not a stop to the page
  for (const s of signups) { if (!ISO.test(String(s).slice(0, 10))) continue; const w = weekOf(String(s)); if (w in wIndex) weeks[wIndex[w]].n++; }

  const signedIn = (from, to) => signups.filter(x => { const d = String(x).slice(0, 10); return d >= from && d <= to; }).length;
  return {
    today,
    accounts: { total: users.length, signIns: signups.length, signedUpByWeek: weeks,
                new7: signedIn(from7, today), newPrev7: signedIn(addDays(today, -13), addDays(today, -7)) },
    before, cohorts,
    depth: { learnDays, fullDays, fullPct: learnDays ? Math.round(fullDays / learnDays * 100) : null, sectionsPerDay },
    device, settings,
    active, daily, sections30, streaks,
    reviews: { last30: reviews.last30, quick: reviews.quick, deep: reviews.deep,
               rightPct: reviews.asked ? Math.round(reviews.right / reviews.asked * 100) : null },
    rambamTracks, moreLearning,
    ai: {
      quizzesSaved: ai.quizzesSaved || 0,
      quizzesByDay: daily.map(d => ({ date: d.date, n: (ai.quizDates || []).filter(x => x === d.date).length })),
      quizRequestsToday: ai.quizRequestsToday || 0, quizPeopleToday: ai.quizPeopleToday || 0,
      tanyaGuides: ai.tanyaGuides || 0, tanyaFailed: ai.tanyaFailed || 0,
      tanyaRequestsToday: ai.tanyaRequestsToday || 0,
      costMonth: Math.round((ai.costMonth || 0) * 100) / 100, costPrevMonth: Math.round((ai.costPrevMonth || 0) * 100) / 100,
    },
  };
}
