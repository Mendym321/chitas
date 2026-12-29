// The add-ons people can put on Home (Edit Home → the shelf, or +): small
// blocks in the same colour-tile family as Chitas (js/home-layout.js places
// them; this file draws them). Dec 2026.
//
// Shabbos times — the next candle lighting where you are, from Hebcal (the
//   same source the app uses for the parsha). Hebcal lights 18 minutes before
//   sunset (40 in Jerusalem), as Chabad.org does. Only candle lighting is
//   shown, never a time we haven't checked. A second night of Yom Tov says
//   "after", since those candles are lit after nightfall. Your place (a city
//   from Hebcal's list, or your phone's location) is kept in
//   chitas_shabbos_place and goes to your other devices with your choices.
// Special days — the next day of the Chabad year (Yud Shvat, Yud-Alef Nissan,
//   Gimmel Tammuz, Yud-Tes Kislev…) and the Yomim Tovim, counted from the
//   phone's own Hebrew calendar (Intl), so it needs no network.
// Siyum HaRambam — days to the next siyum on your track (3 chapters or 1),
//   from the app's own Rambam schedule (RAMBAM_BOOK_SPANS), and where you are
//   in the book.
// Your year — your full days of Chitas since Rosh Hashanah, a dot for each week.

const _wgEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const _wgToday = () => { try { return appNow(); } catch (e) { return new Date(); } };
const _wgDayName = d => d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
const _wgHeb = d => {
  const p = {};
  new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)).forEach(x => { p[x.type] = x.value; });
  return { day: +p.day, month: p.month, year: p.year };
};
const _wgDaysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
const _wgIn = n => n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : 'In ' + n + ' days';

function homeAddonsDraw(on) {
  (on || []).forEach(id => { try { (_WG_DRAW[id] || (() => {}))(); } catch (e) { console.warn('add-on ' + id + ':', e?.message); } });
}
const _WG_DRAW = { shabbos: _wgShabbos, days: _wgDays, siyum: _wgSiyum, year: _wgYear };
const _wgBox = id => document.getElementById('wg-' + id);
// A tap on an add-on (not while editing) does its one thing
function _wgTap(id, fn) {
  const el = _wgBox(id);
  if (!el || el._tap) return;
  el._tap = true;
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  el.addEventListener('click', () => { if (!window._hmArr) fn(); });
  el.addEventListener('keydown', e => { if (!window._hmArr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fn(); } });
}

