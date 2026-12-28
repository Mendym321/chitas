// ── Learning a chapter of Tehillim (your birthday kapitel) ────────────────────
// On your birthday you start saying a new chapter, and the Rebbe Rayatz wrote
// that you should learn it too (Igros Kodesh vol. 10, p. 53). This page helps:
//
//   Explained  The whole chapter, each verse in Hebrew and English. Above it a
//              few plain sentences on what the chapter is about; under some
//              verses short ideas from the meforshim, each with its name; and
//              dotted words in the English that open what the Hebrew word means.
//              All of it is written ahead (data/kapitel/<n>.json), only from
//              what the meforshim say, and checked against the Hebrew. A chapter
//              not written yet still has its verses, and the Meforshim tab.
//   Meforshim  Each verse in Hebrew and English, and under it the names of
//              the meforshim on it. Tap a name to open it (or close it); what's
//              open shows on every verse, side by side like a sefer, untouched,
//              as Sefaria has them.
//
// No AI runs here: what isn't written ahead simply isn't shown.
// Opened from Personal Tehillim (index.html, _kpExtras). Same names everywhere:
// KP_NAMES is how each meforash is called on every label, chip and note.

const KP_NAMES = {
  rashi: 'Rashi', md: 'Metzudas David', mt: 'Metzudas Tziyon', radak: 'Radak', ie: 'Ibn Ezra', malbim: 'Malbim',
};
const KP_SEFARIA = {
  rashi: 'Rashi on Psalms', md: 'Metzudat David on Psalms', mt: 'Metzudat Zion on Psalms',
  radak: 'Radak on Psalms', ie: 'Ibn Ezra on Psalms', malbim: 'Malbim on Psalms',
};
const KP_DEFAULT_ON = ['rashi', 'md'];   // Hayom Yom: the careful learned Tehillim "with Rashi and the Metzudos"

const _kp = { n: 0, tab: 'explained', data: {}, mef: {}, text: {}, from: 0, to: 0 };

function _kpPrefs() {
  try { return JSON.parse(localStorage.getItem('chitas_kp_prefs') || 'null') || { on: KP_DEFAULT_ON }; }
  catch (e) { return { on: KP_DEFAULT_ON }; }
}
function _kpSavePrefs(p) { try { localStorage.setItem('chitas_kp_prefs', JSON.stringify(p)); } catch (e) {} }

