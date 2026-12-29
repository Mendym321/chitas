// Edit Home: each person can put Home's blocks in the order they like, make
// some bigger or smaller, hide the ones they don't use, and add a few extras
// (Dec 2026).
//
// Home is in blocks (.hb in #hb-list, index.html): the week, Chitas, Learning
// with friends, Review, Hayom Yom and More learning, and the add-ons people
// can put on it (js/home-addons.js: Shabbos times, special days, Siyum
// HaRambam, your year). Chitas is always there: it can move and change size,
// never hide. What shows only when it matters (the dedication, the Omer,
// Welcome back, Nittel, Friday's Shnayim Mikra) goes with Chitas, so it's
// never lost by hiding something.
//
// Editing works like the iPhone's Home Screen (mendel: "learn from Apple"):
// hold any block (or tap Edit Home at the foot) and the blocks wiggle. Tap a
// block for its menu: its sizes, as little pictures, and Remove from Home. The
// − on a corner asks before it removes. Hold and drag a block to move it; the
// others slide out of its way. What's off Home waits in a shelf along the
// bottom: tap one to put it back. + opens the full gallery, with Roomy /
// Compact and, at its foot, Reset Home layout. Done ends it.
//
// Sizes: Chitas Big (the four colour tiles) or Small (one row of four); Hayom
// Yom a few lines or one; each More learning sefer Small (two across) or Big
// (a full colour tile, first in the row); the add-ons Small (half the width,
// two side by side) or Wide. "Compact" sets Chitas and Hayom Yom small and
// puts More learning three across, in one tap.
//
// The layout is kept in localStorage (chitas_home_layout) and, signed in, goes
// to your other devices with your reading choices (_PREF_KEYS in index.html).
// The default is no key at all, so Reset just removes it.

const HB_KEY = 'chitas_home_layout';
const HB_ORDER = ['week', 'chitas', 'friends', 'review', 'hayomYom', 'more'];
const HB_ADDONS = ['shabbos', 'days', 'siyum', 'year'];
const HB_ALL = HB_ORDER.concat(HB_ADDONS);
const HB_NAMES = {
  week: 'Your week', chitas: 'Chitas', friends: 'Learning with friends', review: 'Review', hayomYom: 'Hayom Yom', more: 'More learning',
  shabbos: 'Shabbos times', days: 'Special days', siyum: 'Siyum HaRambam', year: 'Your year',
};
// What a block is, said in the shelf and the gallery (and in an empty block while editing)
const HB_EMPTY = {
  week: 'The last 7 days as rings', friends: 'Shows once you learn with a friend',
  review: 'Shows when questions are ready', hayomYom: "Today's few lines", more: 'The learning you add beyond Chitas',
  shabbos: 'Candle lighting where you are', days: 'Days to the next special day',
  siyum: 'Days to the next Siyum HaRambam', year: 'Your full days of Chitas this year',
};
// The sizes each block comes in, as [value, name]; the first is the smaller
const HB_SIZES = {
  chitas: [['small', 'Small'], ['big', 'Big']],
  hayomYom: [['one', 'One line'], ['few', 'A few lines']],
  shabbos: [['half', 'Small'], ['wide', 'Wide']],
  days: [['half', 'Small'], ['wide', 'Wide']],
  siyum: [['half', 'Small'], ['wide', 'Wide']],
};
const HB_HALF_FIRST = ['shabbos', 'days'];   // added small, side by side (until a size is chosen)

function homeLayout() {
  let L = null;
  try { L = JSON.parse(localStorage.getItem(HB_KEY) || 'null'); } catch (e) {}
  if (!L || typeof L !== 'object') L = {};
  const order = (Array.isArray(L.order) ? L.order : []).filter((id, i, a) => HB_ALL.includes(id) && a.indexOf(id) === i);
  HB_ORDER.forEach(id => { if (!order.includes(id)) order.splice(Math.min(HB_ORDER.indexOf(id), order.length), 0, id); });
  HB_ADDONS.forEach(id => { if (!order.includes(id)) order.push(id); });
  const list = (v, ok) => (Array.isArray(v) ? v : []).filter((x, i, a) => typeof x === 'string' && ok(x) && a.indexOf(x) === i);
  return {
    order,
    hidden: list(L.hidden, id => HB_ORDER.includes(id) && id !== 'chitas'),
    addons: list(L.addons, id => HB_ADDONS.includes(id)),
    half: list(L.half, id => HB_ADDONS.includes(id)),
    sized: list(L.sized, id => HB_ADDONS.includes(id)),
    chitas: L.chitas === 'small' ? 'small' : 'big',
    hy: L.hy === 'one' ? 'one' : 'few',
    ml3: !!L.ml3,
    big: list(L.big, () => true),
  };
}
const _hbOff = (L, id) => HB_ADDONS.includes(id) ? !L.addons.includes(id) : L.hidden.includes(id);
const _hbIsDefault = L => L.order.join() === HB_ALL.join() && !L.hidden.length && !L.addons.length && L.chitas === 'big' && L.hy === 'few' && !L.ml3 && !L.big.length;
function _hbSave(L) {
  try { _hbIsDefault(L) ? localStorage.removeItem(HB_KEY) : localStorage.setItem(HB_KEY, JSON.stringify(L)); } catch (e) {}
  try { _prefsSoon(); } catch (e) {}   // to your other devices
  homeLayoutApply();
}
const _hbBlock = id => document.querySelector('#hb-list > .hb[data-hb="' + id + '"]');
const _hbSize = (L, id) => id === 'chitas' ? L.chitas : id === 'hayomYom' ? L.hy : HB_SIZES[id] ? (L.half.includes(id) ? 'half' : 'wide') : null;

