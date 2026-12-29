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
  for (const k in all) if (ISO.test(k) && !isNaN(new Date(k + 'T12:00:00Z'))) days[k] = appMarks(all[k]);
  return days;
}
// A section counted from a sefer (the app's "Learning from a sefer", js/sefer.js:
// chumash_s beside chumash) wasn't learned in the app: left out, so these
// numbers stay about using the app
function appMarks(day) {
  if (!day || typeof day !== 'object') return day;
  const out = { ...day };
  for (const id of SECTIONS) if (out[id + '_s'] === true) { delete out[id]; }
  for (const k in out) if (k.endsWith('_s')) delete out[k];
  return out;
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
    sefer: users.filter(u => u.sefer === true).length,   // count some sections from a sefer (js/sefer.js)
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
    insights: insights(users, today),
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

// ── Deeper numbers (Dec 2026): who comes and goes, how often, what they learn ──
// Still only counts: a number of people, days or chapters, never who.
const MAIN = new Set([...SECTIONS, 'rambam_c1', 'rambam_c2', 'rambam_c3']);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SEC_NAME = { chumash: 'Chumash', tehillim: 'Tehillim', tanya: 'Tanya', rambam: 'Rambam' };
const LANG_DEFAULT = { chumash: 'both', tehillim: 'he', tanya: 'both', rambam: 'both' };
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const pctOf = (a, b) => b ? Math.round(a / b * 100) : null;
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);