// Hebrew inside English text gets the Hebrew font
function _kpHe(s) {
  return escapeHtml(s).replace(/[\u0590-\u05FF][\u0590-\u05FF\u05F3\u05F4"'־ ]*[\u0590-\u05FF]|[\u0590-\u05FF]/g, m => '<span class="kp-he" dir="rtl">' + m + '</span>');
}

// ── Loading ──
function _kpLoadData(n) {
  if (_kp.data[n] !== undefined) return Promise.resolve(_kp.data[n]);
  return fetch('/data/kapitel/' + n + '.json').then(r => r.ok ? r.json() : null).catch(() => null)
    .then(d => (_kp.data[n] = d && d.chapter === n ? d : null));
}
// The little Hebrew intro above the kapitel (data/tehillim-intros.json, the
// Tehillim reader's copy), shown with our English of it. Never holds up the page.
function _kpLoadIntros() {
  if (_thIntroData) return Promise.resolve(_thIntroData);
  return fetch('/data/tehillim-intros.json').then(r => r.ok ? r.json() : {}).then(x => (_thIntroData = x)).catch(() => ({}));
}
function _kpLoadText(n) {
  const have = typeof _psalmText !== 'undefined' && _psalmText[n];
  if (have && typeof have === 'object') return Promise.resolve(have);
  if (_kp.text[n]) return Promise.resolve(_kp.text[n]);
  return _fetchTehillim('Psalms.' + n).then(d => {
    const he = _thChapters(d.he)[0] || [], en = _thChapters(d.text)[0] || [];
    return (_kp.text[n] = he.length ? { he, en } : null);
  }).catch(() => null);
}
// One meforash on the whole chapter: an array, a verse each, of its comments
function _kpLoadMef(n, key, lang) {
  const id = n + '|' + key + '|' + lang;
  if (_kp.mef[id]) return _kp.mef[id];
  const url = 'https://www.sefaria.org/api/v3/texts/' + encodeURIComponent(KP_SEFARIA[key] + '.' + n) + '?version=' + (lang === 'en' ? 'english' : 'hebrew');
  return (_kp.mef[id] = fetch(url).then(r => r.json()).then(d => {
    const t = d && d.versions && d.versions[0] && d.versions[0].text;
    if (!Array.isArray(t)) return [];
    return t.map(v => (Array.isArray(v) ? v : [v]).map(s => String(s || '').replace(/<b>/g, '\u0001').replace(/<\/b>/g, '\u0002').replace(/<[^>]*>/g, '').replace(/&nbsp;|&thinsp;/g, ' ').replace(/\u200e/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean));
  }).catch(() => { delete _kp.mef[id]; return null; }));
}

// ── The page ──
function openKapitel(n, who, from, to, month) {
  n = +n; if (!n) return;
  Object.assign(_kp, { n, who: who || '', from: +from || 0, to: +to || +from || 0, month: month || '' });
  let el = document.getElementById('kp-panel');
  if (!el) {
    el = document.createElement('div'); el.id = 'kp-panel';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  el.innerHTML = '<div class="kp-head"><button type="button" class="kp-x" onclick="closeKapitel()" aria-label="Close">'
    + '<svg width="18" height="18" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg></button>'
    + '<div><p class="kp-title">Chapter ' + n + '</p><p class="kp-sub">' + escapeHtml('Tehillim' + (who ? ' · ' + who : '')) + '</p></div></div>'
    + '<div class="kp-body"><div class="tz-seg kp-tabs">'
    + '<button type="button" data-t="explained" onclick="_kpTab(\'explained\')">Explained</button>'
    + '<button type="button" data-t="meforshim" onclick="_kpTab(\'meforshim\')">Meforshim</button></div>'
    + '<div id="kp-content">' + _kpSkel() + '</div></div>';
  el.style.display = 'block'; el.scrollTop = 0;
  document.documentElement.classList.add('kp-open');
  _kpTab(_kp.tab);
}
// From a button in Personal Tehillim (its data-…)
function _kpFrom(b) { const d = b.dataset; openKapitel(d.n, d.who, d.from, d.to, d.month); }
function closeKapitel() {
  const el = document.getElementById('kp-panel'); if (el) el.style.display = 'none';
  document.documentElement.classList.remove('kp-open');
  _kpCloseWord();
}
function _kpTab(t) {
  _kp.tab = t;
  document.querySelectorAll('#kp-panel .kp-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  _kpCloseWord();
  (t === 'meforshim' ? _kpRenderMef : _kpRenderExplained)();
}
const _kpVerseNum = (v, he) => '<span class="kp-n">' + (he ? _toHebrewNumeral(v) : v) + '</span>';
function _kpVerse(t, i, extra, d) {
  const v = i + 1, mark = _kp.from && v >= _kp.from && v <= _kp.to ? ' kp-mark' : '';
  const ours = d && d.en && d.en[i];
  const en = ours ? '<p class="kp-ve">' + _kpVerseNum(v) + _kpOurs(ours) + '</p>' + _kpOtherEn(t.en[i])
    : t.en[i] ? '<p class="kp-ve">' + _kpVerseNum(v) + _kpEn(t.en[i]) + '</p>' + _kpRashiMore(t.en[i]) : '';
  return '<div class="kp-v' + mark + '" data-v="' + v + '"><p class="kp-vh" dir="rtl">' + _kpVerseNum(v, true) + (t.he[i] || '') + '</p>'
    + en + (extra || '') + '</div>';
}
// Words our English supplies that aren't in the Hebrew are written in [brackets];
// they show in grey, without the brackets, like Silverstein's additions.
const _kpOurs = s => escapeHtml(s).replace(/\[([^\]]*)\]/g, '<span class="th-rashi">$1</span>');
// Our own English (data/kapitel/<n>.json "en", written from the Hebrew following
// Rashi, 28 Dec 2026) is the verse's English on this page. The translation picked
// in Settings is one tap away: Silverstein whole, with Rashi's explanations.
function _kpOtherEn(en) {
  if (!en) return '';
  const tr = _tehillimTrans(), sv = tr.id === 'silverstein';
  return '<details class="kp-rx"><summary>' + escapeHtml(tr.label) + '\'s English' + (sv ? ', with Rashi' : '') + '</summary><p>' + _thNotes(_kpClean(en)) + '</p></details>';
}
// Silverstein's English, lighter for a first read (mendel, 28 Dec 2026): Rashi's
// explanations, which he marks with round brackets "(…)" or "[(…)]", and his
// "[i.e. …]" / "[viz. …]" / "[see …]" notes are left out. His other [square]
// additions are words the sentence needs, so they stay, in grey without the brackets.
// Koren stays as it is.
function _kpEnParts(en) {
  const top = [];   // [text, isAddition]
  const stack = [];
  const rashi = []; // the explanations left out, shown on a tap
  let cur = '';
  const close = () => {
    const g = stack.pop(), inner = cur.trim();
    const drop = g.open === '(' || /^(\(|i\.e\.|viz\.|see )/i.test(inner) || !inner;
    if (g.open === '(' && !stack.some(x => x.open === '(')) {
      const raw = src.slice(g.at, pos - 1).replace(/[\[\]()]/g, '').replace(/,?\s*viz\.[^;]*$/i, '').trim();
      if (raw && !/^(viz\.|see )/i.test(raw) && !/^[A-Z][a-z]+ (I+ )?\d+:\d+$/.test(raw)) rashi.push(raw);
    }
    if (!stack.length) {
      if (g.outer) top.push([g.outer, false]);
      if (!drop) top.push([cur, true]);
      cur = '';
    } else cur = g.outer + (drop ? '' : cur);
  };
  const src = String(en);
  let pos = 0;
  for (const c of src) {
    pos++;
    if (c === '[' || c === '(') { stack.push({ open: c, outer: cur, at: pos }); cur = ''; continue; }
    // Sefaria's copy sometimes leaves a bracket unclosed: "]" also closes any "(" left open inside it
    if (c === ']' && stack.some(g => g.open === '[')) { while (stack.at(-1).open === '(') close(); close(); continue; }
    if (c === ')' && stack.at(-1)?.open === '(') { close(); continue; }
    cur += c;
  }
  while (stack.length) close();
  if (cur) top.push([cur, false]);
  // A verse Silverstein put wholly in brackets (e.g. 107:39) stays whole
  if (top.filter(x => !x[1]).map(x => x[0]).join('').trim().split(/\s+/).length < 4) return null;
  top.rashi = rashi.filter(Boolean);
  return top;
}
function _kpEnPlainText(en) {
  const parts = _kpEnParts(en);
  if (!parts) return String(en);
  return parts.map(x => x[0]).join('').replace(/\s+/g, ' ').replace(/ ([,.;:!?])/g, '$1').replace(/([.,;:])\1+/g, '$1').trim();
}
// The verse as Silverstein wrote it, with Rashi's explanations, one tap away
function _kpRashiMore(en) {
  const parts = _tehillimTrans().id === 'silverstein' && _kpEnParts(en);
  if (!parts || !parts.rashi.length) return '';
  return '<details class="kp-rx"><summary>With Rashi\'s explanation</summary><p>' + _thNotes(_kpClean(en)) + '</p></details>';
}
const _kpClean = s => String(s).replace(/\b([LG])[\s\u00A0]+(rd|d)\b/g, '$1-$2').replace(/\s+/g, ' ').replace(/ ([,.;:!?])/g, '$1').trim();
function _kpEn(en) {
  en = _kpClean(en);
  const parts = _tehillimTrans().id === 'silverstein' && _kpEnParts(en);
  if (!parts) return _thNotes(en);
  const h = parts.map(([t, add]) => add ? '<span class="th-rashi">' + escapeHtml(t) + '</span>' : escapeHtml(t)).join('');
  return '<span class="th-sv">' + h.replace(/\s+/g, ' ').replace(/ ([,.;:!?])/g, '$1').replace(/([.,;:])\1+/g, '$1').trim() + '</span>';
}
function _kpScrollToMark() {
  const m = document.querySelector('#kp-panel .kp-mark');
  const el = document.getElementById('kp-panel');
  if (m && el) el.scrollTop = m.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 120;
}
// Loading looks the same as in every reader: soft lines, and what's opening
function _kpSkel() {
  return '<div role="status"><div class="rd-sk" aria-hidden="true"><u></u><u></u><u></u><u></u><u></u><u></u></div>'
    + '<p style="font-size:var(--fs-2);color:var(--t3);text-align:center;margin-top:22px;">Opening chapter ' + _kp.n + '…</p></div>';
}
function _kpFailed(again) {
  // The same as every reader's (index.html, _readerFail)
  const why = typeof _failWhy === 'function' ? _failWhy() : 'Couldn\'t load this chapter.';
  return '<div class="rd-fail"><p>' + why + '</p><button type="button" onclick="' + again + '">Try again</button></div>';
}

async function _kpRenderExplained() {
  const n = _kp.n, box = document.getElementById('kp-content');
  const [d, t] = await Promise.all([_kpLoadData(n), _kpLoadText(n), _kpLoadIntros()]);
  if (_kp.n !== n || _kp.tab !== 'explained' || !box.isConnected) return;
  if (!t) { box.innerHTML = _kpFailed('_kpTab(\'explained\')'); return; }
  let h = '';
  if (_kp.from) h += _kpMonthLine();
  if (d) h += '<p class="lbl">About this chapter</p><div class="kp-about">' + _kpHe(d.about) + '</div>';
  else h += '<p class="kp-soon">This chapter\'s explanation isn\'t written yet. Here are its verses, and the Meforshim tab has the meforshim on each one.</p>';
  if (d && d.header) {
    const he = _thIntros()[n];
    h += '<div class="kp-hdr">' + (he ? '<p class="th-intro">' + escapeHtml(he) + '</p>' : '') + '<p class="kp-hdr-en">' + _kpOurs(d.header) + '</p></div>';
  }
  h += t.he.map((_, i) => {
    const notes = d ? (d.notes || []).filter(x => x.v === i + 1) : [];
    return _kpVerse(t, i, notes.map(x => '<div class="kp-note"><b>' + escapeHtml(x.src) + '</b> ' + _kpHe(x.text) + '</div>').join(''), d);
  }).join('');
  if (d) h += '<p class="kp-credit">Every note names the meforash it comes from. ' + (d.en ? (d.header ? 'The English of the verses and of the little intro is our own, translated from the Hebrew' : 'The English of the verses is our own, translated from the Hebrew') + ' following Rashi. Words in grey are added for the sense.' : 'The English of the verses is ' + escapeHtml(_tehillimTrans().label) + '\'s.') + '</p>';
  box.innerHTML = h;
  if (d) _kpMarkWords(d);
  _kpScrollToMark();
}

// The month's verses (opened from Rosh Chodesh)
function _kpMonthLine() {
  const v = _kp.from === _kp.to ? 'verse ' + _kp.from : 'verses ' + _kp.from + '–' + _kp.to;
  return '<p class="kp-month"><b>' + escapeHtml(_kp.month || 'This month') + '</b> · ' + v + ' of this chapter, marked below</p>';
}

// Dotted words in the English: the first place each word appears in its verse
function _kpMarkWords(d) {
  (d.words || []).forEach((w, k) => {
    const p = document.querySelector('#kp-content .kp-v[data-v="' + w.v + '"] .kp-ve');
    if (!p || !w.en) return;
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node; (node = walk.nextNode());) {
      const at = node.nodeValue.indexOf(w.en);
      if (at < 0) continue;
      const rest = node.splitText(at); rest.splitText(w.en.length);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'kp-w'; b.dataset.k = k;
      b.textContent = w.en; b.onclick = e => { e.stopPropagation(); _kpOpenWord(b, w); };
      rest.parentNode.replaceChild(b, rest);
      return;
    }
  });
}
function _kpOpenWord(btn, w) {
  const was = btn.classList.contains('open');
  _kpCloseWord(); if (was) return;
  btn.classList.add('open');
  const pop = document.createElement('div'); pop.className = 'kp-pop'; pop.id = 'kp-pop';
  pop.innerHTML = '<p class="kp-pop-he" dir="rtl">' + escapeHtml(w.he || '') + '</p><p class="kp-pop-t">' + _kpHe(w.note) + '</p><p class="kp-pop-s">' + escapeHtml((w.src || []).join(' · ')) + '</p>';
  const panel = document.getElementById('kp-panel'); panel.appendChild(pop);
  const r = btn.getBoundingClientRect(), pr = panel.getBoundingClientRect();
  pop.style.top = (r.bottom - pr.top + panel.scrollTop + 8) + 'px';
}
function _kpCloseWord() {
  document.getElementById('kp-pop')?.remove();
  document.querySelectorAll('#kp-panel .kp-w.open').forEach(b => b.classList.remove('open'));
}

async function _kpRenderMef(keepV) {
  const n = _kp.n, box = document.getElementById('kp-content'), on = _kpPrefs().on;
  const keys = Object.keys(KP_NAMES);
  if (!keepV) box.innerHTML = _kpSkel();
  const [t, d, ...got] = await Promise.all([_kpLoadText(n), _kpLoadData(n), ...keys.map(k => _kpLoadMef(n, k, 'he'))]);
  if (_kp.n !== n || _kp.tab !== 'meforshim' || !box.isConnected) return;
  if (!t) { box.innerHTML = _kpFailed('_kpTab(\'meforshim\')'); return; }
  const failed = keys.filter((k, j) => got[j] === null).map(k => KP_NAMES[k]);
  // Where you were (the verse you tapped under): back in the same place after drawing again
  const panel = document.getElementById('kp-panel'), anchor = keepV && box.querySelector('.kp-v[data-v="' + keepV + '"]');
  const before = anchor ? anchor.getBoundingClientRect().top : 0;
  let h = '<p class="kp-mef-how">Tap a name under a verse to open it, or close it. What you open stays open on every verse.</p>';
  if (failed.length) h += '<p class="kp-wait">Couldn\'t load ' + failed.join(', ') + '. <button type="button" onclick="_kpTab(\'meforshim\')">Try again</button></p>';
  h += t.he.map((_, i) => {
    const has = keys.filter((k, j) => got[j] && got[j][i] && got[j][i].length);
    if (!has.length) return _kpVerse(t, i, '', d);
    const pills = '<div class="kp-pills">' + has.map(k => '<button type="button" class="' + (on.includes(k) ? 'on' : '') + '" aria-pressed="' + on.includes(k) + '" onclick="_kpToggle(\'' + k + '\',' + (i + 1) + ')">' + KP_NAMES[k] + '</button>').join('') + '</div>';
    const open = has.filter(k => on.includes(k));
    // Open ones flow together in one block, in two columns when there's enough text,
    // the way the meforshim run around a page of Mikraos Gedolos
    const total = open.reduce((n, k) => n + got[keys.indexOf(k)][i].join(' ').length, 0);
    const boxes = open.length ? '<div class="kp-page' + (total > 260 ? ' two' : '') + '" dir="rtl">' + open.map(k =>
      '<div class="kp-src"><p class="kp-mef-n">' + KP_NAMES[k] + '</p><p class="kp-mef-t">' + got[keys.indexOf(k)][i].map(_kpDH).join(' ') + '</p></div>').join('') + '</div>' : '';
    return _kpVerse(t, i, pills + boxes, d);
  }).join('');
  h += '<p class="kp-credit">The meforshim as Sefaria has them, unedited.</p>';
  box.innerHTML = h;
  const again = keepV && box.querySelector('.kp-v[data-v="' + keepV + '"]');
  if (again) panel.scrollTop += again.getBoundingClientRect().top - before;
  else _kpScrollToMark();
}
// The words a comment is on in bold: where Sefaria marks them, else up to its
// first full stop when that's short (Rashi and the Metzudos open that way)
const _kpBold = s => escapeHtml(s).replace(/\u0001/g, '<b>').replace(/\u0002/g, '</b>');
function _kpDH(s) {
  if (s.includes('\u0001')) return _kpBold(s);
  const m = s.match(/^([^.:]{1,40}?)\.\s/);
  return m && m[1].split(' ').length <= 7 ? '<b>' + escapeHtml(m[1]) + '.</b> ' + escapeHtml(s.slice(m[0].length)) : escapeHtml(s);
}
function _kpToggle(k, v) {
  const p = _kpPrefs();
  p.on = p.on.includes(k) ? p.on.filter(x => x !== k) : [...p.on, k];
  _kpSavePrefs({ on: p.on }); _kpRenderMef(v);
}

document.addEventListener('click', e => { if (!e.target.closest?.('.kp-pop, .kp-w')) _kpCloseWord(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !document.documentElement.classList.contains('kp-open')) return;
  e.preventDefault();
  if (document.getElementById('kp-pop')) _kpCloseWord(); else closeKapitel();
});

// A link straight to a chapter: ?kapitel=<1–150> opens its page on top of the
// app (to check a chapter's explanations on a phone, or to share one)
window.addEventListener('load', () => {
  const n = +new URLSearchParams(location.search).get('kapitel');
  if (!(n >= 1 && n <= 150 && n % 1 === 0)) return;
  setTimeout(() => openKapitel(n, ''), 300);
});

// On a computer the day pane stays beside the page: anything tapped there
// (a section, Home, the day) closes the chapter first, then does its own thing
document.addEventListener('click', e => {
  if (document.documentElement.classList.contains('kp-open') && e.target.closest && e.target.closest('.tabbar, #side-unfold')) closeKapitel();
}, true);