// Put Home in the person's order, sizes and choices
function homeLayoutApply() {
  const list = document.getElementById('hb-list'), tab = document.getElementById('tab-learn');
  if (!list || !tab) return;
  const L = homeLayout();
  // The add-ons' blocks are made the first time they're needed
  HB_ADDONS.forEach(id => {
    if (_hbBlock(id) || _hbOff(L, id)) return;
    list.insertAdjacentHTML('beforeend', '<div class="hb hb-addon" data-hb="' + id + '"><div class="wg wg-' + id + '" id="wg-' + id + '"></div></div>');
  });
  // What's off Home goes to the end, so the first one that shows is :first-child (index.html's CSS)
  L.order.filter(id => !_hbOff(L, id)).concat(L.order.filter(id => _hbOff(L, id))).forEach(id => { const b = _hbBlock(id); if (b) list.appendChild(b); });
  list.querySelectorAll(':scope > .hb').forEach(b => {
    const id = b.dataset.hb;
    b.classList.toggle('hb-off', _hbOff(L, id));
    b.classList.toggle('hb-half', L.half.includes(id));
  });
  tab.classList.toggle('hm-chitas-small', L.chitas === 'small');
  tab.classList.toggle('hm-hy-one', L.hy === 'one');
  tab.classList.toggle('hm-ml3', L.ml3);
  _hbTiles();
  try { homeAddonsDraw(L.addons); } catch (e) { console.warn('add-ons:', e?.message); }
  if (_hbOn()) _hbArrangeDraw();
}
// More learning: Big sefarim first, as full colour tiles (called after each draw)
function _hbTiles() {
  const box = document.querySelector('#more-learning .ml-tiles');
  if (!box) return;
  const big = homeLayout().big;
  const tiles = [...box.querySelectorAll(':scope > .ml-tile')];
  tiles.forEach(t => t.classList.toggle('big', big.includes(t.dataset.id)));
  // Big ones first, in the order they were added; the rest as before
  tiles.filter(t => t.classList.contains('big')).concat(tiles.filter(t => !t.classList.contains('big'))).forEach(t => box.appendChild(t));
}
function _hbTileSize(id, big) {
  const L = homeLayout();
  if (big === undefined) big = !L.big.includes(id);
  L.big = L.big.filter(x => x !== id);
  if (big) L.big.push(id);
  _hbBuzz(8);
  _hbFlipAll(() => _hbSave(L));
}
function _hbSetSize(id, v) {
  const L = homeLayout();
  if (id === 'chitas') L.chitas = v;
  else if (id === 'hayomYom') L.hy = v;
  else if (HB_SIZES[id]) {
    L.half = L.half.filter(x => x !== id);
    if (v === 'half') L.half.push(id);
    if (!L.sized.includes(id)) L.sized.push(id);
  }
  _hbBuzz(8);
  _hbFlipAll(() => _hbSave(L));
}

// ── Editing ──────────────────────────────────────────────────────────────────
const _hbOn = () => document.documentElement.classList.contains('hm-arr');
// The app's own touch feedback (the iPhone's Taptic Engine in the app; off with Profile's switch)
const _hbBuzz = ms => { try { haptic(ms >= 10 ? 'tap' : 'select'); } catch (e) {} };
const _hbMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;