// ── Shabbos times ───────────────────────────────────────────────────────────
const WG_PLACE = 'chitas_shabbos_place';
// "Use my location" keeps only a rough place: 0.05° (about 5 km north–south;
// even in the far north each square is over 3 km², so not a precise location).
// Candle lighting moves by seconds within it.
const _wgRough = x => Math.round(x * 20) / 20;
function _wgPlace() {
  try {
    const p = JSON.parse(localStorage.getItem(WG_PLACE) || 'null');
    if (!p || !(p.id || (p.lat != null && p.lng != null))) return null;
    if (!p.id && (_wgRough(p.lat) !== p.lat || _wgRough(p.lng) !== p.lng)) {   // one saved finer before
      p.lat = _wgRough(p.lat); p.lng = _wgRough(p.lng);
      localStorage.setItem(WG_PLACE, JSON.stringify(p));
      try { _prefsSoon(); } catch (e) {}
    }
    return p;
  } catch (e) { return null; }
}
const _wgPlaceQuery = p => p.id ? 'geonameid=' + encodeURIComponent(p.id) : 'latitude=' + p.lat + '&longitude=' + p.lng + '&tzid=' + encodeURIComponent(p.tzid || Intl.DateTimeFormat().resolvedOptions().timeZone);
// "2027-01-01T16:21:00-05:00" → "4:21" and "PM": the place's own clock, as Hebcal gives it
const _wgClock = iso => { const [h, m] = iso.slice(11, 16).split(':').map(Number); return { t: ((h + 11) % 12 + 1) + ':' + String(m).padStart(2, '0'), ap: h < 12 ? 'AM' : 'PM' }; };
const _wgAt = iso => new Date(iso).getTime();
let _wgShabbosFetching = null;
async function _wgShabbosWeek(p, from) {
  const key = 'chitas_shabbos_cache';
  const tag = _wgPlaceQuery(p) + '|' + from.toISOString().slice(0, 10);
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.tag === tag) return c.items; } catch (e) {}
  const url = 'https://www.hebcal.com/shabbat?cfg=json&M=on&' + _wgPlaceQuery(p) + '&gy=' + from.getFullYear() + '&gm=' + (from.getMonth() + 1) + '&gd=' + from.getDate();
  const r = await fetch(url);
  if (!r.ok) throw new Error('Hebcal ' + r.status);
  const j = await r.json();
  const items = (j.items || []).filter(i => i.category === 'candles' || i.category === 'havdalah').map(i => ({ c: i.category, d: i.date, memo: i.memo || '' }));
  try { localStorage.setItem(key, JSON.stringify({ tag, items })); } catch (e) {}
  return items;
}
async function _wgShabbos() {
  const el = _wgBox('shabbos');
  if (!el) return;
  _wgTap('shabbos', openShabbosPlace);
  const p = _wgPlace();
  if (!p) {
    el.innerHTML = '<p class="wg-k">Shabbos</p><p class="wg-big wg-set">Candle lighting</p><p class="wg-s">Tap to choose your city</p>' + _WG_CANDLE;
    return;
  }
  if (!el.innerHTML) el.innerHTML = '<p class="wg-k">Shabbos</p><p class="wg-big">&nbsp;</p><p class="wg-s">' + _wgEsc(p.name) + '</p>' + _WG_CANDLE;
  if (_wgShabbosFetching) return;
  _wgShabbosFetching = (async () => {
    const now = Date.now();
    let items = await _wgShabbosWeek(p, new Date());
    // Past this week's last time (Motzaei Shabbos): next week
    if (!items.some(i => _wgAt(i.d) > now)) { const n = new Date(); n.setDate(n.getDate() + 3); items = await _wgShabbosWeek(p, n); }
    const candles = items.filter(i => i.c === 'candles');
    const next = candles.find(i => _wgAt(i.d) > now);
    const lastLit = [...candles].reverse().find(i => _wgAt(i.d) <= now);
    const end = lastLit && items.find(i => i.c === 'havdalah' && _wgAt(i.d) > _wgAt(lastLit.d));
    const place = _wgEsc(String(p.name).split(',')[0]);
    // Lit, and Shabbos (or Yom Tov) not over yet, with no more candles before it ends: just the wish
    if (lastLit && end && _wgAt(end.d) > now && (!next || _wgAt(next.d) > _wgAt(end.d))) {
      const yt = new Date(lastLit.d.slice(0, 10) + 'T12:00:00').getDay() !== 5 || _WG_YT.test(lastLit.memo);
      el.innerHTML = '<p class="wg-k">' + (yt ? 'Yom Tov' : 'Shabbos') + '</p><p class="wg-big wg-wish">' + (yt ? 'Good Yom Tov' : 'Good Shabbos') + '</p><p class="wg-s">' + place + '</p>' + _WG_CANDLE;
      return;
    }
    if (!next) { el.innerHTML = '<p class="wg-k">Shabbos</p><p class="wg-big wg-set">—</p><p class="wg-s">' + place + '</p>' + _WG_CANDLE; return; }
    const day = new Date(next.d.slice(0, 10) + 'T12:00:00');
    const prev = candles[candles.indexOf(next) - 1];
    const after = prev && _wgDaysBetween(new Date(prev.d.slice(0, 10) + 'T12:00:00'), day) === 1;   // a second night: lit after nightfall
    const isShabbos = day.getDay() === 5 && !_WG_YT.test(next.memo);
    const k = isShabbos ? 'Shabbos' : 'Yom Tov';
    const c = _wgClock(next.d);
    el.innerHTML = '<p class="wg-k">' + k + '</p><p class="wg-big">' + c.t + '<small>' + c.ap + '</small></p>'
      + '<p class="wg-s">' + (after ? 'Light candles after' : 'Candle lighting') + ' · ' + day.toLocaleDateString('en-US', { weekday: 'long' }) + '<br>' + place + '</p>' + _WG_CANDLE;
  })().catch(e => {
    console.warn('Shabbos times:', e?.message);
    if (el.querySelector('.wg-big')?.innerHTML === '&nbsp;') el.querySelector('.wg-big').textContent = '—';
  }).finally(() => { _wgShabbosFetching = null; });
}
// Hebcal's name for the day the candles are for, when it's a Yom Tov
const _WG_YT = /^(erev |pesach|shavuot|sukkot|rosh hashana|yom kippur|shmini|simchat)/i;
const _WG_CANDLE = '<svg class="wg-candle" width="22" height="30" viewBox="0 0 22 30" aria-hidden="true"><path d="M11 1c2.6 3.4 4.2 5.2 4.2 7.8a4.2 4.2 0 0 1-8.4 0C6.8 6.2 8.4 4.4 11 1z" fill="#F2C14E"/><rect x="7.5" y="14.5" width="7" height="14" rx="2" fill="currentColor" opacity=".9"/></svg>';

