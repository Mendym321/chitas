// Arrange Home: each person can put Home's blocks in the order they like, make
// some bigger or smaller, and hide the ones they don't use (Dec 2026).
//
// Home is in blocks (.hb in #hb-list, index.html): the week, Chitas, Learning
// with friends, Review, Hayom Yom and More learning. Chitas is always there:
// it can move and change size, never hide. What shows only when it matters
// (the dedication, the Omer, Welcome back, Nittel, Friday's Shnayim Mikra)
// goes with Chitas, so it's never lost by hiding something.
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
    let seg = t.querySelector(':scope > .hb-tsz');
    if (!arr) { seg?.remove(); return; }
    if (!seg) { seg = document.createElement('div'); seg.className = 'tz-seg hb-tsz'; seg.dataset.hm = '1'; t.appendChild(seg); }
    const on = t.classList.contains('big');
    seg.innerHTML = '<button type="button" data-hm="1" class="' + (on ? '' : 'on') + '" onclick="event.stopPropagation();_hbTileSize(\'' + t.dataset.id + '\',false)">Small</button>'
      + '<button type="button" data-hm="1" class="' + (on ? 'on' : '') + '" onclick="event.stopPropagation();_hbTileSize(\'' + t.dataset.id + '\',true)">Big</button>';
  });
}
function _hbTileSize(id, big) {
  const L = homeLayout();
  L.big = L.big.filter(x => x !== id);
  if (big) L.big.push(id);
  _hbSave(L);
}

// ── Arranging ────────────────────────────────────────────────────────────────
// "Arrange Home" (the link at the foot of Home) turns Home into its own editor:
// each block gets a grip to drag it and a − to hide it, the blocks that come in
// sizes get the same segmented bar as everywhere else, hidden blocks wait in a
// tray with a + to bring them back, and a bar at the bottom has Done. Taps on
// the blocks themselves do nothing meanwhile.
let _hbUndo = null;
function openArrangeHome() {
  try { if (!document.getElementById('tab-learn')?.classList.contains('active')) switchTab('learn'); } catch (e) {}
  _hbUndo = null;
  document.documentElement.classList.add('hm-arr');
  window._hmArr = true;
  if (!document.getElementById('hm-head')) {
    const head = document.createElement('div');
    head.id = 'hm-head';
    document.getElementById('tab-learn').prepend(head);
  }
  if (!document.getElementById('hm-bar')) {
    const bar = document.createElement('div');
    bar.id = 'hm-bar';
    bar.innerHTML = '<button type="button" id="hm-reset" onclick="_hbReset()">Back to how it was</button><button type="button" class="hm-done" onclick="closeArrangeHome()">Done</button>';
    document.body.appendChild(bar);
  }
  homeLayoutApply();
  window.scrollTo({ top: 0 });
  document.addEventListener('keydown', _hbEsc);
}
function closeArrangeHome() {
  if (_hbDrag) _hbDragEnd();
  document.documentElement.classList.remove('hm-arr');
  window._hmArr = false;
  document.getElementById('hm-head')?.remove();
  document.getElementById('hm-bar')?.remove();
  document.getElementById('hm-tray')?.remove();
  document.querySelectorAll('#hb-list .hb-ctl, #hb-list .hb-sz, #hb-list .hb-ph').forEach(e => e.remove());
  document.removeEventListener('keydown', _hbEsc);
  homeLayoutApply();
}
const _hbEsc = e => { if (e.key === 'Escape' && !document.querySelector('.pop, #chabad-panel[style*="display: flex"]')) closeArrangeHome(); };

function _hbReset() {
  const btn = document.getElementById('hm-reset');
  if (_hbUndo) {   // the same button, now "Undo"
    try { localStorage.setItem(HB_KEY, _hbUndo); } catch (e) {}
    _hbUndo = null;
    try { _prefsSoon(); } catch (e) {}
    homeLayoutApply();
    if (btn) btn.textContent = 'Back to how it was';
    return;
  }
  let was = null;
  try { was = localStorage.getItem(HB_KEY); } catch (e) {}
  if (!was) return;
  _hbUndo = was;
  try { localStorage.removeItem(HB_KEY); } catch (e) {}
  try { _prefsSoon(); } catch (e) {}
  homeLayoutApply();
  if (btn) btn.textContent = 'Undo';
}