// Whatever is under the finger (or on screen) stays where it is as editing
// starts and ends: the header and tab bar go, but nothing jumps
function _hbKeepStill(anchor, change) {
  const a = anchor || [...document.querySelectorAll('#hb-list > .hb:not(.hb-off)')].find(b => b.getBoundingClientRect().bottom > 80);
  const before = a?.getBoundingClientRect().top;
  change();
  if (a && a.isConnected && before != null) {
    const d = a.getBoundingClientRect().top - before;
    if (Math.abs(d) > 1) window.scrollBy(0, d);
  }
}
function openArrangeHome(anchor) {
  try { if (!document.getElementById('tab-learn')?.classList.contains('active')) switchTab('learn'); } catch (e) {}
  if (_hbOn()) return;
  _hbMenuClose();
  _hbKeepStill(anchor, () => _hbArrangeOn());
  _hbBuzz(12);
  document.addEventListener('keydown', _hbEsc);
}
function _hbArrangeOn() {
  document.documentElement.classList.add('hm-arr');
  window._hmArr = true;
  const tab = document.getElementById('tab-learn');
  if (!document.getElementById('hm-top')) tab.insertAdjacentHTML('afterbegin', '<div id="hm-top">'
    + '<button type="button" class="hm-plus" aria-label="Add to Home" onclick="openHomeGallery()"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>'
    + '<span class="hm-hint"><b>Editing Home</b><span>Hold and drag to move · Tap for sizes</span></span>'
    + '<button type="button" class="hm-done" onclick="closeArrangeHome()">Done</button></div>');
  if (!document.getElementById('hm-bank')) {
    document.body.insertAdjacentHTML('beforeend', '<div id="hm-bank" role="region" aria-label="Not on Home"></div>');
    if (_hbMotion()) document.getElementById('hm-bank').animate({ opacity: [0, 1], translate: ['0 30px', '0 0'] }, { duration: 340, easing: 'cubic-bezier(.32,1.22,.5,1)' });
  }
  homeLayoutApply();
}
function closeArrangeHome() {
  if (_hbDrag) _hbDragEnd();
  _hbMenuClose();
  document.getElementById('hm-gallery')?.remove();
  const bank = document.getElementById('hm-bank');
  if (bank && _hbMotion()) { bank.removeAttribute('id'); bank.animate({ opacity: [1, 0], translate: ['0 0', '0 24px'] }, { duration: 200, easing: 'ease-in', fill: 'forwards' }).finished.then(() => bank.remove(), () => bank.remove()); }
  else bank?.remove();
  _hbKeepStill(null, () => {
    document.documentElement.classList.remove('hm-arr');
    window._hmArr = false;
    document.getElementById('hm-top')?.remove();
    document.querySelectorAll('#hb-list .hb-ctl, #hb-list .hb-ph').forEach(e => e.remove());
    document.querySelectorAll('#hb-list > .hb').forEach(b => { b.removeAttribute('tabindex'); b.removeAttribute('aria-label'); b.removeAttribute('role'); });
    homeLayoutApply();
  });
  document.removeEventListener('keydown', _hbEsc);
}
const _hbEsc = e => {
  if (e.key !== 'Escape') return;
  if (document.getElementById('hm-menu')) { _hbMenuClose(); return; }
  if (document.getElementById('hm-gallery')) return;   // the gallery closes first (its own Esc)
  if (!document.querySelector('.pop')) closeArrangeHome();
};

// Draw the edit pieces on each block, and the shelf (again after each change)
function _hbArrangeDraw() {
  const shown = [...document.querySelectorAll('#hb-list > .hb')].filter(b => !b.classList.contains('hb-off'));
  shown.forEach((b, i) => {
    const id = b.dataset.hb, name = HB_NAMES[id];
    b.querySelectorAll(':scope > .hb-ctl, :scope > .hb-ph').forEach(e => e.remove());
    b.style.setProperty('--wd', (-(i * 137) % 260) + 'ms');   // each wiggles a little out of step, as on the iPhone
    const empty = ![...b.children].some(c => c.offsetHeight > 0);
    if (empty) b.insertAdjacentHTML('beforeend', '<div class="hb-ph"><b>' + name + '</b><span>' + HB_EMPTY[id] + '</span></div>');
    // − to remove (on a corner, as on the iPhone); a size button on what comes in sizes, so it's plain to see
    b.insertAdjacentHTML('beforeend', '<div class="hb-ctl">'
      + (id !== 'chitas' ? '<button type="button" class="hb-hide" data-hm="1" aria-label="Remove ' + name + '" onclick="_hbAskRemove(\'' + id + '\', this)"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 12h12" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>' : '')
      + (HB_SIZES[id] ? '<button type="button" class="hb-size" data-hm="1" aria-label="Sizes for ' + name + '" onclick="_hbMenuFor(\'' + id + '\')">' + HB_SIZE_ICON + '</button>' : '')
      + '</div>');
    // Keyboard and screen readers: the block is a button for its menu; arrow keys move it
    b.tabIndex = 0;
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', name + ', ' + (i + 1) + ' of ' + shown.length + '. Enter for sizes, arrow keys to move.');
    if (!b._hbKeys) { b.addEventListener('keydown', _hbKey); b._hbKeys = true; }
  });
  _hbBankDraw();
}

