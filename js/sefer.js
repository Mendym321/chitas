// Learning from a sefer (Profile › Learning from a sefer)
// ─────────────────────────────────────────────────────────────────────────────
// For someone who learns some of Chitas from a sefer, not in the app (a user's
// idea, Dec 2026: "the progress can't show what I learned in a sefer"). Each
// section chosen counts as learned every day from the day it was chosen, with a
// small "From sefer" label on its tile. Tapping its tick asks "Not done yet?";
// a day left not done waits on the "To catch up" card under the four, with no
// 7-day limit, until "Learned it". Days before the choice are never touched.
//
// The rules (which days to fill in, which are owed) are in js/progress.js
// (seferFillPlan, seferOwed, isSeferMark), tested in tools/test-progress.mjs.
// Here: the choice, filling in the days, and what Today shows.
//
// The choice is a reading choice: localStorage chitas_sefer = { chumash:
// "2026-12-29", … }, and signed in it goes to your other devices with the rest
// (_PREF_KEYS). Days counted from the sefer don't celebrate, don't ask for
// anything, don't come with reminders, and the admin page doesn't count them
// as using the app.

const SEFER_KEY = 'chitas_sefer';
const SEFER_BOOK = '<svg class="sf-book" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 5.5C4.5 4 8 4 12 6c4-2 7.5-2 10-.5V19c-2.5-1.5-6-1.5-10 .5-4-2-7.5-2-10-.5z"/><path d="M12 6v13.5"/></svg>';

function seferChoice() {
  let v = null;
  try { v = JSON.parse(localStorage.getItem(SEFER_KEY) || 'null'); } catch (e) {}
  const out = {};
  if (v && typeof v === 'object') for (const id of SECTION_IDS) if (seferStart(v, id)) out[id] = v[id];
  return out;
}
const seferOn = id => !!seferChoice()[id];
const seferAny = () => Object.keys(seferChoice()).length > 0;
function _seferSave(c) {
  try { Object.keys(c).length ? localStorage.setItem(SEFER_KEY, JSON.stringify(c)) : localStorage.removeItem(SEFER_KEY); } catch (e) {}
}

// Signed in, the account's marks must have arrived before anything is filled
// in, or a day marked "not done yet" on another device would be counted again
var _seferCloudSeen = false;

// Count today and every day since the choice that has no mark yet. Quietly:
// no toast, no celebration. Returns whether anything changed.
function seferFill() {
  if (!user) return false;
  if (user.uid && !_seferCloudSeen) return false;
  const c = seferChoice();
  if (!Object.keys(c).length) return false;
  if (!user.days) user.days = daysFrom(user);
  const plan = seferFillPlan(user.days, c, dateISO(appNow()));
  if (!plan.length) return false;
  const add = {};
  for (const [iso, id] of plan) {
    const d = (user.days[iso] = user.days[iso] || {});
    d[id] = true; d[id + '_s'] = true;
    (add[iso] = add[iso] || {})[id] = true; add[iso][id + '_s'] = true;
  }
  if (user.uid && window._fb?.addRecords) window._fb.addRecords(user.uid, add, {});
  _applyDays(); recalcStreak(); saveUser();
  return true;
}
// After the choice changed (here or on another device): fill in, redraw
function seferRefresh() {
  seferFill();
  try { _refreshUI(); } catch (e) {}
  try { if (schedule && !_busy()) renderSectionsForOffset(_viewedISO()); } catch (e) {}
  _seferProfileVal();
  try { _reminderSig = null; _syncReminders(); } catch (e) {}
}

// ── Today ────────────────────────────────────────────────────────────────────
// The label on a tile counted from the sefer (in the Review pill's place)
function seferPill(id) {
  return '<span class="stile-rv done sf-pill">' + SEFER_BOOK + 'From sefer</span>';
}
// Its tick: ask before taking it off
function seferAsk(id, iso) {
  const name = schedule?.[id]?.label || id, today = iso === dateISO(appNow());
  const when = today ? 'today' : _dayName(_offsetOf(iso)).toLowerCase() === 'yesterday' ? 'yesterday' : 'on ' + _dayName(_offsetOf(iso));
  _seferSheet('sefer-ask', name + ' ' + (today ? 'today' : _dayName(_offsetOf(iso))),
    'Counted from your sefer. If you haven\'t learned it ' + when + ' yet, mark it not done. It waits on your catch-up list until you do.',
    '<button type="button" class="sf-btn" onclick="seferNotYet(\'' + id + '\',\'' + iso + '\')">Not done yet</button>'
    + '<button type="button" class="sf-btn sf-btn-2" onclick="_seferClose(\'sefer-ask\')">Keep it as learned</button>');
}
function seferNotYet(id, iso) {
  _seferClose('sefer-ask');
  if (iso === dateISO(appNow())) unmarkDone(id);
  else unmarkDonePast(id, iso);
}
// From the catch-up card: learned now, any day since the choice
function seferCaughtUp(id, iso) {
  if (!SECTION_IDS.includes(id)) return;
  try { _logTanya(id, iso); } catch (e) {}
  _changeDay(iso, day => { day[id] = true; });
  fire('Nice! ' + (schedule?.[id]?.label || '') + ' caught up.', 'done');
  renderSectionsForOffset(_viewedISO());
}

