// ── Learning with ────────────────────────────────────────────────────────────
// Friends who learn Chitas together and encourage each other. Kept small and
// private on purpose (the thinking: project doc "Learning partners"):
//   · up to 5 friends, invited by a link only: nobody can search for you
//   · friends see one thing, today's ring (which of the four you finished),
//     and how many days in a row you've BOTH finished. No history, no
//     missed days, no rankings.
//   · one tap sends an emoji (👏 🔥 💪 ❤️) or "Don't forget Chitas today".
//     Nothing is typed, so there's nothing to moderate.
// Both people must be signed in. Nothing here buzzes a phone yet (the app's
// reminders are local only): a friend's emoji shows the next time you open
// the app, and a reminder can also be texted (the share sheet).
//
// Firestore (firestore.rules, "Learning with", tested by tools/test-rules.mjs):
//   lw/<uid>          your card: n (first name), d (today's date), p (today's
//                     four, true/false), full (recent days you finished all
//                     four), with (friends' ids: only they can read it)
//   lwInvites/<code>  an invite link's code: from, n, to (who used it)
//   lwCheers/<id>     an emoji or reminder for a friend; id = from_to_date_kind,
//                     so each kind goes once a day; deleted once seen
// index.html loads this file only for someone who uses it (_lwTick), and
// calls tick() each time Home is drawn.

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const toast = (m, t) => { try { window.fire?.(m, t); } catch (e) {} };
const buzz = k => { try { window.haptic?.(k); } catch (e) {} };
const F = () => window._fsLive || null;
const waitFs = () => new Promise(res => { let n = 0; const t = setInterval(() => { if (F() || ++n > 60) { clearInterval(t); res(F()); } }, 150); });
const me = () => (typeof user !== 'undefined' && user.uid) || '';
const myName = () => { try { return (_myFirstName() || 'A friend').slice(0, 24); } catch (e) { return 'A friend'; } };
const todayISO = () => progressISO(appNow());
const MAX = 5;
const SECS = ['chumash', 'tehillim', 'tanya', 'rambam'];
const SEC_NAME = { chumash: 'Chumash', tehillim: 'Tehillim', tanya: 'Tanya', rambam: 'Rambam' };
const EMOJI = { clap: '👏', fire: '🔥', muscle: '💪', heart: '❤️' };
const NUDGE_TEXT = 'Don\'t forget Chitas today 🙂';
const SITE = () => /^https?:$/.test(location.protocol) ? location.origin + '/' : 'https://chitas.vercel.app/';
const newCode = () => { const a = 'abcdefghijkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint8Array(20)); return [...r].map(x => a[x % a.length]).join(''); };

// What we know: my card's friend list, and each friend's card
const S = { uid: '', with: [], friends: {}, unsubs: {}, mine: null, loaded: false, inv: null, cheersAt: 0, pubTimer: null, retryAt: 0 };

// ── Look ─────────────────────────────────────────────────────────────────────
function styles() {
  if ($('lw-styles')) return;
  const st = document.createElement('style'); st.id = 'lw-styles';
  st.textContent = `
#lw-row { margin:18px 0 4px; }
#lw-row .lw-list { display:flex; gap:14px; padding:4px 2px 2px; overflow-x:auto; scrollbar-width:none; }
#lw-row .lw-list::-webkit-scrollbar { display:none; }
.lw-f { flex:none; display:flex; flex-direction:column; align-items:center; gap:6px; width:64px; background:none; border:none; padding:0; font-family:var(--ui-font); cursor:pointer; -webkit-tap-highlight-color:transparent; }
.lw-f:active .lw-av { transform:scale(.94); }
.lw-f b { font-size:13.5px; font-weight:700; color:var(--t1); max-width:64px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.lw-f small { font-size:12px; color:var(--t3); font-weight:600; margin-top:-4px; white-space:nowrap; }
.lw-f small.ok { color:var(--c-rambam); }
.lw-av { position:relative; width:56px; height:56px; transition:transform .15s ease; }
.lw-av svg { position:absolute; inset:0; transform:rotate(-90deg); }
.lw-av span { position:absolute; inset:8px; border-radius:50%; background:var(--card2); display:flex; align-items:center; justify-content:center; font:800 17px var(--ui-font); color:var(--t2); }
.lw-add .lw-av span { background:none; border:1.5px dashed var(--t3); inset:4px; font-weight:500; font-size:24px; color:var(--t3); }
.lw-add b { color:var(--t3); font-weight:600; }
.lw-card .lw-av { width:84px; height:84px; margin:4px auto 8px; }
.lw-card .lw-av span { inset:12px; font-size:26px; }
.lw-card h3 { font:800 21px var(--ui-font); text-align:center; color:var(--t1); margin:0; }
.lw-card .st { font:500 15px/1.45 var(--ui-font); text-align:center; color:var(--t2); margin:4px 12px 0; }
.lw-card .parts { display:flex; justify-content:center; flex-wrap:wrap; gap:4px 12px; margin:12px 0 4px; font:600 13px var(--ui-font); color:var(--t3); }
.lw-card .parts span.no { opacity:.45; }
.lw-card .parts i { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:5px; vertical-align:1px; }
.lw-card .tog { font:500 13.5px var(--ui-font); text-align:center; color:var(--t3); margin:10px 0 2px; }
.lw-emo-l { font:600 13px var(--ui-font); color:var(--t3); text-align:center; margin-top:14px; }
.lw-emo { display:flex; justify-content:center; gap:10px; margin-top:12px; }
.lw-emo button { width:58px; height:58px; border-radius:50%; border:none; background:var(--card2); font-size:27px; cursor:pointer; transition:transform .2s cubic-bezier(.2,.9,.3,1.4), opacity .2s; }
.lw-emo button:active { transform:scale(.88); }
.lw-emo button.sent { transform:scale(1.12); box-shadow:0 0 0 2px var(--gold); }
.lw-emo button:disabled { opacity:.35; }
.lw-btn { width:100%; border:none; border-radius:14px; height:50px; font:700 15.5px var(--ui-font); background:var(--card2); color:var(--t1); cursor:pointer; margin-top:16px; }
.lw-btn.pri { background:var(--t1); color:var(--bg); }
.lw-btn:disabled { opacity:.55; }
.lw-link { display:block; margin:8px auto 0; background:none; border:none; color:var(--t2); font:600 14.5px var(--ui-font); text-decoration:underline; text-underline-offset:3px; padding:6px; cursor:pointer; }
.lw-link.red { color:var(--red, #c0392b); text-decoration:none; }
.lw-inv { padding:8px 0 18px; }
.lw-inv .ini { width:72px; height:72px; margin:0 auto 14px; border-radius:50%; background:var(--card2); display:flex; align-items:center; justify-content:center; font:800 28px var(--ui-font); color:var(--t2); }
.lw-card .lw-inv h3 { font-size:22px; }
.lw-card .lw-inv .st { margin-top:8px; }
.lw-card .si-who .ini { margin-left:0; width:26px; height:26px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; background:var(--card2); font:800 12px var(--ui-font); color:var(--t2); }
.lw-big { font-size:54px; text-align:center; margin:4px 0 2px; line-height:1.2; }
.lw-man { margin:8px 0 2px; }
.lw-man > div { display:flex; align-items:center; gap:12px; padding:8px 0; border-bottom:1px solid var(--border); }
.lw-man > div:last-child { border-bottom:none; }
.lw-man .lw-av { width:40px; height:40px; margin:0; }
.lw-man .lw-av span { inset:6px; font-size:14px; }
.lw-man b { flex:1; font:700 15px var(--ui-font); color:var(--t1); }
.lw-man button { background:none; border:none; color:var(--t3); font:600 14px var(--ui-font); cursor:pointer; padding:8px; }
`;
  document.head.appendChild(st);
}

// The four-part ring, in the sections' colours (as on the Home tab button)
function ring(p, size, w) {
  const r = size / 2 - w / 2 - 1, c = 2 * Math.PI * r, seg = c / 4, gap = 3.2;
  return '<svg viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">' + SECS.map((k, i) =>
    '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" style="stroke:var(--c-' + k + ')" stroke-opacity="' + (p && p[k] ? 1 : .2)
    + '" stroke-width="' + w + '" stroke-linecap="round" stroke-dasharray="' + (seg - gap - w * .9) + ' ' + c + '" stroke-dashoffset="' + (-(i * seg) - gap / 2) + '"/>').join('') + '</svg>';
}
const avatar = (name, p, size, w) => '<div class="lw-av">' + ring(p, size, w) + '<span>' + esc((name || '?')[0].toUpperCase()) + '</span></div>';

// ── Today, as a friend sees it ───────────────────────────────────────────────
// A card from an earlier day means nothing marked yet today. A card from a
// later day is a friend whose day starts before mine (they're east of me:
// Israel and New York, say), already on their next day. Of my today, their
// card still says only whether they finished all four (full); if they
// didn't, it doesn't say how far they got, so → null (unknown).
const ALL_FOUR = { chumash: true, tehillim: true, tanya: true, rambam: true };
function friendToday(f) {
  const t = todayISO();
  if (!f || !f.d || f.d < t) return {};
  if (f.d > t) return (f.full || []).includes(t) ? ALL_FOUR : null;
  return f.p || {};
}
// Their day ended before mine, without all four
const movedOn = f => friendToday(f) === null;
const countDone = p => SECS.filter(k => p[k]).length;
function restLabel() {
  const d = appNow();
  if (!isRestDay(d)) return '';
  return d.getDay() === 6 ? 'Shabbos' : 'Yom Tov';
}
function statusOf(f) {
  if (movedOn(f)) return { n: 0, short: 'Day over', long: 'It\'s already the next day where they are', over: true };
  const p = friendToday(f) || {}, n = countDone(p);
  if (n === 4) return { n, short: '✓ Done', long: 'Finished today\'s Chitas', ok: true };
  const rest = restLabel();
  if (n === 0 && rest) return { n, short: rest, long: rest };
  return { n, short: n + ' of 4', long: n ? n + ' of 4 so far today' : 'Not started yet today' };
}

// Days in a row you've both finished all four, counting back from today.
// Like the streak (js/progress.js): today counts once both are done but
// doesn't break it; Shabbos and Yom Tov never break it.
function myFullDays() {
  const today = appNow(), out = [];
  for (let back = 0; back < 60; back++) {
    const d = _addDays(today, -back);
    if (isChitasDay(dayDone(user, d, today))) out.push(progressISO(d));
  }
  return out;
}
function together(f) {
  if (!f) return 0;
  const mine = new Set(myFullDays()), theirs = new Set(f.full || []);
  if (f.d === todayISO() && countDone(f.p || {}) === 4) theirs.add(f.d);
  const today = appNow();
  let n = (mine.has(todayISO()) && theirs.has(todayISO())) ? 1 : 0;
  for (let back = 1; back < 60; back++) {
    const d = _addDays(today, -back), iso = progressISO(d);
    if (mine.has(iso) && theirs.has(iso)) n++;
    else if (!isRestDay(d)) break;
  }
  return n;
}

// ── My card ─────────────────────────────────────────────────────────────────
function myCard() {
  const today = appNow(), done = dayDone(user, today, today), p = {};
  SECS.forEach(k => { p[k] = !!(done && done[k]); });
  return { n: myName(), d: todayISO(), p, full: myFullDays() };
}
// Sent whenever it changes (a mark, a new day). Merged, so a friend who
// joined (added to `with` by their own write) is never written over.
function publish(now) {
  clearTimeout(S.pubTimer);
  S.pubTimer = setTimeout(async () => {
    const fs = F(); if (!fs || !me() || !S.loaded) return;   // not before we know whether the card exists
    const card = myCard(), key = 'chitas_lw_pub', sent = store.get(key, null), json = JSON.stringify([me(), card]);
    if (sent === json && S.mine) return;
    try {
      // A new card starts with no friends; an existing one keeps its list (never sent from here)
      await fs.setDoc(fs.doc(fs.db, 'lw', me()), { ...card, ...(S.mine ? {} : { with: [] }), t: fs.serverTimestamp() }, { merge: true });
      store.set(key, json);
    } catch (e) { console.warn('learning with:', e?.message); }
  }, now ? 0 : 1200);
}

// ── Watching: my card (who my friends are) and each friend's card ────────────
// Firestore's sign-in on this phone is ready, for the account the app shows
// (the app knows who you are from this phone's copy before Firebase does; a
// look before then is refused and would be read as "not friends")
const authOk = () => { const fb = window._fb; return !fb || !('_authUser' in fb) || fb._authUser?.uid === me(); };
// A look that failed (no connection, the phone's storage hiccupped, signed in
// a moment late) is tried again on the next tick, at most every 5 seconds.
// It never changes anyone's friends: only the server's answer does that.
function lost(key, e) {
  console.warn('learning with:', e?.code || e?.message);
  try { S.unsubs[key]?.(); } catch (x) {}
  delete S.unsubs[key];
  // "Not allowed" is a friend whose card doesn't list me (yet): look less often
  S.retryAt = Date.now() + (e?.code === 'permission-denied' && key !== 'mine' ? 60000 : 5000);
}
function watch() {
  const fs = F(); if (!fs || !me()) return;
  if (S.uid && S.uid !== me()) stop();
  if (!authOk()) { clearTimeout(S.authTimer); S.authTimer = setTimeout(() => { if (me()) { watch(); render(); } }, 1500); return; }
  S.uid = me();
  if (!S.unsubs.mine) S.unsubs.mine = fs.onSnapshot(fs.doc(fs.db, 'lw', S.uid), snap => {
    // Only the server's answer counts for "no card yet" (a phone's own copy may just not have it)
    if (!snap.exists() && snap.metadata?.fromCache) return;
    S.mine = snap.exists() ? snap.data() : null;
    S.loaded = true;
    const list = (S.mine?.with || []).slice(0, MAX);
    const known = store.get('chitas_lw_known', null);
    S.with = list;
    // friends who've gone: stop watching them
    for (const uid in S.unsubs) if (uid !== 'mine' && !list.includes(uid)) { try { S.unsubs[uid](); } catch (e) {} delete S.unsubs[uid]; delete S.friends[uid]; }
    if (!known) store.set('chitas_lw_known', list);
    watchFriends();
    if (!S.healed && !snap.metadata?.fromCache) { S.healed = true; heal(); }
    publish(!S.mine);
    render();
  }, e => lost('mine', e));
  else watchFriends();
}
function watchFriends() {
  const fs = F(); if (!fs) return;
  const known = store.get('chitas_lw_known', null);
  S.with.forEach(uid => {
    if (S.unsubs[uid]) return;
    S.unsubs[uid] = fs.onSnapshot(fs.doc(fs.db, 'lw', uid), s => {
      const d = s.exists() ? s.data() : null;
      // Only the server's word counts, never this phone's old copy.
      // Their card is gone (they deleted their account): off my card too.
      if (!d) { if (!s.metadata?.fromCache) drop(uid, true); return; }
      // Their card doesn't list me: not shown, but kept. Someone who stops takes
      // themselves off my card (see drop), so this is a slip on their side,
      // which their phone puts right (heal) the next time it opens.
      if (!(d.with || []).includes(S.uid)) { if (S.friends[uid]) { delete S.friends[uid]; render(); } return; }
      const was = S.friends[uid];
      S.friends[uid] = d;
      if (!was && known && !known.includes(uid)) { toast(d.n + ' joined you in Learning with 🎉', 'done'); buzz('done'); }
      if (!was) store.set('chitas_lw_known', [...new Set([...(store.get('chitas_lw_known', []) || []), uid])]);
      render();
    }, e => lost(uid, e));
  });
}
// Friends whose card lists me, but mine lost them (an older version of this
// file took a friend off when a look failed): put them back. Someone I chose
// to stop learning with isn't, even if taking me off their card didn't go through.
async function heal() {
  const fs = F(); if (!fs || !me() || !fs.query) return;
  try {
    const res = await fs.getDocs(fs.query(fs.collection(fs.db, 'lw'), fs.where('with', 'array-contains', me())));
    const stopped = store.get('chitas_lw_stopped', []) || [], back = [];
    S.with.filter(u => stopped.includes(u)).forEach(u => drop(u, false));   // a stop that didn't finish
    res.forEach(d => {
      if (d.id === me() || (S.with.includes(d.id) && !stopped.includes(d.id))) return;
      if (stopped.includes(d.id)) drop(d.id, false);   // taking me off their card didn't go through: again
      else back.push(d.id);
    });
    const room = back.slice(0, Math.max(0, MAX - S.with.length));
    if (room.length) await fs.updateDoc(fs.doc(fs.db, 'lw', me()), { with: fs.arrayUnion(...room), t: fs.serverTimestamp() });
  } catch (e) { console.warn('learning with, heal:', e?.code || e?.message); }
}
function stop() {
  for (const k in S.unsubs) { try { S.unsubs[k](); } catch (e) {} }
  S.unsubs = {}; S.friends = {}; S.with = []; S.mine = null; S.uid = ''; S.loaded = false; S.healed = false;
}
// Stopping (theyLeft false): me off their card first, then them off mine, so
// a stop cut short never looks like a slip that heal would undo. theyLeft:
// their account is gone, so only my card changes.
async function drop(uid, theyLeft) {
  const fs = F(); if (!fs || !me()) return;
  const K = 'chitas_lw_stopped', list = () => store.get(K, []) || [];
  let done = true;
  if (!theyLeft) {
    store.set(K, [...new Set([...list(), uid])]);   // until both writes are through
    try { await fs.updateDoc(fs.doc(fs.db, 'lw', uid), { with: fs.arrayRemove(me()) }); } catch (e) { done = e?.code === 'permission-denied'; }   // denied: already off it
  }
  try { await fs.updateDoc(fs.doc(fs.db, 'lw', me()), { with: fs.arrayRemove(uid), t: fs.serverTimestamp() }); } catch (e) { done = false; }
  if (!theyLeft && done) store.set(K, list().filter(u => u !== uid));
}

// ── Home: the "Learning with" row under the four ─────────────────────────────
function render() {
  const el = $('lw-row'); if (!el) return;
  const on = !isGuest() && S.with.length > 0 && (typeof dayOffset === 'undefined' || dayOffset === 0);
  el.hidden = !on;
  try { _lwProfileVal(); } catch (e) {}
  if (!on) { el.innerHTML = ''; return; }
  styles();
  const items = S.with.map(uid => {
    const f = S.friends[uid];
    if (!f) return '<button type="button" class="lw-f" disabled>' + avatar('·', {}, 56, 4) + '<b>&nbsp;</b><small>&nbsp;</small></button>';
    const s = statusOf(f);
    return '<button type="button" class="lw-f" onclick="_lw.friend(\'' + uid + '\')" aria-label="' + esc(f.n + ', ' + s.long) + '">'
      + avatar(f.n, friendToday(f) || {}, 56, 4) + '<b>' + esc(f.n) + '</b><small' + (s.ok ? ' class="ok"' : '') + '>' + esc(s.short) + '</small></button>';
  }).join('');
  const add = S.with.length < MAX ? '<button type="button" class="lw-f lw-add" onclick="_lw.invite()"><div class="lw-av"><span>+</span></div><b>Invite</b></button>' : '';
  el.innerHTML = '<p class="lbl">Learning with</p><div class="lw-list">' + items + add + '</div>';
}

// ── Cards (the same message-style card as the sign-in message) ──────────────
function card(html) {
  styles();
  closeCard(true);
  const m = document.createElement('div');
  m.id = 'lw-card'; m.className = 'si-back';
  m.onclick = e => { if (e.target === m) closeCard(); };
  m.innerHTML = '<div class="si-card lw-card" role="dialog" aria-modal="true">' + html + '</div>';
  document.body.appendChild(m);
  return m;
}
function closeCard(now) {
  const m = $('lw-card'); if (!m) return;
  if (now) { m.remove(); return; }
  m.classList.add('out'); setTimeout(() => m.remove(), 230);
}
const emojiRow = uid => '<div class="lw-emo">' + Object.entries(EMOJI).map(([k, e]) =>
  '<button type="button" data-k="' + k + '"' + (sentToday(uid, k) ? ' class="sent"' : '') + ' onclick="_lw.send(\'' + uid + '\',\'' + k + '\',this)" aria-label="Send ' + e + '">' + e + '</button>').join('') + '</div>';
const partsLine = p => '<div class="parts">' + SECS.map(k => '<span' + (p[k] ? '' : ' class="no"') + '><i style="' + (p[k] ? 'background:var(--c-' + k + ')' : 'box-shadow:inset 0 0 0 1.5px var(--c-' + k + ')') + '"></i>' + SEC_NAME[k] + '</span>').join('') + '</div>';

// A friend, tapped on Home
function friend(uid) {
  const f = S.friends[uid]; if (!f) return;
  const p = friendToday(f) || {}, s = statusOf(f), t = together(f), rest = restLabel();
  const tog = t >= 2 ? '<p class="tog">You\'ve both learned ' + t + ' days in a row</p>' : t === 1 && s.ok && isChitasDay(dayDone(user, appNow(), appNow())) ? '<p class="tog">You both finished today</p>' : '';
  const nudge = !s.ok && !rest && !s.over;   // no reminder for a day that's already over for them
  card(avatar(f.n, p, 84, 5) + '<h3>' + esc(f.n) + '</h3><p class="st">' + esc(s.long) + '</p>' + (s.over ? '' : partsLine(p)) + tog
    + (nudge ? '<button type="button" class="lw-btn pri" id="lw-nudge" onclick="_lw.nudge(\'' + uid + '\')"' + (sentToday(uid, 'nudge') ? ' disabled>Reminder sent ✓' : '>Send a reminder') + '</button>' : '<p class="lw-emo-l">Send ' + esc(f.n) + '</p>')
    + emojiRow(uid)
    + '<button type="button" class="lw-link" id="lw-more" onclick="_lw.more(\'' + uid + '\')" style="text-decoration:none;color:var(--t3)">More</button>');
}
function more(uid) {
  const f = S.friends[uid], b = $('lw-more'); if (!f || !b) return;
  b.outerHTML = '<button type="button" class="lw-link red" onclick="_lw.leave(\'' + uid + '\')">Stop learning with ' + esc(f.n) + '</button>';
}
async function leave(uid) {
  const n = S.friends[uid]?.n || 'them';
  closeCard();
  await drop(uid, false);
  toast('You\'re no longer learning with ' + n);
}

// Sending: an emoji, or a reminder (once each a day, the rules see to that)
const sentKey = 'chitas_lw_sent';
function sentToday(uid, k) { return (store.get(sentKey, {})[todayISO()] || []).includes(uid + '_' + k); }
function markSent(uid, k) { const all = store.get(sentKey, {}), d = todayISO(); store.set(sentKey, { [d]: [...(all[d] || []), uid + '_' + k] }); }
async function put(uid, k) {
  const fs = F(); if (!fs || !me()) return 'off';
  if (sentToday(uid, k)) return 'again';
  const d = todayISO();
  try {
    await fs.setDoc(fs.doc(fs.db, 'lwCheers', me() + '_' + uid + '_' + d + '_' + k), { from: me(), to: uid, n: myName(), k, d, t: fs.serverTimestamp() });
    markSent(uid, k); return 'ok';
  } catch (e) { markSent(uid, k); return /permission/i.test(e?.code || e?.message || '') ? 'again' : 'off'; }
}
async function send(uid, k, btn) {
  const n = S.friends[uid]?.n || 'your friend';
  buzz('select');
  btn?.classList.add('sent');
  const r = await put(uid, k);
  if (r === 'ok') toast('Sent ' + EMOJI[k] + ' to ' + n);
  else if (r === 'again') toast('You already sent ' + n + ' ' + EMOJI[k] + ' today');
  else { btn?.classList.remove('sent'); toast('Didn\'t send. Check your connection.'); }
}
async function nudge(uid) {
  const n = S.friends[uid]?.n || 'your friend', b = $('lw-nudge');
  if (b) b.disabled = true;
  const r = await put(uid, 'nudge');
  if (r === 'off') { if (b) b.disabled = false; toast('Didn\'t send. Check your connection.'); return; }
  buzz('done');
  if (b) b.outerHTML = '<p class="st" style="margin-top:14px">Sent. ' + esc(n) + ' will see it next time they open Chitas.</p>'
    + (navigator.share ? '<button type="button" class="lw-link" onclick="_lw.text()">Also text it to ' + esc(n) + '</button>' : '');
}
async function text() { try { await navigator.share({ text: NUDGE_TEXT }); } catch (e) {} }

// ── Inviting ─────────────────────────────────────────────────────────────────
function invite() {
  if (S.with.length >= MAX) { toast('You\'re learning with ' + MAX + ' friends, the most there can be'); return; }
  card('<h3 style="margin-top:6px">Keep up Chitas with a friend</h3>'
    + '<p class="st" style="margin:6px 6px 0">See when each other finishes today</p>'
    + '<p class="st" style="margin:10px 6px 0;font-size:14px;color:var(--t3)">Send a friend a link. Once they join, that\'s all either of you sees: whether the other finished today\'s Chitas.</p>'
    + '<p class="tog" style="margin-top:12px">Up to ' + MAX + ' friends · you can stop anytime</p>'
    + (isGuest()
      ? '<button type="button" class="lw-btn pri" onclick="_lw.signIn(\'invite\')">Sign in to invite</button><p class="tog">You both need to be signed in, so the app knows who\'s who.</p>'
      : '<button type="button" class="lw-btn pri" id="lw-send" onclick="_lw.sendInvite()">Send invite link</button>')
    + '<button type="button" class="si-later" onclick="_lw.close()">Not now</button>');
}
async function sendInvite() {
  const fs = F(), b = $('lw-send'); if (!fs || !me()) return;
  if (b) b.disabled = true;
  const code = newCode();
  try {
    const has = S.mine || (await fs.getDoc(fs.doc(fs.db, 'lw', me()))).exists();
    if (!has) await fs.setDoc(fs.doc(fs.db, 'lw', me()), { ...myCard(), with: [], t: fs.serverTimestamp() }, { merge: true });
    await fs.setDoc(fs.doc(fs.db, 'lwInvites', code), { from: me(), n: myName(), to: null, t: fs.serverTimestamp() });
  } catch (e) { if (b) b.disabled = false; toast('Couldn\'t make an invite. Check your connection.'); return; }
  if (!user.lw) { user.lw = true; saveUser(); }
  watch();
  // with/index.html gives the link its picture, then opens ?with=<code>
  const url = SITE() + 'with/?c=' + code, txt = 'Want to learn Chitas together? Tap to join me:';
  let shared = false;
  try { if (navigator.share) { await navigator.share({ text: txt, url }); shared = true; } } catch (e) { /* closed the share sheet */ }
  if (!shared && !navigator.share) {
    try { await navigator.clipboard.writeText(txt + ' ' + url); toast('Invite link copied. Paste it to a friend.'); }
    catch (e) { prompt('Send this link to a friend', url); }
  }
  closeCard();
  if (shared) toast('Invite sent. They\'ll show up on Home once they join.', 'done');
}

// Opening a friend's invite link (?with=<code>)
async function openLink(code) {
  if (!/^[a-z0-9]{16,32}$/.test(code || '')) return;
  const fs = await waitFs();
  if (!fs) { toast('Couldn\'t open the invite. Check your connection.'); return; }
  let inv = null;
  try { const s = await fs.getDoc(fs.doc(fs.db, 'lwInvites', code)); inv = s.exists() ? s.data() : null; } catch (e) {}
  if (!inv) { store.set('chitas_lw_join', null); toast('That invite link doesn\'t work anymore. Ask for a new one.'); return; }
  if (inv.from === me()) { store.set('chitas_lw_join', null); toast('That\'s your own invite. Send it to a friend.'); return; }
  if (S.with.includes(inv.from)) { store.set('chitas_lw_join', null); toast('You\'re already learning with ' + inv.n); return; }
  if (inv.to && inv.to !== me()) { store.set('chitas_lw_join', null); toast('That invite was already used. Ask ' + inv.n + ' for a new one.'); return; }
  // Plain, not a made-up text in the friend's voice (they just sent a real one with the link)
  card('<div class="lw-inv"><span class="ini">' + esc((inv.n || '?')[0].toUpperCase()) + '</span>'
    + '<h3>' + esc(inv.n) + ' invited you</h3>'
    + '<p class="st">Keep up Chitas together. You\'ll each see when the other finishes today, and nothing else.</p></div>'
    + '<button type="button" class="lw-btn pri" id="lw-join" onclick="_lw.join(\'' + code + '\')">Learn with ' + esc(inv.n) + '</button>'
    + '<button type="button" class="si-later" onclick="_lw.notNow()">Not now</button>');
  S.inv = { code, ...inv };
}
function notNow() { store.set('chitas_lw_join', null); closeCard(); }
async function join(code) {
  if (isGuest()) { store.set('chitas_lw_join', code); closeCard(true); signIn('join'); return; }
  const fs = F(); if (!fs) return;
  const b = $('lw-join'); if (b) b.disabled = true;
  let inv = S.inv && S.inv.code === code ? S.inv : null;
  if (!inv) { try { const s = await fs.getDoc(fs.doc(fs.db, 'lwInvites', code)); inv = s.exists() ? s.data() : null; } catch (e) {} }
  store.set('chitas_lw_join', null);
  if (!inv || inv.from === me()) { closeCard(); return; }
  if (S.with.length >= MAX) { closeCard(); toast('You\'re learning with ' + MAX + ' friends, the most there can be'); return; }
  try {
    const batch = fs.writeBatch(fs.db);
    batch.update(fs.doc(fs.db, 'lwInvites', code), { to: me() });
    batch.update(fs.doc(fs.db, 'lw', inv.from), { with: fs.arrayUnion(me()), j: code });
    batch.set(fs.doc(fs.db, 'lw', me()), { ...myCard(), with: fs.arrayUnion(inv.from), t: fs.serverTimestamp() }, { merge: true });
    await batch.commit();
  } catch (e) {
    console.warn('learning with, join:', e?.message);
    closeCard();
    toast('Couldn\'t join. The invite may be used, or ' + (inv.n || 'your friend') + ' has ' + MAX + ' friends already.');
    return;
  }
  store.set('chitas_lw_known', [...new Set([...(store.get('chitas_lw_known', []) || []), inv.from])]);
  store.set('chitas_lw_stopped', (store.get('chitas_lw_stopped', []) || []).filter(u => u !== inv.from));
  if (!S.with.includes(inv.from)) S.with = [...S.with, inv.from];
  if (!user.lw) { user.lw = true; saveUser(); }
  closeCard();
  buzz('done');
  toast('You\'re learning with ' + inv.n + ' 🎉', 'done');
  watch(); watchFriends(); render();
}
function signIn(next) {
  if (next === 'invite') store.set('chitas_lw_after', 'invite');
  closeCard(true);
  try { openSignIn('with'); } catch (e) {}
}

// ── Profile: "Learning with" → your friends, and inviting ───────────────────
function manage() {
  if (isGuest() || !S.with.length) { invite(); return; }
  const rows = S.with.map(uid => {
    const f = S.friends[uid] || { n: '…' };
    return '<div>' + avatar(f.n, friendToday(f) || {}, 40, 3.5) + '<b>' + esc(f.n) + '</b><button type="button" onclick="_lw.leaveAsk(\'' + uid + '\',this)">Stop</button></div>';
  }).join('');
  card('<h3 style="margin-top:6px">Learning with</h3><p class="st">They see when you\'ve finished today, and nothing else.</p>'
    + '<div class="lw-man">' + rows + '</div>'
    + (S.with.length < MAX ? '<button type="button" class="lw-btn pri" onclick="_lw.invite()">Invite a friend</button>' : '')
    + '<button type="button" class="si-later" onclick="_lw.close()">Close</button>');
}
function leaveAsk(uid, b) {
  if (b.dataset.sure) { b.closest('div').remove(); drop(uid, false); toast('You\'re no longer learning with ' + (S.friends[uid]?.n || 'them')); return; }
  b.dataset.sure = '1'; b.textContent = 'Stop? Tap again'; b.style.color = 'var(--red, #c0392b)';
}

// ── Emoji and reminders that came for me ────────────────────────────────────
async function cheers() {
  const fs = F(); if (!fs || !me()) return;
  if (Date.now() - S.cheersAt < 60000) return;
  S.cheersAt = Date.now();
  let got = [];
  try {
    const snap = await fs.getDocs(fs.query(fs.collection(fs.db, 'lwCheers'), fs.where('to', '==', me())));
    snap.forEach(d => got.push({ id: d.id, ...d.data() }));
  } catch (e) { return; }
  if (!got.length) return;
  // Wait for Home to be free (nothing else open), then show them once
  let tries = 0;
  const t = setInterval(() => {
    if (++tries > 120) { clearInterval(t); return; }
    if (tries < 2 || (typeof _remAskFree === 'function' && !_remAskFree()) || $('lw-card')) return;
    clearInterval(t);
    showCheers(got);
    got.forEach(c => fs.deleteDoc(fs.doc(fs.db, 'lwCheers', c.id)).catch(() => {}));
  }, 1000);
}
function leftToday() {
  const done = dayDone(user, appNow(), appNow()) || {};
  return SECS.filter(k => !done[k]);
}
function showCheers(list) {
  const by = {};
  list.sort((a, b) => (a.d || '').localeCompare(b.d || '')).forEach(c => { (by[c.from] = by[c.from] || { n: c.n, k: [] }).k.push(c.k); });
  const froms = Object.keys(by), left = leftToday();
  const nudged = froms.some(f => by[f].k.includes('nudge')) && left.length && !restLabel();
  const one = froms.length === 1 ? by[froms[0]] : null;
  const emojis = ks => ks.filter(k => EMOJI[k]).map(k => EMOJI[k]).join(' ');
  let body = '';
  if (one) {
    const e = emojis(one.k);
    if (e) body += '<p class="lw-big">' + e + '</p><p class="st">' + (isChitasDay(dayDone(user, appNow(), appNow())) ? 'for finishing today\'s Chitas' : 'from ' + esc(one.n)) + '</p>';
    if (one.k.includes('nudge') && nudged) body += '<div class="si-msgs" style="margin-top:' + (e ? 12 : 0) + 'px"><p class="si-bub">' + esc(NUDGE_TEXT) + '</p></div>';
  } else {
    body += '<div class="si-msgs">' + froms.map(f => {
      const e = emojis(by[f].k), nd = by[f].k.includes('nudge') && nudged;
      return '<p class="si-bub"><b>' + esc(by[f].n) + '</b> ' + (e ? e : '') + (nd ? (e ? ' · ' : '') + esc(NUDGE_TEXT) : '') + '</p>';
    }).filter(Boolean).join('') + '</div>';
  }
  if (nudged) body += '<p class="tog">Left today: ' + left.map(k => SEC_NAME[k]).join(', ') + '</p>';
  const back = one && S.with.includes(froms[0]) ? emojiRow(froms[0]) : '';
  const head = one ? '<div class="si-who"><span class="ini">' + esc((one.n || '?')[0].toUpperCase()) + '</span><b>' + esc(one.n) + '</b><span>Learning with</span></div>' : '<div class="si-who"><b>Learning with</b></div>';
  card(head + body + back
    + (nudged ? '<button type="button" class="lw-btn pri" onclick="_lw.close();openChabadPanel(\'' + left[0] + '\')">Open ' + SEC_NAME[left[0]] + '</button>' : '')
    + '<button type="button" class="si-later" onclick="_lw.close()">Close</button>');
  buzz('select');
}

// ── Each time Home is drawn ──────────────────────────────────────────────────
export function tick() {
  if (isGuest()) { if (S.uid) stop(); render(); return; }
  if (!F()) { waitFs().then(f => f && tick()); return; }
  const join = store.get('chitas_lw_join', null);
  if (join) { store.set('chitas_lw_join', null); openLink(join); }
  if (store.get('chitas_lw_after', null) === 'invite') { store.set('chitas_lw_after', null); setTimeout(invite, 600); }
  if (Date.now() >= S.retryAt) watch();
  publish();
  render();
  cheers();
}
export { openLink, invite, manage };

window._lw = { friend, more, leave, leaveAsk, send, nudge, text, invite, sendInvite, join, notNow, signIn, manage, close: () => closeCard(), tick,
  // for tests
  _S: S, _together: together, _statusOf: statusOf };