const HB_SIZE_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// The shelf along the bottom: what's off Home, each a little picture; tap to put it back
function _hbBankDraw() {
  const bank = document.getElementById('hm-bank');
  if (!bank) return;
  const L = homeLayout(), off = L.order.filter(id => _hbOff(L, id));
  bank.innerHTML = '<p class="hm-bank-k">' + (off.length ? 'Not on Home · tap to add' : 'Everything is on Home') + '</p>'
    + (off.length ? '<div class="hm-bank-row">' + off.map(id => '<button type="button" class="hm-chip" data-id="' + id + '" onclick="_hbShow(\'' + id + '\')">'
      + '<span class="hm-chip-pic">' + (HB_PREVIEW[id] || '') + '</span><span class="hm-chip-t">' + HB_NAMES[id] + '</span><i aria-hidden="true">+</i></button>').join('') + '</div>' : '');
}

// ── A block's menu (tap it while editing), and asking before removing ───────
function _hbMenuClose() {
  document.getElementById('hm-menu-shade')?.remove();
  document.getElementById('hb-list')?.classList.remove('hm-focus');
  document.querySelectorAll('#hb-list .hb-peek').forEach(e => e.classList.remove('hb-peek'));
  const m = document.getElementById('hm-menu');
  if (!m) return;
  m.removeAttribute('id');
  if (_hbMotion()) m.animate({ opacity: [1, 0], scale: [1, .96] }, { duration: 120, easing: 'ease-in', fill: 'forwards' }).finished.then(() => m.remove(), () => m.remove());
  else m.remove();
}
function _hbMenuOpen(anchor, html) {
  const had = !!document.getElementById('hm-menu');
  document.getElementById('hm-menu-shade')?.remove();
  document.getElementById('hm-menu')?.remove();
  const shade = document.createElement('div');
  shade.id = 'hm-menu-shade';
  shade.onclick = _hbMenuClose;
  document.body.appendChild(shade);
  // As the iPhone's menu: the block in focus, the rest of Home falls back
  document.querySelectorAll('#hb-list .hb-peek').forEach(e => e.classList.remove('hb-peek'));
  anchor.classList.add('hb-peek');
  document.getElementById('hb-list')?.classList.add('hm-focus');
  _hbMenuY = window.scrollY;
  const m = document.createElement('div');
  m.id = 'hm-menu';
  m.setAttribute('role', 'dialog');
  m.innerHTML = html;
  document.body.appendChild(m);
  // Under the block if it fits, else over it; inside the screen
  const r = anchor.getBoundingClientRect(), h = m.offsetHeight, w = m.offsetWidth, vw = window.innerWidth, vh = window.innerHeight;
  let top = r.bottom + 10;
  if (top + h > vh - 130) top = r.top - h - 10;
  if (top < 12 || top + h > vh - 12) top = Math.max(12, (vh - h) / 2);
  const left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), vw - w - 12);
  m.style.top = top + 'px';
  m.style.left = left + 'px';
  m.style.transformOrigin = (r.left + r.width / 2 - left) + 'px ' + (top > r.top ? '0' : '100%');
  if (!had && _hbMotion()) m.animate({ opacity: [0, 1], scale: [.92, 1] }, { duration: 260, easing: 'cubic-bezier(.32,1.22,.5,1)' });
  m.querySelector('button')?.focus({ preventScroll: true });
}
// Scrolling away closes the menu (it stays with its block, as on the iPhone)
let _hbMenuY = 0;
window.addEventListener('scroll', () => { if (document.getElementById('hm-menu') && Math.abs(window.scrollY - _hbMenuY) > 40) _hbMenuClose(); }, { passive: true });
// A menu outside editing (a long press on Home) also has Edit Home, as the iPhone's does
const _hbEditRow = () => _hbOn() ? '' : '<button type="button" class="hm-menu-row" onclick="_hbMenuClose();openArrangeHome()"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="13" y="4" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="13" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="13" y="13" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/></svg>Edit Home<small>Move things around</small></button>';
// The little pictures of each size
const _hbSizePic = (id, v) => {
  if (id === 'chitas') return v === 'small' ? '<span class="szp szp-row"><i></i><i></i><i></i><i></i></span>' : '<span class="szp szp-grid"><i></i><i></i><i></i><i></i></span>';
  if (id === 'hayomYom') return v === 'one' ? '<span class="szp szp-lines"><b></b><u></u></span>' : '<span class="szp szp-lines"><b></b><u></u><u></u><u></u></span>';
  return v === 'half' || v === 'small' ? '<span class="szp szp-half"><i></i><i class="o"></i></span>' : '<span class="szp szp-wide"><i></i></span>';
};
function _hbMenuFor(id, anchor) {
  const L = homeLayout(), name = HB_NAMES[id], sizes = HB_SIZES[id], cur = _hbSize(L, id);
  _hbMenuOpen(anchor || _hbBlock(id), '<p class="hm-menu-t">' + name + '</p>'
    + (sizes ? '<div class="hm-sizes">' + sizes.map(([v, t]) => '<button type="button" class="' + (v === cur ? 'on' : '') + '" aria-pressed="' + (v === cur) + '" onclick="_hbSetSize(\'' + id + '\',\'' + v + '\');_hbMenuFor(\'' + id + '\')">' + _hbSizePic(id, v) + '<span>' + t + '</span></button>').join('') + '</div>' : '')
    + _hbEditRow()
    + (id === 'chitas' ? '<p class="hm-menu-note">Chitas always stays on Home.</p>'
      : '<button type="button" class="hm-menu-row hm-menu-rm" onclick="_hbAskRemove(\'' + id + '\')"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>Remove from Home</button>'));
}
function _hbTileMenu(tid, anchor) {
  const L = homeLayout(), big = L.big.includes(tid), name = (typeof EXTRA_TRACK_DEFS !== 'undefined' && EXTRA_TRACK_DEFS[tid]?.label) || tid;
  _hbMenuOpen(anchor, '<p class="hm-menu-t">' + name + '</p><div class="hm-sizes">'
    + [['small', 'Small', false], ['big', 'Big', true]].map(([v, t, b]) => '<button type="button" class="' + (b === big ? 'on' : '') + '" aria-pressed="' + (b === big) + '" onclick="_hbTileSize(\'' + tid + '\',' + b + ');_hbTileMenu(\'' + tid + '\',document.querySelector(\'.ml-tile[data-id=' + tid + ']\'))">' + _hbSizePic('tile', v) + '<span>' + t + '</span></button>').join('')
    + '</div><p class="hm-menu-note">A big one is a full colour tile, first in More learning.</p>' + _hbEditRow());
}
// The − (or Remove from Home): asked first, there by the block
function _hbAskRemove(id, from) {
  const name = HB_NAMES[id];
  _hbMenuOpen(from?.closest?.('.hb') || _hbBlock(id), '<p class="hm-menu-t">Remove ' + name + '?</p>'
    + '<p class="hm-menu-note">' + (_hbOn() ? 'It goes to the shelf at the bottom. Tap it there to put it back.' : 'You can put it back any time from Edit Home, at the bottom of Home.') + '</p>'
    + '<div class="hm-ask"><button type="button" class="hm-no" onclick="_hbMenuClose()">Cancel</button><button type="button" class="hm-yes" onclick="_hbMenuClose();_hbHide(\'' + id + '\')">Remove</button></div>');
}
function _hbHide(id) {
  const L = homeLayout();
  if (id === 'chitas' || _hbOff(L, id)) return;
  if (HB_ADDONS.includes(id)) L.addons = L.addons.filter(x => x !== id); else L.hidden.push(id);
  const b = _hbBlock(id);
  _hbBuzz(8);
  const go = () => {
    _hbFlipAll(() => _hbSave(L));
    // into the shelf
    const chip = document.querySelector('#hm-bank .hm-chip[data-id="' + id + '"]');
    if (chip && _hbMotion()) chip.animate({ opacity: [0, 1], scale: [.6, 1] }, { duration: 360, easing: 'cubic-bezier(.32,1.22,.5,1)' });
  };
  if (b && _hbMotion()) b.animate({ opacity: [1, 0], scale: [1, .86] }, { duration: 200, easing: 'ease-in', fill: 'forwards' }).finished.then(go, go);
  else go();
}
function _hbShow(id) {
  const L = homeLayout();
  if (HB_ADDONS.includes(id)) {
    if (!L.addons.includes(id)) L.addons.push(id);
    if (HB_HALF_FIRST.includes(id) && !L.sized.includes(id) && !L.half.includes(id)) L.half.push(id);
  } else L.hidden = L.hidden.filter(x => x !== id);
  // Back at the top, where it's seen (as the iPhone puts a new widget)
  L.order = [id].concat(L.order.filter(x => x !== id));
  _hbFlipAll(() => _hbSave(L));
  const b = _hbBlock(id);
  b?.getAnimations?.().forEach(a => a.cancel());
  if (b && _hbMotion()) b.animate({ opacity: [0, 1], scale: [.9, 1] }, { duration: 320, easing: 'cubic-bezier(.32,1.22,.5,1)' });
  window.scrollTo({ top: 0, behavior: _hbMotion() ? 'smooth' : 'auto' });
  _hbGalleryDraw();
}
function _hbStyle(v) {
  const L = homeLayout(), c = v === 'compact';
  L.chitas = c ? 'small' : 'big'; L.hy = c ? 'one' : 'few'; L.ml3 = c;
  _hbFlipAll(() => _hbSave(L));
  _hbGalleryDraw();
}
const _hbSaveOrder = () => {
  const L = homeLayout(), dom = [...document.querySelectorAll('#hb-list > .hb')].map(b => b.dataset.hb);
  L.order = dom.concat(L.order.filter(x => !dom.includes(x)));
  _hbSave(L);
};

