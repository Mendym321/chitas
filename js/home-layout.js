// Arrange Home: each person can put Home's blocks in the order they like, make
// some bigger or smaller, and hide the ones they don't use (Dec 2026).
//
// Home is in blocks (.hb in #hb-list, index.html): the week, Chitas, Learning
// with friends, Review, Hayom Yom and More learning. Chitas is always there:
// it can move and change size, never hide. What shows only when it matters
// (the dedication, the Omer, Welcome back, Nittel, Friday's Shnayim Mikra)
// goes with Chitas, so it's never lost by hiding something.
//
// Editing works like the iPhone's Home Screen (Dec 2026, mendel: "learn from
// Apple"): hold any block (or tap Edit Home at the foot) and the blocks
// wiggle; a − on a corner hides one; hold and drag one to move it, and the
// others slide out of its way; the blocks that come in sizes have Apple's
// corner handle (tap or drag it); + opens a gallery of what's hidden, with
// Roomy / Compact and, at its foot, Reset Home layout; Done ends it.
//
// Sizes: Chitas Big (the four colour tiles) or Small (one row of four); Hayom
// Yom a few lines or one; each More learning sefer Small (two across) or Big
// (a full colour tile, first in the row). "Compact" sets the first two to the
// small sizes and puts More learning three across, in one tap.
//
// The layout is kept in localStorage (chitas_home_layout) and, signed in, goes
// to your other devices with your reading choices (_PREF_KEYS in index.html).
// The default is no key at all, so "Back to how it was" just removes it.

const HB_KEY = 'chitas_home_layout';
const HB_ORDER = ['week', 'chitas', 'friends', 'review', 'hayomYom', 'more'];
const HB_NAMES = { week: 'Your week', chitas: 'Chitas', friends: 'Learning with friends', review: 'Review', hayomYom: 'Hayom Yom', more: 'More learning' };
// What an empty block says while arranging (it has nothing to show today)
const HB_EMPTY = {
  week: 'The last 7 days as rings', friends: 'Shows once you learn with a friend',
  review: 'Shows when questions are ready', hayomYom: "Today's few lines", more: 'The learning you add beyond Chitas',
};

function homeLayout() {
  let L = null;
  try { L = JSON.parse(localStorage.getItem(HB_KEY) || 'null'); } catch (e) {}
  if (!L || typeof L !== 'object') L = {};
  const order = (Array.isArray(L.order) ? L.order : []).filter((id, i, a) => HB_ORDER.includes(id) && a.indexOf(id) === i);
  HB_ORDER.forEach(id => { if (!order.includes(id)) order.splice(Math.min(HB_ORDER.indexOf(id), order.length), 0, id); });
  return {
    order,
    hidden: (Array.isArray(L.hidden) ? L.hidden : []).filter(id => HB_ORDER.includes(id) && id !== 'chitas'),
    chitas: L.chitas === 'small' ? 'small' : 'big',
    hy: L.hy === 'one' ? 'one' : 'few',
    ml3: !!L.ml3,
    big: (Array.isArray(L.big) ? L.big : []).filter(x => typeof x === 'string'),
  };
}
const _hbIsDefault = L => L.order.join() === HB_ORDER.join() && !L.hidden.length && L.chitas === 'big' && L.hy === 'few' && !L.ml3 && !L.big.length;
function _hbSave(L) {
  try { _hbIsDefault(L) ? localStorage.removeItem(HB_KEY) : localStorage.setItem(HB_KEY, JSON.stringify(L)); } catch (e) {}
  try { _prefsSoon(); } catch (e) {}   // to your other devices
  homeLayoutApply();
}
const _hbBlock = id => document.querySelector('#hb-list > .hb[data-hb="' + id + '"]');