// Choosing the place: a city from Hebcal's list, or the phone's location
function openShabbosPlace() {
  document.getElementById('wg-place')?.remove();
  const p = _wgPlace();
  const m = document.createElement('div');
  m.id = 'wg-place';
  m.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:flex-end;justify-content:center;';
  m.onclick = e => { if (e.target === m) m.remove(); };
  m.innerHTML = '<div class="ps-modal-sheet" style="max-height:85vh;"><div class="ps-modal-header" style="display:flex;justify-content:space-between;align-items:center;">'
    + '<div><p class="ps-modal-title">Shabbos times</p><p class="ps-modal-sub">' + (p ? 'For ' + _wgEsc(p.name) : 'Where are you for Shabbos?') + '</p></div>'
    + '<button onclick="document.getElementById(\'wg-place\')?.remove()" class="ps-modal-close" aria-label="Close">×</button></div>'
    + '<div style="overflow-y:auto;flex:1;padding:16px 20px 22px;">'
    + '<input type="text" id="wg-place-q" placeholder="Type your city" autocomplete="off" aria-label="Your city">'
    + '<div id="wg-place-list" class="wg-place-list"></div>'
    + '<button type="button" class="wg-here" onclick="_wgPlaceHere()"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Use my location</button>'
    + '<p class="wg-foot">Candle lighting from Hebcal: 18 minutes before sunset (40 in Jerusalem), as on Chabad.org.</p>'
    + '</div></div>';
  document.body.appendChild(m);
  const q = m.querySelector('#wg-place-q'), list = m.querySelector('#wg-place-list');
  let t = null;
  q.addEventListener('input', () => {
    clearTimeout(t);
    const s = q.value.trim();
    if (s.length < 2) { list.innerHTML = ''; return; }
    t = setTimeout(async () => {
      try {
        const r = await fetch('/api/sefaria-calendar?places=' + encodeURIComponent(s));
        const j = await r.json();
        if (q.value.trim() !== s) return;
        list.innerHTML = (j || []).filter(x => x.id && x.value).slice(0, 7).map(x => '<button type="button" data-id="' + _wgEsc(x.id) + '" data-name="' + _wgEsc(x.value) + '">' + _wgEsc(x.value) + '</button>').join('')
          || '<p class="wg-none">No city by that name. Try a nearby city.</p>';
      } catch (e) { list.innerHTML = '<p class="wg-none">Couldn\'t look that up. Check your connection.</p>'; }
    }, 220);
  });
  list.addEventListener('click', e => {
    const b = e.target.closest('button[data-id]');
    if (b) _wgPlaceSet({ id: b.dataset.id, name: b.dataset.name });
  });
}
function _wgPlaceSet(p) {
  try { localStorage.setItem(WG_PLACE, JSON.stringify(p)); localStorage.removeItem('chitas_shabbos_cache'); } catch (e) {}
  try { _prefsSoon(); } catch (e) {}
  document.getElementById('wg-place')?.remove();
  const el = _wgBox('shabbos');
  if (el) el.innerHTML = '';
  _wgShabbos();
}
function _wgPlaceHere() {
  const list = document.getElementById('wg-place-list');
  if (!navigator.geolocation) { if (list) list.innerHTML = '<p class="wg-none">This phone can\'t share its location here. Type your city instead.</p>'; return; }
  if (list) list.innerHTML = '<p class="wg-none">Finding where you are…</p>';
  navigator.geolocation.getCurrentPosition(pos => {
    // Rounded (see _wgRough): plenty for candle lighting, and keeps where you are private
    const lat = _wgRough(pos.coords.latitude), lng = _wgRough(pos.coords.longitude);
    _wgPlaceSet({ lat, lng, tzid: Intl.DateTimeFormat().resolvedOptions().timeZone, name: 'Where you are' });
  }, () => { if (list) list.innerHTML = '<p class="wg-none">No location allowed. Type your city instead.</p>'; }, { timeout: 15000, maximumAge: 3600e3 });
}