// The "To catch up" card under the four (Today only)
function seferOweDraw() {
  const el = document.getElementById('sefer-owe');
  if (!el) return;
  const owed = dayOffset === 0 && seferAny() ? seferOwed(user.days || {}, seferChoice(), dateISO(appNow())) : [];
  if (!owed.length) { el.hidden = true; el.innerHTML = ''; return; }
  const SHOW = 6, name = id => id === 'rambam' && user.rambamTrack === 'm' ? 'Sefer HaMitzvos' : (schedule?.[id]?.label || id);
  const when = iso => { const o = _offsetOf(iso); const n = _dayName(o); return o < -6 ? n : n + ', ' + new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  el.innerHTML = '<p class="sf-owe-k">' + SEFER_BOOK + 'To catch up</p>'
    + owed.slice(0, SHOW).map(o => '<div class="sf-ow"><i style="background:var(--c-' + o.id + ')"></i><span><b>' + escapeHtml(name(o.id)) + '</b><small>' + escapeHtml(when(o.iso)) + '</small></span>'
      + '<button type="button" onclick="seferCaughtUp(\'' + o.id + '\',\'' + o.iso + '\')">Learned it</button></div>').join('')
    + (owed.length > SHOW ? '<p class="sf-more">And ' + (owed.length - SHOW) + ' more</p>' : '');
  el.hidden = false;
}

// ── Profile › Learning from a sefer ─────────────────────────────────────────
function _seferProfileVal() {
  const el = document.getElementById('ps-sefer-val');
  if (!el) return;
  const on = SECTION_IDS.filter(seferOn);
  el.textContent = !on.length ? 'Off' : on.length === 4 ? 'All four' : on.map(id => id === 'rambam' && user?.rambamTrack === 'm' ? 'Sefer HaMitzvos' : schedule?.[id]?.label || id[0].toUpperCase() + id.slice(1)).join(', ');
}
function openSeferSettings() {
  _seferSheet('sefer-set', 'Learning from a sefer',
    'Pick what you learn from a sefer. Each one counts as learned every day, so your progress shows your real learning. Missed a day? Tap its tick to mark it not done, and it waits for you until you catch up.',
    '<div class="tpm-list" id="sefer-rows"></div><p class="tpm-empty" id="sefer-note" style="margin-top:12px;"></p>');
  _seferDrawRows();
}
function _seferDrawRows() {
  const box = document.getElementById('sefer-rows');
  if (!box) return;
  const c = seferChoice(), names = { chumash: 'Chumash', tehillim: 'Tehillim', tanya: 'Tanya', rambam: user?.rambamTrack === 'm' ? 'Sefer HaMitzvos' : 'Rambam' };
  const since = iso => { const o = _offsetOf(iso); return o === 0 ? 'Counted from today' : 'Counted since ' + new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  box.innerHTML = SECTION_IDS.map(id => '<div class="tpm-row"><i class="sf-dot" style="background:var(--c-' + id + ')"></i><div class="tpm-who"><p>' + names[id] + '</p>' + (c[id] ? '<p>' + since(c[id]) + '</p>' : '') + '</div>'
    + '<button type="button" role="switch" class="ml-sw" aria-checked="' + !!c[id] + '" aria-label="' + names[id] + ' from a sefer" onclick="seferToggle(\'' + id + '\')"></button></div>').join('');
  const note = document.getElementById('sefer-note');
  if (note) note.textContent = 'It starts the day you turn it on. Days before stay as they are, and turning it off keeps the days already counted (today\'s tick comes off, to learn here). No reminders come for these.';
}
function seferToggle(id) {
  const c = seferChoice();
  const off = !!c[id];
  if (off) delete c[id]; else c[id] = dateISO(appNow());
  _seferSave(c);
  // Turned off to learn it in the app: today's automatic tick goes too, so
  // today is there to learn and mark (the days before keep theirs)
  if (off && isSeferMark(user.done, id)) _changeDay(dateISO(appNow()), day => { day[id] = false; day[id + '_s'] = false; if (id === 'rambam') clearRambamChapters(day); });
  try { _prefsSoon(); } catch (e) {}
  _seferDrawRows();
  seferRefresh();
}

// One small sheet, the app's own pop-up look
function _seferSheet(mid, title, sub, body) {
  document.getElementById(mid)?.remove();
  const m = document.createElement('div');
  m.id = mid;
  m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:flex-end;justify-content:center;';
  m.onclick = e => { if (e.target === m) m.remove(); };
  m.innerHTML = '<div class="ps-modal-sheet" role="dialog" aria-modal="true" aria-labelledby="' + mid + '-t" style="max-height:90vh;">'
    + '<div class="ps-modal-header" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">'
    +   '<p class="ps-modal-title" id="' + mid + '-t">' + escapeHtml(title) + '</p>'
    +   '<button type="button" onclick="_seferClose(\'' + mid + '\')" class="ps-modal-close" aria-label="Close">×</button>'
    + '</div><div style="overflow-y:auto;flex:1;padding:4px 20px 24px;"><p class="sf-sub">' + escapeHtml(sub) + '</p>' + body + '</div></div>';
  document.body.appendChild(m);
}
function _seferClose(mid) { document.getElementById(mid)?.remove(); }