// Put Home in the person's order, sizes and choices
function homeLayoutApply() {
  const list = document.getElementById('hb-list'), tab = document.getElementById('tab-learn');
  if (!list || !tab) return;
  const L = homeLayout();
  // Hidden ones go to the end, so the first one that shows is :first-child (index.html's CSS)
  L.order.filter(id => !L.hidden.includes(id)).concat(L.hidden).forEach(id => { const b = _hbBlock(id); if (b) list.appendChild(b); });
  list.querySelectorAll(':scope > .hb').forEach(b => b.classList.toggle('hb-off', L.hidden.includes(b.dataset.hb)));
  tab.classList.toggle('hm-chitas-small', L.chitas === 'small');
  tab.classList.toggle('hm-hy-one', L.hy === 'one');
  tab.classList.toggle('hm-ml3', L.ml3);
  _hbTiles();
  if (document.documentElement.classList.contains('hm-arr')) _hbArrangeDraw();
}
// More learning: Big sefarim first, as full colour tiles (called after each draw)
function _hbTiles() {
  const box = document.querySelector('#more-learning .ml-tiles');
  if (!box) return;
  const big = homeLayout().big, arr = document.documentElement.classList.contains('hm-arr');
  const tiles = [...box.querySelectorAll(':scope > .ml-tile')];
  tiles.forEach(t => t.classList.toggle('big', big.includes(t.dataset.id)));
  // Big ones first, in the order they were added; the rest as before
  tiles.filter(t => t.classList.contains('big')).concat(tiles.filter(t => !t.classList.contains('big'))).forEach(t => box.appendChild(t));
  tiles.forEach(t => {
    let arc = t.querySelector(':scope > .hb-rs');
    if (!arr) { arc?.remove(); return; }
    if (!arc) t.insertAdjacentHTML('beforeend', _hbArc('_hbTileSize(\'' + t.dataset.id + '\')', t.classList.contains('big') ? 'Make ' + (EXTRA_TRACK_DEFS?.[t.dataset.id]?.label || '') + ' small' : 'Make ' + (EXTRA_TRACK_DEFS?.[t.dataset.id]?.label || '') + ' big'));
  });
}
function _hbTileSize(id, big) {
  const L = homeLayout();
  if (big === undefined) big = !L.big.includes(id);   // the corner handle: tap to switch
  L.big = L.big.filter(x => x !== id);
  if (big) L.big.push(id);
  _hbFlipAll(() => _hbSave(L));
}

// ── Editing ──────────────────────────────────────────────────────────────────
const HB_SIZED = { chitas: 1, hayomYom: 1 };
const _hbOn = () => document.documentElement.classList.contains('hm-arr');
const _hbBuzz = ms => { try { navigator.vibrate?.(ms); } catch (e) {} };
const _HB_ARC = '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M35 13a22 22 0 0 1-22 22" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="7.5" stroke-linecap="round"/><path d="M35 13a22 22 0 0 1-22 22" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/></svg>';
const _hbArc = (fn, label) => '<button type="button" class="hb-rs" data-hm="1" aria-label="' + label + '" onclick="event.stopPropagation();' + fn + '">' + _HB_ARC + '</button>';

function openArrangeHome() {
  try { if (!document.getElementById('tab-learn')?.classList.contains('active')) switchTab('learn'); } catch (e) {}
  if (_hbOn()) return;
  document.documentElement.classList.add('hm-arr');
  window._hmArr = true;
  const tab = document.getElementById('tab-learn');
  if (!document.getElementById('hm-top')) tab.insertAdjacentHTML('afterbegin', '<div id="hm-top">'
    + '<button type="button" class="hm-plus" aria-label="Add to Home" onclick="openHomeGallery()"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>'
    + '<span class="hm-hint">Hold and drag to move</span>'
    + '<button type="button" class="hm-done" onclick="closeArrangeHome()">Done</button></div>');
  homeLayoutApply();
  _hbBuzz(12);
  document.addEventListener('keydown', _hbEsc);
}
function closeArrangeHome() {
  if (_hbDrag) _hbDragEnd();
  document.getElementById('hm-gallery')?.remove();
  document.documentElement.classList.remove('hm-arr');
  window._hmArr = false;
  document.getElementById('hm-top')?.remove();
  document.querySelectorAll('#hb-list .hb-ctl, #hb-list .hb-rs, #hb-list .hb-ph').forEach(e => e.remove());
  document.querySelectorAll('#hb-list > .hb').forEach(b => { b.removeAttribute('tabindex'); b.removeAttribute('aria-label'); });
  document.removeEventListener('keydown', _hbEsc);
  homeLayoutApply();
}
const _hbEsc = e => {
  if (e.key !== 'Escape') return;
  if (document.getElementById('hm-gallery')) return;   // the gallery closes first (its own Esc)
  if (!document.querySelector('.pop')) closeArrangeHome();
};