// ── Special days ────────────────────────────────────────────────────────────
// [Hebrew month as the phone's calendar names it, day, name]. Purim is in
// Adar II in a leap year (the phone names the months Adar I and Adar II then).
const WG_DAYS = [
  ['Tishri', 1, 'Rosh Hashanah'], ['Tishri', 10, 'Yom Kippur'], ['Tishri', 15, 'Sukkos'], ['Tishri', 22, 'Shemini Atzeres'],
  ['Kislev', 19, 'Yud-Tes Kislev'], ['Kislev', 25, 'Chanukah'], ['Tevet', 24, 'Chof-Daled Teves'],
  ['Shevat', 10, 'Yud Shvat'], ['Adar', 14, 'Purim'], ['Adar II', 14, 'Purim'],
  ['Nisan', 11, 'Yud-Alef Nissan'], ['Nisan', 15, 'Pesach'], ['Iyar', 18, 'Lag BaOmer'], ['Sivan', 6, 'Shavuos'],
  ['Tamuz', 3, 'Gimmel Tammuz'], ['Tamuz', 12, 'Yud-Beis Tammuz'], ['Av', 20, 'Chof Av'], ['Elul', 18, 'Chai Elul'],
];
// The next special days from today: [{ name, date, n (days away) }]
function wgNextDays(count, from) {
  const today = from || _wgToday(), out = [];
  for (let i = 0; i < 400 && out.length < count; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 12);
    const h = _wgHeb(d);
    const hit = WG_DAYS.find(([m, day]) => m === h.month && day === h.day);
    if (hit) out.push({ name: hit[2], date: d, n: i, heb: h.day + ' ' + (typeof hebMonthSpelling === 'function' ? hebMonthSpelling(h.month) : h.month) });
  }
  return out;
}
function _wgDays() {
  const el = _wgBox('days');
  if (!el) return;
  _wgTap('days', openSpecialDays);
  const [a, b] = wgNextDays(2);
  if (!a) { el.innerHTML = ''; return; }
  el.innerHTML = '<p class="wg-k">' + _wgEsc(a.name) + '</p><p class="wg-big">' + (a.n <= 1 ? _wgIn(a.n) : a.n + '<small>days</small>') + '</p>'
    + '<p class="wg-s">' + _wgDayName(a.date) + '<br>' + _wgEsc(a.heb) + '</p>'
    + (b ? '<p class="wg-then">Then ' + _wgEsc(b.name) + ' · ' + b.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + '</p>' : '');
}
function openSpecialDays() {
  document.getElementById('wg-days-sheet')?.remove();
  const m = document.createElement('div');
  m.id = 'wg-days-sheet';
  m.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:flex-end;justify-content:center;';
  m.onclick = e => { if (e.target === m) m.remove(); };
  m.innerHTML = '<div class="ps-modal-sheet" style="max-height:85vh;"><div class="ps-modal-header" style="display:flex;justify-content:space-between;align-items:center;">'
    + '<div><p class="ps-modal-title">Coming up</p></div><button onclick="document.getElementById(\'wg-days-sheet\')?.remove()" class="ps-modal-close" aria-label="Close">×</button></div>'
    + '<div style="overflow-y:auto;flex:1;padding:14px 20px 22px;"><div class="ml-card">'
    + wgNextDays(10).map(x => '<div class="ml-r" style="cursor:default"><span class="ml-x"><span class="ml-n">' + _wgEsc(x.name) + '</span><span class="ml-p">' + _wgDayName(x.date) + ' · ' + _wgEsc(x.heb) + '</span></span><span class="wg-n">' + (x.n <= 1 ? _wgIn(x.n) : x.n + ' days') + '</span></div>').join('')
    + '</div></div></div>';
  document.body.appendChild(m);
}