export function insights(users, today) {
  const people = users.map(u => {
    const days = daysOf(u);
    const learned = Object.keys(days).filter(d => d <= today && Object.values(days[d] || {}).some(Boolean)).sort();
    return { u, days, learned, set: new Set(learned), first: learned[0] || null, last: learned.at(-1) || null };
  });
  const any = (p, from, to) => p.learned.some(d => d >= from && d <= to);

  // Every day for 90 days: who learned, who did all four, who learned for the first time, each section
  const from90 = addDays(today, -89);
  const daily = Array.from({ length: 90 }, (_, i) => ({ date: addDays(from90, i), learned: 0, chitas: 0, new: 0, chumash: 0, tehillim: 0, tanya: 0, rambam: 0 }));
  const di = Object.fromEntries(daily.map((d, i) => [d.date, i]));
  for (const p of people) for (const d of p.learned) {
    if (!(d in di)) continue;
    const row = daily[di[d]], day = p.days[d];
    row.learned++;
    if (isChitas(day)) row.chitas++;
    if (d === p.first) row.new++;
    for (const id of SECTIONS) if (day[id]) row[id]++;
  }

  // How sticky: the average day's learners against everyone who learned this month
  const last = n => daily.slice(-n);
  const avg = rows => rows.length ? Math.round(rows.reduce((t, r) => t + r.learned, 0) / rows.length * 10) / 10 : 0;
  const active30 = people.filter(p => any(p, addDays(today, -29), today));
  const avg7 = avg(last(7)), avg30 = avg(last(30));
  const sticky = { avgDay7: avg7, avgDay30: avg30, monthly: active30.length, pct: pctOf(avg7, active30.length) };

  // Which days of the week: the average number who learned on each, the last 8 full weeks (not today)
  const wk = WEEKDAYS.map(day => ({ day, total: 0, n: 0 }));
  for (let i = 1; i <= 56; i++) {
    const d = addDays(today, -i), w = new Date(d + 'T12:00:00Z').getUTCDay();
    wk[w].n++; wk[w].total += people.filter(p => p.set.has(d)).length;
  }
  const weekdays = wk.map(w => ({ day: w.day, avg: w.n ? Math.round(w.total / w.n * 10) / 10 : 0 }));

  // How often, the last 30 days: of those who learned, on how many days
  const freq = { '1 day': 0, '2–3 days': 0, '4–7 days': 0, '8–14 days': 0, '15–24 days': 0, '25–30 days': 0 };
  const from30 = addDays(today, -29);
  for (const p of active30) {
    const k = p.learned.filter(d => d >= from30).length;
    freq[k >= 25 ? '25–30 days' : k >= 15 ? '15–24 days' : k >= 8 ? '8–14 days' : k >= 4 ? '4–7 days' : k >= 2 ? '2–3 days' : '1 day']++;
  }

  // Who's coming and going, week by week (7-day spans ending today): new, kept from the week before,
  // came back after a break, and lost (learned the week before, not this one)
  const flow = Array.from({ length: 8 }, (_, i) => {
    const to = addDays(today, -7 * (7 - i)), from = addDays(to, -6), pto = addDays(from, -1), pfrom = addDays(pto, -6);
    const r = { from, to, active: 0, new: 0, kept: 0, back: 0, lost: 0 };
    for (const p of people) {
      const now = any(p, from, to), before = any(p, pfrom, pto);
      if (now) { r.active++; if (p.first >= from) r.new++; else if (before) r.kept++; else r.back++; }
      else if (before) r.lost++;
    }
    return r;
  });
  // Everyone, right now
  const t7 = addDays(today, -6), p7 = addDays(today, -13);
  const now = { new: 0, regular: 0, back: 0, slipping: 0, quiet: 0, gone: 0, never: 0 };
  for (const p of people) {
    if (!p.last) now.never++;
    else if (p.last >= t7) now[p.first >= t7 ? 'new' : any(p, p7, addDays(today, -7)) ? 'regular' : 'back']++;
    else if (p.last >= p7) now.slipping++;
    else if (p.last >= addDays(today, -59)) now.quiet++;
    else now.gone++;
  }

  // How far people get: accounts, then learned once, 3 days, 7, 30, a day of all four, a week's streak
  const longest = p => Math.max(p.u.longestStreak || 0, p.u.streak || 0);
  const funnel = [
    ['Have an account', people.length],
    ['Learned at least once', people.filter(p => p.first).length],
    ['Learned on 3+ days', people.filter(p => p.learned.length >= 3).length],
    ['Learned on 7+ days', people.filter(p => p.learned.length >= 7).length],
    ['Learned on 30+ days', people.filter(p => p.learned.length >= 30).length],
    ['Did all four in a day', people.filter(p => p.learned.some(d => isChitas(p.days[d]))).length],
    ['Had a 7-day streak', people.filter(p => longest(p) >= 7).length],
  ].map(([label, n]) => ({ label, n }));

  // The first days: of people who started (first learned) in the last 90 days
  const back = (lo, hi) => {
    const ok = people.filter(p => p.first && p.first >= from90 && daysBetween(p.first, today) >= hi);
    const yes = ok.filter(p => p.learned.some(d => { const k = daysBetween(p.first, d); return k >= lo && k <= hi; })).length;
    return { people: ok.length, back: yes, pct: pctOf(yes, ok.length) };
  };
  const starters = people.filter(p => p.first && p.first >= from90);
  const firstDay = starters.length ? Math.round(starters.reduce((t, p) => t + SECTIONS.filter(id => p.days[p.first][id]).length, 0) / starters.length * 10) / 10 : null;
  const firsts = { started: starters.length, sectionsFirstDay: firstDay, nextDay: back(1, 1), week: back(1, 7), week2: back(7, 13), month: back(28, 34) };

  // What a learning day holds (the four, last 30 days): the usual mixes, and how many reach each section
  const combos = {}, reach = Object.fromEntries(SECTIONS.map(id => [SEC_NAME[id], 0]));
  let partialRambam = 0, rambamDays = 0;
  for (const p of active30) {
    const seen = new Set();
    for (const d of p.learned) {
      if (d < from30) continue;
      const day = p.days[d], has = SECTIONS.filter(id => day[id]);
      if (rambamChaps(day) > 0) { rambamDays++; if (!day.rambam) partialRambam++; }
      has.forEach(id => seen.add(id));
      if (!has.length) continue;
      const k = has.length === 4 ? 'All four' : has.map(id => SEC_NAME[id]).join(' + ') + (has.length === 1 ? ' only' : '');
      combos[k] = (combos[k] || 0) + 1;
    }
    seen.forEach(id => reach[SEC_NAME[id]]++);
  }
  const top = Object.entries(combos).sort((a, b) => b[1] - a[1]);
  const mixes = Object.fromEntries(top.slice(0, 6));
  if (top.length > 6) mixes['Other mixes'] = top.slice(6).reduce((t, [, v]) => t + v, 0);

  // More learning: who added a sefer, and who actually marked it (30 days)
  const extra = {};
  for (const p of people) {
    for (const id of p.u.extraTracks || []) (extra[id] = extra[id] || { added: 0, people: 0, days: 0 }).added++;
    const used = {};
    for (const d of p.learned) {
      if (d < from30) continue;
      for (const id in p.days[d]) if (!MAIN.has(id) && p.days[d][id]) used[id] = (used[id] || 0) + 1;
    }
    for (const id in used) { const e = extra[id] = extra[id] || { added: 0, people: 0, days: 0 }; e.people++; e.days += used[id]; }
  }

  // Review, by section (30 days)
  const rev = Object.fromEntries(SECTIONS.map(id => [id, { n: 0, right: 0, asked: 0 }]));
  let reviewers = 0;
  for (const u of users) {
    const rv = reviewsOf(u); let did = false;
    for (const d in rv) {
      if (d < from30 || d > today) continue;
      for (const sec in rv[d] || {}) for (const level of ['quick', 'deep']) {
        const r = rv[d][sec]?.[level];
        if (r == null || r === false || !rev[sec]) continue;
        did = true; rev[sec].n++;
        if (typeof r === 'object' && r.n) { rev[sec].right += r.r || 0; rev[sec].asked += r.n; }
      }
    }
    if (did) reviewers++;
  }
  const reviewBySection = Object.fromEntries(SECTIONS.map(id => [SEC_NAME[id], { n: rev[id].n, rightPct: pctOf(rev[id].right, rev[id].asked) }]));

  // Streaks: the best going now, the best ever, and the middle one among those going
  const alive = people.filter(p => p.set.has(today) || p.set.has(addDays(today, -1))).map(p => p.u.streak || 0).filter(s => s > 0);
  const best = { Now: { '1–2': 0, '3–6': 0, '7–13': 0, '14–29': 0, '30+': 0 } };
  for (const s of alive) best.Now[s >= 30 ? '30+' : s >= 14 ? '14–29' : s >= 7 ? '7–13' : s >= 3 ? '3–6' : '1–2']++;
  const streaks = { going: alive.length, median: median(alive), bestNow: alive.length ? Math.max(...alive) : 0,
    bestEver: people.reduce((m, p) => Math.max(m, longest(p)), 0), now: best.Now };

  // Everyone together, ever (from the counts each account keeps)
  const life = { psalmChaps: 0, tanyaChaps: 0, rambamChaps: 0, learningDays: 0, fullDays: 0 };
  for (const p of people) {
    const l = p.u.lifetime || {};
    life.psalmChaps += +l.psalmChaps || 0; life.tanyaChaps += +l.tanyaChaps || 0; life.rambamChaps += +l.rambamChaps || 0;
    life.learningDays += p.learned.length; life.fullDays += p.learned.filter(d => isChitas(p.days[d])).length;
  }

  // Where this week's learners are (from the device each account saved)
  const devicesActive = { 'iPhone app': 0, 'Android app': 0, 'Website': 0, 'Not known yet': 0 };
  for (const p of people) if (any(p, t7, today)) devicesActive[{ ios: 'iPhone app', android: 'Android app', web: 'Website' }[p.u.device] || 'Not known yet']++;

  // The language each section is read in (accounts whose reading choices have synced; unset = the app's default)
  const withPrefs = users.filter(u => u.prefs && typeof u.prefs === 'object' && Object.keys(u.prefs).length);
  const language = Object.fromEntries(SECTIONS.map(id => {
    const c = { Hebrew: 0, English: 0, Both: 0 };
    for (const u of withPrefs) { const v = u.prefs['chitas_lang_' + id]?.v || LANG_DEFAULT[id]; c[{ he: 'Hebrew', en: 'English' }[v] || 'Both']++; }
    return [SEC_NAME[id], c];
  }));

  return {
    daily, sticky, weekdays, freq, flow, now, funnel, firsts, mixes, reach, rambam: { days: rambamDays, partial: partialRambam },
    extra, reviewBySection, reviewers, streaks, life, devicesActive, language: { known: withPrefs.length, bySection: language },
  };
}
// Rambam chapters learned on a day (js/progress.js rambamChaptersDone)
function rambamChaps(day) {
  if (!day) return 0;
  if (day.rambam) return 3;
  const n = ['rambam_c1', 'rambam_c2', 'rambam_c3'].filter(k => day[k]).length;
  return n === 3 ? 0 : n;
}