// Draw the edit pieces on each block (again after each change)
function _hbArrangeDraw() {
  const L = homeLayout();
  [...document.querySelectorAll('#hb-list > .hb')].forEach((b, i) => {
    const id = b.dataset.hb, name = HB_NAMES[id];
    b.querySelectorAll(':scope > .hb-ctl, :scope > .hb-rs, :scope > .hb-ph').forEach(e => e.remove());
    b.style.setProperty('--wd', (-(i * 137) % 260) + 'ms');   // each wiggles a little out of step, as on the iPhone
    if (b.classList.contains('hb-off')) return;
    const empty = ![...b.children].some(c => c.offsetHeight > 0);
    if (empty) b.insertAdjacentHTML('beforeend', '<div class="hb-ph"><b>' + name + '</b><span>' + HB_EMPTY[id] + '</span></div>');
    if (id !== 'chitas') b.insertAdjacentHTML('beforeend', '<div class="hb-ctl"><button type="button" class="hb-hide" data-hm="1" aria-label="Hide ' + name + '" onclick="_hbHide(\'' + id + '\')"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 12h12" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button></div>');
    if (HB_SIZED[id] && !empty) {
      const big = id === 'chitas' ? L.chitas === 'big' : L.hy === 'few';
      b.insertAdjacentHTML('beforeend', _hbArc(id === 'chitas' ? '_hbChitas()' : '_hbHy()', (big ? 'Make ' : 'Make ') + name + (big ? ' smaller' : ' bigger')));
    }
    // Keyboard: the block itself takes focus; arrow keys move it
    b.tabIndex = 0;
    b.setAttribute('aria-label', name + ', ' + (i + 1) + ' of ' + L.order.length + '. Arrow keys move it.');
    if (!b._hbKeys) { b.addEventListener('keydown', _hbKey); b._hbKeys = true; }
  });
  _hbTiles();
}