// ── Siyum HaRambam ──────────────────────────────────────────────────────────
// From the app's Rambam schedule: on your track (3 chapters a day, or 1), the
// book you're in, the day of it, and the next day the last book ends.
function wgSiyum(from) {
  if (typeof RAMBAM_BOOK_SPANS === 'undefined' || typeof _isoDay !== 'function') return null;
  const t = (typeof user !== 'undefined' && user.rambamTrack === '1') ? 'one' : 'three';
  const spans = RAMBAM_BOOK_SPANS[t], last = RAMBAM_BOOK_NAMES.length - 1;
  const i = _isoDay(progressISO(from || _wgToday()));
  const now = spans.find(([s, e]) => s <= i && i <= e);
  const end = spans.find(([, e, b]) => b === last && e >= i);
  if (!now || !end) return null;
  const prevEnd = [...spans].reverse().find(([, e, b]) => b === last && e < i);
  const start = prevEnd ? prevEnd[1] + 1 : spans[0][0];
  const date = new Date(Date.UTC(2025, 0, 1) + end[1] * 86400000);
  return {
    track: t, book: RAMBAM_BOOK_NAMES[now[2]], day: i - now[0] + 1, of: now[1] - now[0] + 1,
    n: end[1] - i, date: new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12),
    done: (i - start) / Math.max(1, end[1] - start + 1),
  };
}
function _wgSiyum() {
  const el = _wgBox('siyum');
  if (!el) return;
  _wgTap('siyum', () => { try { openChabadPanel('rambam'); } catch (e) {} });
  const s = wgSiyum();
  if (!s) { el.innerHTML = '<p class="wg-k">Siyum HaRambam</p><p class="wg-s">Not in the app\'s schedule yet.</p>'; return; }
  el.innerHTML = '<p class="wg-k">Siyum HaRambam</p><p class="wg-big">' + (s.n <= 1 ? _wgIn(s.n) : 'In ' + s.n + '<small>days</small>') + '</p>'
    + '<p class="wg-s">' + _wgEsc(s.book) + ' · day ' + s.day + ' of ' + s.of + '<span class="wg-wide-only"><br>' + _wgDayName(s.date) + ' · ' + (s.track === 'one' ? '1 chapter' : '3 chapters') + ' a day</span></p>'
    + '<div class="wg-bar"><i style="width:' + Math.round(Math.min(1, Math.max(0, s.done)) * 100) + '%"></i></div>';
}

// ── Your year ───────────────────────────────────────────────────────────────
// Since Rosh Hashanah: your full days of Chitas, and a dot for each week of the
// year, darker the more full days it had
function wgYear(from) {
  const today = from || _wgToday();
  let rh = null;
  for (let i = 0; i < 400; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i, 12);
    const h = _wgHeb(d);
    if (h.month === 'Tishri' && h.day === 1) { rh = d; break; }
  }
  if (!rh) return null;
  const days = _wgDaysBetween(rh, today) + 1, weeks = [];
  let full = 0;
  for (let i = 0; i < days; i++) {
    const d = new Date(rh.getFullYear(), rh.getMonth(), rh.getDate() + i, 12);
    const ok = typeof isChitasDay === 'function' && isChitasDay(dayDone(user, d, today));
    if (ok) full++;
    const w = Math.floor(i / 7);
    weeks[w] = (weeks[w] || 0) + (ok ? 1 : 0);
  }
  return { full, weeks, year: _wgHeb(today).year, total: 51 };
}
function _wgYear() {
  const el = _wgBox('year');
  if (!el) return;
  _wgTap('year', () => { try { switchTab('stats'); } catch (e) {} });
  const y = wgYear();
  if (!y) { el.innerHTML = ''; return; }
  const dots = [];
  for (let w = 0; w < Math.max(y.total, y.weeks.length); w++) {
    const n = y.weeks[w];
    dots.push('<i class="' + (n == null ? 'f0' : n >= 7 ? 'l3' : n >= 4 ? 'l2' : n >= 1 ? 'l1' : 'l0') + '"></i>');
  }
  el.innerHTML = '<p class="wg-k">Your year · ' + _wgEsc(y.year) + '</p><p class="wg-line"><b>' + y.full + '</b> full ' + (y.full === 1 ? 'day' : 'days') + ' of Chitas since Rosh Hashanah</p>'
    + '<div class="wg-dots" aria-hidden="true">' + dots.join('') + '</div>';
}

// Shabbos times and the days move with the clock: drawn again when the app comes back
document.addEventListener('visibilitychange', () => { if (!document.hidden) try { homeAddonsDraw(homeLayout().addons); } catch (e) {} });

homeLayoutApply();