const _HB_GRIP = '<svg width="12" height="18" viewBox="0 0 12 18" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></g></svg>';
const _hbSeg = (opts, on, fn) => '<div class="tz-seg" data-hm="1">' + opts.map(([v, t]) => '<button type="button" data-hm="1" class="' + (v === on ? 'on' : '') + '" onclick="' + fn + '(\'' + v + '\')">' + t + '</button>').join('') + '</div>';

// Draw the editor's pieces (again after each change)
function _hbArrangeDraw() {
  const L = homeLayout();
  const compact = L.chitas === 'small' && L.hy === 'one' && L.ml3;
  const roomy = L.chitas === 'big' && L.hy === 'few' && !L.ml3;
  const head = document.getElementById('hm-head');
  if (head) head.innerHTML = '<p class="hm-t">Arrange Home</p><p class="hm-s">Drag a block by its handle to move it. Tap − to hide it.</p>'
    + '<div class="tz-seg hm-style" data-hm="1"><button type="button" data-hm="1" class="' + (roomy ? 'on' : '') + '" onclick="_hbStyle(\'roomy\')">Roomy</button><button type="button" data-hm="1" class="' + (compact ? 'on' : '') + '" onclick="_hbStyle(\'compact\')">Compact</button></div>';
  const blocks = [...document.querySelectorAll('#hb-list > .hb')];
  blocks.forEach(b => {
    const id = b.dataset.hb;
    b.querySelectorAll(':scope > .hb-ctl, :scope > .hb-sz, :scope > .hb-ph').forEach(e => e.remove());
    if (b.classList.contains('hb-off')) return;
    // An empty block (nothing today) still shows where it is
    const empty = ![...b.children].some(c => c.offsetHeight > 0);
    if (empty) b.insertAdjacentHTML('beforeend', '<div class="hb-ph"><b>' + HB_NAMES[id] + '</b><span>' + HB_EMPTY[id] + '</span></div>');
    const name = HB_NAMES[id];
    b.insertAdjacentHTML('beforeend', '<div class="hb-ctl" data-hm="1">'
      + (id === 'chitas' ? '' : '<button type="button" class="hb-hide" data-hm="1" aria-label="Hide ' + name + '" onclick="_hbHide(\'' + id + '\')">−</button>')
      + '<button type="button" class="hb-grip" data-hm="1" aria-label="Move ' + name + ' (arrow keys)">' + _HB_GRIP + '</button></div>');
    if (id === 'chitas') b.insertAdjacentHTML('beforeend', '<div class="hb-sz">' + _hbSeg([['small', 'Small'], ['big', 'Big']], L.chitas, '_hbChitas') + '</div>');
    if (id === 'hayomYom' && !empty) b.insertAdjacentHTML('beforeend', '<div class="hb-sz">' + _hbSeg([['one', 'One line'], ['few', 'A few lines']], L.hy, '_hbHy') + '</div>');
    const grip = b.querySelector('.hb-grip');
    grip.addEventListener('pointerdown', _hbDragStart);
    grip.addEventListener('keydown', _hbKey);
  });
  // Hidden blocks: a tray under Home with a + for each
  let tray = document.getElementById('hm-tray');
  if (!L.hidden.length) { tray?.remove(); return; }
  if (!tray) { tray = document.createElement('div'); tray.id = 'hm-tray'; document.getElementById('hb-list').after(tray); }
  tray.innerHTML = '<p class="lbl">Hidden</p>' + L.hidden.map(id => '<button type="button" data-hm="1" onclick="_hbShow(\'' + id + '\')"><i>+</i>' + HB_NAMES[id] + '</button>').join('');
}

function _hbHide(id) { const L = homeLayout(); if (id !== 'chitas' && !L.hidden.includes(id)) L.hidden.push(id); _hbSave(L); }
function _hbShow(id) { const L = homeLayout(); L.hidden = L.hidden.filter(x => x !== id); _hbSave(L); }
function _hbChitas(v) { const L = homeLayout(); L.chitas = v; _hbSave(L); }
function _hbHy(v) { const L = homeLayout(); L.hy = v; _hbSave(L); }
function _hbStyle(v) {
  const L = homeLayout(), c = v === 'compact';
  L.chitas = c ? 'small' : 'big'; L.hy = c ? 'one' : 'few'; L.ml3 = c;
  _hbSave(L);
}
const _hbSaveOrder = () => { const L = homeLayout(); L.order = [...document.querySelectorAll('#hb-list > .hb')].map(b => b.dataset.hb); _hbSave(L); };