// Everything that moves because of a change slides to its new place (FLIP)
function _hbFlipAll(change, skip) {
  const els = [...document.querySelectorAll('#hb-list > .hb:not(.hb-off), #more-learning .ml-tile')].filter(e => e !== skip);
  const was = new Map(els.map(e => [e, e.getBoundingClientRect()]));
  change();
  if (!_hbMotion()) return;
  els.forEach(e => {
    if (!e.isConnected) return;
    const a = was.get(e), r = e.getBoundingClientRect();
    const dx = a.left - r.left, dy = a.top - r.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    e.animate({ translate: [dx + 'px ' + dy + 'px', '0 0'] }, { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
}

// Keyboard: arrow keys move a block one place; Enter opens its menu
function _hbKey(e) {
  if (!_hbOn() || e.target !== e.currentTarget) return;
  const b = e.currentTarget;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); _hbMenuFor(b.dataset.hb); return; }
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const up = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
  let n = up ? b.previousElementSibling : b.nextElementSibling;
  while (n && n.classList.contains('hb-off')) n = up ? n.previousElementSibling : n.nextElementSibling;
  if (!n) return;
  _hbFlipAll(() => { up ? n.before(b) : n.after(b); });
  _hbSaveOrder();
  _hbBlock(b.dataset.hb)?.focus();
}

// ── Holding and dragging ────────────────────────────────────────────────────
// Not editing: holding a block for half a second starts editing (as on the
// iPhone). Editing: a tap opens the block's menu; holding it a moment lifts
// it (a mouse: pressing and moving), then it follows the finger, and passing
// the middle of the block beside it swaps the two, the others sliding aside.
// A quick swipe still scrolls the page. Near the top or bottom of the screen
// the page scrolls along.
let _hbPress = null, _hbDrag = null, _hbSwallow = false;
function _hbPointerDown(e) {
  if (e.button > 0 || e.target.closest('button[data-hm], #hm-top, #hm-menu, #hm-bank')) return;
  const b = e.target.closest('#hb-list > .hb');
  if (!b || b.classList.contains('hb-off') || document.getElementById('hm-menu')) return;
  const on = _hbOn();
  if (!on && e.pointerType === 'mouse') return;   // a mouse uses Edit Home at the foot
  if (on) b.classList.add('hb-press');   // it gives a little under the finger, so the hold is felt
  const tile = e.target.closest('#more-learning .ml-tile');
  _hbPress = { b, tile, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', timer: setTimeout(() => {
    const p = _hbPress;
    if (!p) return;
    // Not editing: the block's menu, as the iPhone's long press (sizes, Edit Home, Remove).
    // Moving on from there picks the block up, straight into editing.
    if (!_hbOn()) { p.peek = true; _hbSwallow = true; _hbBuzz(12); p.tile ? _hbTileMenu(p.tile.dataset.id, p.tile) : _hbMenuFor(p.b.dataset.hb); return; }
    if (p.mouse) return;   // a mouse lifts once it moves (below)
    _hbPress = null;
    p.b.classList.remove('hb-press');
    _hbDragStart(p.b, p.x, p.y);
  }, on ? 220 : 450) };
}
function _hbPointerMove(e) {
  if (_hbDrag) { _hbDrag.x = e.clientX; _hbDrag.y = e.clientY; _hbDragPlace(); return; }
  if (!_hbPress) return;
  const p = _hbPress, dist = Math.hypot(e.clientX - p.x, e.clientY - p.y);
  if (p.peek) {
    if (dist > 10) {   // held, then moved: into editing with the block in hand
      _hbPress = null;
      _hbMenuClose();
      openArrangeHome(p.b);
      _hbDragStart(p.b, p.x, p.y);
      _hbDrag.x = e.clientX; _hbDrag.y = e.clientY; _hbDragPlace();
    }
    return;
  }
  if (dist > 6 && p.mouse && _hbOn()) {
    clearTimeout(p.timer); _hbPress = null; p.b.classList.remove('hb-press');
    _hbDragStart(p.b, p.x, p.y); _hbDrag.x = e.clientX; _hbDrag.y = e.clientY; _hbDragPlace();
    return;
  }
  if (dist > 9) { clearTimeout(p.timer); _hbPress = null; p.b.classList.remove('hb-press'); }
}
function _hbPointerUp() {
  if (_hbPress) { clearTimeout(_hbPress.timer); _hbPress.b.classList.remove('hb-press'); _hbPress = null; }
  if (_hbDrag) _hbDragEnd();
  // The lift that ends a long press isn't a tap: only its own click is swallowed
  if (_hbSwallow) setTimeout(() => { _hbSwallow = false; }, 400);
}
document.addEventListener('pointerdown', _hbPointerDown);
window.addEventListener('pointermove', _hbPointerMove);
window.addEventListener('pointerup', _hbPointerUp);
window.addEventListener('pointercancel', _hbPointerUp);
// While a block is held (or its long-press menu is up under the finger), the page doesn't scroll
document.addEventListener('touchmove', e => { if (_hbDrag || _hbPress?.peek) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (e.target.closest('#hb-list')) e.preventDefault(); });