function _hbHide(id) {
  const L = homeLayout();
  if (id === 'chitas' || L.hidden.includes(id)) return;
  L.hidden.push(id);
  const b = _hbBlock(id);
  _hbBuzz(8);
  const go = () => _hbFlipAll(() => _hbSave(L));
  if (b && window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
    b.animate({ opacity: [1, 0], scale: [1, .86] }, { duration: 200, easing: 'ease-in', fill: 'forwards' }).finished.then(go, go);
  } else go();
}
function _hbShow(id) {
  const L = homeLayout();
  L.hidden = L.hidden.filter(x => x !== id);
  // Back at the top, where it's seen (as the iPhone puts a new widget)
  L.order = [id].concat(L.order.filter(x => x !== id));
  _hbSave(L);
  const b = _hbBlock(id);
  b?.getAnimations?.().forEach(a => a.cancel());
  b?.animate({ opacity: [0, 1], scale: [.9, 1] }, { duration: 320, easing: 'cubic-bezier(.32,1.22,.5,1)' });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function _hbChitas(v) { const L = homeLayout(); L.chitas = v || (L.chitas === 'big' ? 'small' : 'big'); _hbBuzz(8); _hbFlipAll(() => _hbSave(L)); }
function _hbHy(v) { const L = homeLayout(); L.hy = v || (L.hy === 'few' ? 'one' : 'few'); _hbBuzz(8); _hbFlipAll(() => _hbSave(L)); }
function _hbStyle(v) {
  const L = homeLayout(), c = v === 'compact';
  L.chitas = c ? 'small' : 'big'; L.hy = c ? 'one' : 'few'; L.ml3 = c;
  _hbFlipAll(() => _hbSave(L));
  _hbGalleryDraw();
}
const _hbSaveOrder = () => { const L = homeLayout(); L.order = [...document.querySelectorAll('#hb-list > .hb')].map(b => b.dataset.hb); _hbSave(L); };

// Everything that moves because of a change slides to its new place (FLIP)
function _hbFlipAll(change, skip) {
  const els = [...document.querySelectorAll('#hb-list > .hb:not(.hb-off), #more-learning .ml-tile')].filter(e => e !== skip);
  const was = new Map(els.map(e => [e, e.getBoundingClientRect()]));
  change();
  if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return;
  els.forEach(e => {
    if (!e.isConnected) return;
    const a = was.get(e), r = e.getBoundingClientRect();
    const dx = a.left - r.left, dy = a.top - r.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    e.animate({ translate: [dx + 'px ' + dy + 'px', '0 0'] }, { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
}

// Keyboard: arrow up / down on a block moves it one place
function _hbKey(e) {
  if (!_hbOn() || e.target !== e.currentTarget || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  const b = e.currentTarget, up = e.key === 'ArrowUp';
  let n = up ? b.previousElementSibling : b.nextElementSibling;
  while (n && n.classList.contains('hb-off')) n = up ? n.previousElementSibling : n.nextElementSibling;
  if (!n) return;
  _hbFlipAll(() => { up ? n.before(b) : n.after(b); });
  _hbSaveOrder();
  _hbBlock(b.dataset.hb)?.focus();
}

// ── Holding and dragging ────────────────────────────────────────────────────
// Not editing: holding a block for half a second starts editing (as on the
// iPhone). Editing: holding a block a moment lifts it; then it follows the
// finger, and passing half of the block beside it swaps the two, the others
// sliding aside. A quick swipe still scrolls the page. Near the top or bottom
// of the screen the page scrolls along.
let _hbPress = null, _hbDrag = null, _hbSwallow = false;
function _hbPointerDown(e) {
  if (e.button > 0 || e.target.closest('button[data-hm], #hm-top')) return;
  const b = e.target.closest('#hb-list > .hb');
  if (!b || b.classList.contains('hb-off')) return;
  const on = _hbOn();
  if (!on && e.pointerType === 'mouse') return;   // a mouse uses Edit Home at the foot
  _hbPress = { b, x: e.clientX, y: e.clientY, id: e.pointerId, timer: setTimeout(() => {
    const p = _hbPress; _hbPress = null;
    if (!p) return;
    if (!_hbOn()) { _hbSwallow = true; openArrangeHome(); return; }
    _hbDragStart(p.b, p.x, p.y);
  }, on ? (e.pointerType === 'mouse' ? 0 : 220) : 520) };
}
function _hbPointerMove(e) {
  if (_hbDrag) { _hbDrag.y = e.clientY; _hbDragPlace(); return; }
  if (_hbPress && Math.hypot(e.clientX - _hbPress.x, e.clientY - _hbPress.y) > 9) { clearTimeout(_hbPress.timer); _hbPress = null; }
}
function _hbPointerUp() {
  if (_hbPress) { clearTimeout(_hbPress.timer); _hbPress = null; }
  if (_hbDrag) _hbDragEnd();
}
document.addEventListener('pointerdown', _hbPointerDown);
window.addEventListener('pointermove', _hbPointerMove);
window.addEventListener('pointerup', _hbPointerUp);
window.addEventListener('pointercancel', _hbPointerUp);
// While a block is held, the page doesn't scroll under the finger
document.addEventListener('touchmove', e => { if (_hbDrag) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if ((_hbPress || _hbDrag || _hbSwallow) && e.target.closest('#hb-list')) e.preventDefault(); });

function _hbDragStart(b, x, y) {
  _hbDrag = { b, y0: y + window.scrollY, y, raf: 0 };
  b.classList.add('hb-lift');
  _hbBuzz(10);
  const tick = () => {
    if (!_hbDrag) return;
    const yy = _hbDrag.y, h = window.innerHeight, edge = 90;
    if (yy < edge) window.scrollBy(0, -Math.ceil((edge - yy) / 6));
    else if (yy > h - edge) window.scrollBy(0, Math.ceil((yy - (h - edge)) / 6));
    _hbDragPlace();
    _hbDrag.raf = requestAnimationFrame(tick);
  };
  _hbDrag.raf = requestAnimationFrame(tick);
}
function _hbDragPlace() {
  const d = _hbDrag, b = d.b;
  const dy = () => d.y + window.scrollY - d.y0;
  b.style.transform = 'translateY(' + dy() + 'px) scale(1.03)';
  const r = b.getBoundingClientRect(), mid = r.top + r.height / 2;
  const vis = n => n && !n.classList.contains('hb-off');
  let p = b.previousElementSibling; while (p && !vis(p)) p = p.previousElementSibling;
  let n = b.nextElementSibling; while (n && !vis(n)) n = n.nextElementSibling;
  let move = null;
  if (p) { const pr = p.getBoundingClientRect(); if (mid < pr.top + pr.height / 2) move = () => p.before(b); }
  if (!move && n) { const nr = n.getBoundingClientRect(); if (mid > nr.top + nr.height / 2) move = () => n.after(b); }
  if (!move) return;
  b.style.transform = '';
  const before = b.getBoundingClientRect().top;
  _hbFlipAll(move, b);
  const after = b.getBoundingClientRect().top;
  d.y0 += after - before;   // where it now sits: the block stays under the finger
  b.style.transform = 'translateY(' + dy() + 'px) scale(1.03)';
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
  if (from && window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) b.animate({ transform: [from, 'none'] }, { duration: 260, easing: 'cubic-bezier(.32,1.22,.5,1)' });
  _hbSaveOrder();
}

// While editing, a tap on a block opens nothing (only the edit buttons work);
// and the tap that ends the hold that started editing isn't a tap either
document.addEventListener('click', e => {
  if (_hbSwallow && e.target.closest('#hb-list')) { _hbSwallow = false; e.preventDefault(); e.stopPropagation(); return; }
  if (!window._hmArr || !e.target.closest('#hb-list')) return;
  if (e.target.closest('button[data-hm]')) return;
  e.preventDefault(); e.stopPropagation();
}, true);

// ── The gallery (+) ─────────────────────────────────────────────────────────
// Like the iPhone's widget gallery: what's hidden, each as a little picture of
// itself, to add back; Roomy / Compact; and, at the foot, Reset Home layout
// (asked once, there in the sheet, as the iPhone's Settings asks).
const HB_PREVIEW = {
  week: '<div class="hgp-week">' + 'SMTWTFS'.split('').map(l => '<i><b>' + l + '</b><u></u></i>').join('') + '</div>',
  friends: '<div class="hgp-friends"><u></u><u></u><u></u></div>',
  review: '<div class="hgp-review"><u></u><span><b></b><b></b></span><i></i></div>',
  hayomYom: '<div class="hgp-hy"><b></b><span></span><span></span></div>',
  more: '<div class="hgp-more"><u style="--c:#B4533E"></u><u style="--c:#9A5B86"></u></div>',
};
function openHomeGallery() {
  if (document.getElementById('hm-gallery')) return;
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
  const body = document.getElementById('hm-gal-body');
  if (!body) return;
  const L = homeLayout();
  const compact = L.chitas === 'small' && L.hy === 'one' && L.ml3, roomy = L.chitas === 'big' && L.hy === 'few' && !L.ml3;
  const cards = L.hidden.map(id => '<button type="button" class="hg-card" onclick="_hbShow(\'' + id + '\');_hbGalleryDraw()">'
    + '<span class="hg-pic">' + (HB_PREVIEW[id] || '') + '</span><span class="hg-t"><b>' + HB_NAMES[id] + '</b><small>' + HB_EMPTY[id] + '</small></span>'
    + '<span class="hg-add" aria-hidden="true">+</span></button>').join('');
  body.innerHTML = (cards ? '<div class="hg-grid">' + cards + '</div>' : '<p class="hg-none">Everything is on Home. Tap − on a block to hide it.</p>')
    + '<p class="lbl hg-lbl">Layout</p>'
    + '<div class="tz-seg hm-style"><button type="button" class="' + (roomy ? 'on' : '') + '" onclick="_hbStyle(\'roomy\')">Roomy</button><button type="button" class="' + (compact ? 'on' : '') + '" onclick="_hbStyle(\'compact\')">Compact</button></div>'
    + '<p class="hg-note">Compact makes Chitas one row and Hayom Yom one line, so more fits on one screen.</p>'
    + (_hbIsDefault(L) ? '' : asking
      ? '<div class="hg-reset-ask"><p>Put Home back the way it came? The order, sizes and hidden blocks are reset.</p><div><button type="button" class="hg-cancel" onclick="_hbGalleryDraw()">Cancel</button><button type="button" class="hg-yes" onclick="_hbReset()">Reset</button></div></div>'
      : '<button type="button" class="hg-reset" onclick="_hbGalleryDraw(true)">Reset Home layout</button>');
}
function _hbReset() {
  _hbFlipAll(() => { try { localStorage.removeItem(HB_KEY); } catch (e) {} try { _prefsSoon(); } catch (e) {} homeLayoutApply(); });
  _hbGalleryDraw();
  try { fire('Home is back the way it came'); } catch (e) {}
}

homeLayoutApply();