// Keyboard: arrow up / down on a block's handle moves it one place
function _hbKey(e) {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  e.preventDefault();
  const b = e.currentTarget.closest('.hb'), up = e.key === 'ArrowUp';
  let n = up ? b.previousElementSibling : b.nextElementSibling;
  while (n && n.classList.contains('hb-off')) n = up ? n.previousElementSibling : n.nextElementSibling;
  if (!n) return;
  up ? n.before(b) : n.after(b);
  _hbSaveOrder();
  b.querySelector('.hb-grip')?.focus();
}

// Dragging: the block follows the finger (or mouse) by its handle; passing
// half of the block beside it swaps the two. Near the top or bottom of the
// screen the page scrolls along.
let _hbDrag = null;
function _hbDragStart(e) {
  if (e.button > 0) return;
  e.preventDefault();
  const grip = e.currentTarget, b = grip.closest('.hb');
  try { grip.setPointerCapture(e.pointerId); } catch (err) {}
  _hbDrag = { b, grip, y0: e.clientY + window.scrollY, y: e.clientY, raf: 0 };
  b.classList.add('hb-lift');
  // On the window, not the handle: moving the block in the page drops the
  // handle's pointer capture, and the finger's events would be lost
  window.addEventListener('pointermove', _hbDragMove);
  window.addEventListener('pointerup', _hbDragEnd);
  window.addEventListener('pointercancel', _hbDragEnd);
  const tick = () => {
    if (!_hbDrag) return;
    const y = _hbDrag.y, h = window.innerHeight, edge = 90;
    if (y < edge) window.scrollBy(0, -Math.ceil((edge - y) / 6));
    else if (y > h - edge - 70) window.scrollBy(0, Math.ceil((y - (h - edge - 70)) / 6));
    _hbDragPlace();
    _hbDrag.raf = requestAnimationFrame(tick);
  };
  _hbDrag.raf = requestAnimationFrame(tick);
}
function _hbDragMove(e) { if (_hbDrag) { _hbDrag.y = e.clientY; _hbDragPlace(); } }
function _hbDragPlace() {
  const d = _hbDrag, b = d.b;
  const dy = () => d.y + window.scrollY - d.y0;
  b.style.transform = 'translateY(' + dy() + 'px)';
  const r = b.getBoundingClientRect(), mid = r.top + r.height / 2;
  const vis = n => n && !n.classList.contains('hb-off');
  let p = b.previousElementSibling; while (p && !vis(p)) p = p.previousElementSibling;
  let n = b.nextElementSibling; while (n && !vis(n)) n = n.nextElementSibling;
  let moved = null;
  if (p) { const pr = p.getBoundingClientRect(); if (mid < pr.top + pr.height / 2) moved = () => p.before(b); }
  if (!moved && n) { const nr = n.getBoundingClientRect(); if (mid > nr.top + nr.height / 2) moved = () => n.after(b); }
  if (!moved) return;
  const before = b.getBoundingClientRect().top;
  moved();
  const after = b.getBoundingClientRect().top;
  d.y0 += after - before;   // where it now sits: the block stays under the finger
  b.style.transform = 'translateY(' + dy() + 'px)';
  try { navigator.vibrate?.(8); } catch (err) {}
}
function _hbDragEnd() {
  const d = _hbDrag;
  if (!d) return;
  cancelAnimationFrame(d.raf);
  _hbDrag = null;
  window.removeEventListener('pointermove', _hbDragMove);
  window.removeEventListener('pointerup', _hbDragEnd);
  window.removeEventListener('pointercancel', _hbDragEnd);
  d.b.classList.remove('hb-lift');
  d.b.classList.add('hb-drop');
  d.b.style.transform = '';
  setTimeout(() => d.b.classList.remove('hb-drop'), 220);
  _hbSaveOrder();
}

// While arranging, a tap on a block opens nothing (only the editor's own buttons work)
document.addEventListener('click', e => {
  if (!window._hmArr) return;
  if (!e.target.closest('#hb-list')) return;
  if (e.target.closest('button[data-hm]')) return;
  e.preventDefault(); e.stopPropagation();
}, true);

homeLayoutApply();