function _hbDragStart(b, x, y) {
  _hbMenuClose();
  _hbDrag = { b, x0: x, y0: y + window.scrollY, x, y, raf: 0 };
  b.classList.add('hb-lift');
  _hbBuzz(10);
  const tick = () => {
    if (!_hbDrag) return;
    const yy = _hbDrag.y, h = window.innerHeight, edge = 90;
    if (yy < edge) window.scrollBy(0, -Math.ceil((edge - yy) / 6));
    else if (yy > h - edge - 90) window.scrollBy(0, Math.ceil((yy - (h - edge - 90)) / 6));
    _hbDragPlace();
    _hbDrag.raf = requestAnimationFrame(tick);
  };
  _hbDrag.raf = requestAnimationFrame(tick);
}
function _hbDragPlace() {
  const d = _hbDrag, b = d.b;
  const half = b.classList.contains('hb-half');
  const off = () => 'translate(' + (half ? d.x - d.x0 : 0) + 'px,' + (d.y + window.scrollY - d.y0) + 'px) scale(1.03)';
  b.style.transform = off();
  const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const vis = n => n && !n.classList.contains('hb-off');
  let p = b.previousElementSibling; while (p && !vis(p)) p = p.previousElementSibling;
  let n = b.nextElementSibling; while (n && !vis(n)) n = n.nextElementSibling;
  // Before a neighbour: higher up; or, two small ones side by side, to its left
  const before = o => {
    const q = o.getBoundingClientRect(), qy = q.top + q.height / 2;
    const sideBySide = half && o.classList.contains('hb-half') && Math.abs(cy - qy) < q.height / 2;
    return sideBySide ? cx < q.left + q.width / 2 : cy < qy;
  };
  let move = null;
  if (p && before(p)) move = () => p.before(b);
  else if (n && !before(n)) move = () => n.after(b);
  if (!move) return;
  b.style.transform = '';
  const a = b.getBoundingClientRect();
  _hbFlipAll(move, b);
  const z = b.getBoundingClientRect();
  d.y0 += z.top - a.top;   // where it now sits: the block stays under the finger
  d.x0 += z.left - a.left;
  b.style.transform = off();
  _hbBuzz(6);
}
function _hbDragEnd() {
  const d = _hbDrag;
  if (!d) return;
  cancelAnimationFrame(d.raf);
  _hbDrag = null;
  _hbSwallow = true;   // the lift isn't a tap
  setTimeout(() => { _hbSwallow = false; }, 400);
  const b = d.b, from = b.style.transform;
  b.style.transform = '';
  b.classList.remove('hb-lift');
  if (from && _hbMotion()) b.animate({ transform: [from, 'none'] }, { duration: 260, easing: 'cubic-bezier(.32,1.22,.5,1)' });
  _hbSaveOrder();
}

// While editing, a tap on a block opens its menu (a More learning sefer: its
// own sizes) and nothing else; the tap that ends the hold that started editing
// isn't a tap either
document.addEventListener('click', e => {
  if (_hbSwallow && e.target.closest('#hb-list, #hm-menu-shade')) { _hbSwallow = false; e.preventDefault(); e.stopPropagation(); return; }
  if (!window._hmArr || !e.target.closest('#hb-list')) return;
  if (e.target.closest('button[data-hm]')) return;
  e.preventDefault(); e.stopPropagation();
  const tile = e.target.closest('#more-learning .ml-tile');
  if (tile) return _hbTileMenu(tile.dataset.id, tile);
  const b = e.target.closest('#hb-list > .hb');
  if (b) _hbMenuFor(b.dataset.hb);
}, true);

// ── The gallery (+) ─────────────────────────────────────────────────────────
// Like the iPhone's widget gallery: what's off Home, each as a little picture
// of itself, to add; Roomy / Compact; and, at the foot, Reset Home layout
// (asked once, there in the sheet, as the iPhone's Settings asks).
const HB_PREVIEW = {
  week: '<div class="hgp-week">' + 'SMTWTFS'.split('').map(l => '<i><b>' + l + '</b><u></u></i>').join('') + '</div>',
  friends: '<div class="hgp-friends"><u></u><u></u><u></u></div>',
  review: '<div class="hgp-review"><u></u><span><b></b><b></b></span><i></i></div>',
  hayomYom: '<div class="hgp-hy"><b></b><span></span><span></span></div>',
  more: '<div class="hgp-more"><u style="--c:#B4533E"></u><u style="--c:#9A5B86"></u></div>',
  shabbos: '<div class="hgp-shab"><span></span><b>4:21</b></div>',
  days: '<div class="hgp-days"><b>21</b><span>days</span></div>',
  siyum: '<div class="hgp-siyum"><b></b><span><i></i></span></div>',
  year: '<div class="hgp-year">' + '<i></i><i class="f"></i><i class="f"></i><i></i><i class="f"></i>'.repeat(5) + '</div>',
};
function openHomeGallery() {
  if (document.getElementById('hm-gallery')) return;
  _hbMenuClose();
  const m = document.createElement('div');
  m.id = 'hm-gallery';
  m.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:flex-end;justify-content:center;';
  m.onclick = e => { if (e.target === m) m.remove(); };
  m.innerHTML = '<div class="ps-modal-sheet" style="max-height:85vh;"><div class="ps-modal-header" style="display:flex;justify-content:space-between;align-items:center;">'
    + '<div><p class="ps-modal-title">Add to Home</p></div><button onclick="document.getElementById(\'hm-gallery\')?.remove()" class="ps-modal-close" aria-label="Close">×</button></div>'
    + '<div id="hm-gal-body" style="overflow-y:auto;flex:1;padding:16px 20px 22px;"></div></div>';
  document.body.appendChild(m);
  m.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); m.remove(); } });
  _hbGalleryDraw();
}
function _hbGalleryDraw(asking) {
  _hbBankDraw();
  const body = document.getElementById('hm-gal-body');
  if (!body) return;
  const L = homeLayout(), off = L.order.filter(id => _hbOff(L, id));
  const compact = L.chitas === 'small' && L.hy === 'one' && L.ml3, roomy = L.chitas === 'big' && L.hy === 'few' && !L.ml3;
  const cards = off.map(id => '<button type="button" class="hg-card" onclick="_hbShow(\'' + id + '\')">'
    + '<span class="hg-pic">' + (HB_PREVIEW[id] || '') + '</span><span class="hg-t"><b>' + HB_NAMES[id] + '</b><small>' + HB_EMPTY[id] + '</small></span>'
    + '<span class="hg-add" aria-hidden="true">+</span></button>').join('');
  body.innerHTML = (cards ? '<div class="hg-grid">' + cards + '</div>' : '<p class="hg-none">Everything is on Home. Tap − on a block to remove it.</p>')
    + '<p class="lbl hg-lbl">Layout</p>'
    + '<div class="tz-seg hm-style"><button type="button" class="' + (roomy ? 'on' : '') + '" onclick="_hbStyle(\'roomy\')">Roomy</button><button type="button" class="' + (compact ? 'on' : '') + '" onclick="_hbStyle(\'compact\')">Compact</button></div>'
    + '<p class="hg-note">Compact makes Chitas one row and Hayom Yom one line, so more fits on one screen.</p>'
    + (_hbIsDefault(L) ? '' : asking
      ? '<div class="hg-reset-ask"><p>Put Home back the way it came? The order, sizes and add-ons are reset.</p><div><button type="button" class="hg-cancel" onclick="_hbGalleryDraw()">Cancel</button><button type="button" class="hg-yes" onclick="_hbReset()">Reset</button></div></div>'
      : '<button type="button" class="hg-reset" onclick="_hbGalleryDraw(true)">Reset Home layout</button>');
}
function _hbReset() {
  _hbFlipAll(() => { try { localStorage.removeItem(HB_KEY); } catch (e) {} try { _prefsSoon(); } catch (e) {} homeLayoutApply(); });
  _hbGalleryDraw();
  try { fire('Home is back the way it came'); } catch (e) {}
}

// (drawn once js/home-addons.js is here too: see the end of that file)
