// js/shiur-player.js
// PROTOTYPE: listen to the day's shiur while you read (Tanya and Chumash,
// Rabbi Gordon, from Chabad.org's podcast feed via /api/shiur), and, where a
// sync file exists, follow along: the paragraph being taught is lit, the text
// keeps up with the shiur, and each paragraph has a ▶ time to jump to it.
//
// Hidden from everyone unless switched on, because the app loads this website
// live: open the site once with ?audio=1 to turn it on (?audio=0 turns it off).
// Not for release without Chabad.org's written permission.
//
// index.html calls two things:
//   ShiurPlayer.show(sectionId, isoDate)  when the reader opens or changes day
//   ShiurPlayer.hide()                    when the reader closes
//
// Sync files: /data/shiur-sync/<section>-<date>.json
//   { "audio": "4900786", "marks": { "t0": 41.2, "t1": 118.5, … } }
//   audio = the number in the mp3's address (so a sync never meets the wrong
//   recording); marks = where each paragraph (its data-u in the reader) starts,
//   in seconds. Made by tools/shiur-sync (Whisper + matching to the text).
(function () {
  // ── 1. The on/off switch ──────────────────────────────────────────────────
  // localStorage keeps the choice on this device, so ?audio=1 is needed once.
  const q = new URLSearchParams(location.search).get('audio');
  if (q === '1') localStorage.setItem('chitasAudio', '1');
  if (q === '0') localStorage.removeItem('chitasAudio');
  const ON = localStorage.getItem('chitasAudio') === '1';

  const SECTIONS = ['tanya', 'chumash'];   // the ones /api/shiur knows
  const HEBREW = { tanya: 'תניא', chumash: 'חומש' };
  const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];

  // ── 2. State ─────────────────────────────────────────────────────────────
  let current = null;        // { key, sid, title, speaker, url, sync }
  let wanted = null;         // the key the reader is showing now
  let mini = null, sheet = null, backPill = null;   // built the first time they're needed
  let dragging = false;      // a finger on a slider: the audio mustn't move it
  let litId = null;          // the paragraph lit now (data-u)
  let detached = false;      // you scrolled away while following
  const audio = new Audio();
  audio.preload = 'metadata';   // fetch the length straight away, the sound only on Play

  // ── 3. Small helpers ─────────────────────────────────────────────────────
  // 75 seconds → "1:15"; 3725 → "1:02:05"
  const clock = s => {
    if (!isFinite(s) || s < 0) return '–:––';
    s = Math.floor(s);
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };
  const all = sel => document.querySelectorAll(sel);
  const posKey = key => 'shiurPos:' + key;    // where you stopped in each shiur
  const savePlace = () => {
    if (current && audio.currentTime > 5) localStorage.setItem(posKey(current.key), String(Math.floor(audio.currentTime)));
  };
  const following = () => localStorage.getItem('shiurFollow') !== '0';   // on unless you turned it off
  const reader = () => document.getElementById('native-reader');

  const ICON = {
    play:  '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/>',
    pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/>',
    down:  '<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    wave:  '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    follow:'<path d="M5 6h14M5 12h9M5 18h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M17 10l3 2-3 2z" fill="currentColor"/>',
  };
  const svg = (name, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;
  // −15 / +30: a circle that turns back or forward, with the seconds inside it
  const skipIcon = (by, size) => {
    const back = by < 0;
    const arc = back ? 'M16 6.5A10.5 10.5 0 1 0 25.1 11.75' : 'M16 6.5A10.5 10.5 0 1 1 6.9 11.75';
    const head = back ? 'M19.5 3L16 6.5l3.5 3.5' : 'M12.5 3L16 6.5 12.5 10';
    return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true"><path d="${arc}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="${head}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><text x="16" y="20.6" text-anchor="middle" font-size="9.5" font-weight="800" fill="currentColor" style="font-family:var(--ui-font)">${Math.abs(by)}</text></svg>`;
  };

  // ── 4. The look ──────────────────────────────────────────────────────────
  // --rc / --rc-on are the reader's own colour (purple for Tanya, gold for
  // Chumash), so the player always belongs to what you're reading.
  const CSS = `
    /* The mini player: a card above Mark as learned */
    #sp-mini { display:none; position:relative; align-items:center; gap:12px; margin:0 0 10px; padding:8px 8px 8px 8px; border-radius:18px; background:var(--card); box-shadow:0 1px 2px rgba(0,0,0,.06), 0 4px 14px rgba(0,0,0,.07); cursor:pointer; overflow:hidden; -webkit-tap-highlight-color:transparent; }
    #sp-mini.on { display:flex; }
    #sp-mini .sp-art { width:44px; height:44px; border-radius:12px; flex-shrink:0; }
    #sp-mini .sp-txt { flex:1; min-width:0; }
    #sp-mini .sp-t { font:800 14px/1.25 var(--ui-font); color:var(--t1); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    #sp-mini .sp-s { font:600 12px/1.3 var(--ui-font); color:var(--t3); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-variant-numeric:tabular-nums; margin-top:1px; }
    #sp-mini .sp-line { position:absolute; left:0; bottom:0; height:3px; width:100%; background:color-mix(in srgb, var(--t3) 18%, transparent); }
    #sp-mini .sp-line i { display:block; height:100%; width:0; background:var(--rc, var(--ink)); border-radius:0 3px 3px 0; }
    .sp-btn { border:none; background:none; color:var(--t1); cursor:pointer; display:flex; align-items:center; justify-content:center; padding:0; font-family:inherit; -webkit-tap-highlight-color:transparent; }
    .sp-btn:active { transform:scale(.92); }
    #sp-mini .sp-play { width:44px; height:44px; border-radius:50%; flex-shrink:0; background:var(--rc, var(--ink)); color:var(--rc-on, #fff); }

    /* The artwork: the sefer's name on its colour */
    .sp-art { display:flex; align-items:center; justify-content:center; background:linear-gradient(145deg, color-mix(in srgb, var(--rc, var(--ink)) 82%, #fff), var(--rc, var(--ink)) 55%, color-mix(in srgb, var(--rc, var(--ink)) 70%, #000)); color:var(--rc-on, #fff); font-family:'Vilna','Frank Ruhl Libre',serif; font-weight:700; direction:rtl; }
    #sp-mini .sp-art { font-size:17px; }

    /* The full player: a sheet over the reader */
    #sp-sheet { position:absolute; inset:0; z-index:30; display:none; }
    #sp-sheet.on { display:block; }
    #sp-sheet .sp-shade { position:absolute; inset:0; background:rgba(20,16,12,.42); opacity:0; transition:opacity .25s; }
    #sp-sheet .sp-panel { position:absolute; left:0; right:0; bottom:0; max-width:560px; margin:0 auto; background:var(--bg); border-radius:28px 28px 0 0; padding:10px 24px calc(22px + env(safe-area-inset-bottom, 0px)); box-shadow:0 -10px 40px rgba(0,0,0,.2); transform:translateY(100%); transition:transform .32s cubic-bezier(.2,.8,.25,1); }
    #sp-sheet.open .sp-shade { opacity:1; }
    #sp-sheet.open .sp-panel { transform:none; }
    #sp-sheet .sp-grab { width:38px; height:5px; border-radius:3px; background:color-mix(in srgb, var(--t3) 40%, transparent); margin:0 auto 6px; }
    #sp-sheet .sp-top { display:flex; align-items:center; justify-content:space-between; height:36px; }
    #sp-sheet .sp-top .lbl { margin:0; }
    #sp-sheet .sp-close { width:36px; height:36px; border-radius:50%; background:var(--card2); color:var(--t2); }
    #sp-sheet .sp-art { width:min(62vw, 240px); aspect-ratio:1; border-radius:26px; margin:14px auto 22px; flex-direction:column; gap:6px; box-shadow:0 18px 40px color-mix(in srgb, var(--rc, #000) 35%, transparent); }
    #sp-sheet .sp-art b { font-size:56px; line-height:1; }
    #sp-sheet .sp-art small { font:700 13px var(--ui-font); letter-spacing:.4px; opacity:.85; direction:ltr; }
    #sp-sheet .sp-t { font:800 21px/1.2 var(--title-font); color:var(--t1); }
    #sp-sheet .sp-s { font:600 14px/1.35 var(--ui-font); color:var(--t3); margin-top:3px; }
    #sp-sheet .sp-scrub { margin:20px 0 2px; }
    #sp-sheet .sp-times { display:flex; justify-content:space-between; font:700 12px var(--ui-font); color:var(--t3); font-variant-numeric:tabular-nums; }
    #sp-sheet .sp-ctrls { display:flex; align-items:center; justify-content:center; gap:34px; margin:12px 0 20px; }
    #sp-sheet .sp-skip { width:60px; height:60px; border-radius:50%; color:var(--t1); flex-shrink:0; }
    #sp-sheet .sp-play { width:78px; height:78px; flex-shrink:0; border-radius:50%; background:var(--rc, var(--ink)); color:var(--rc-on, #fff); box-shadow:0 8px 22px color-mix(in srgb, var(--rc, #000) 35%, transparent); }
    #sp-sheet .sp-row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
    #sp-sheet .sp-speed { min-width:64px; justify-content:center; }
    #sp-sheet .sp-pill { height:38px; padding:0 16px; border-radius:999px; background:var(--card2); font:800 13px var(--ui-font); color:var(--t1); gap:7px; }
    #sp-sheet .sp-pill[aria-pressed="true"] { background:var(--rc, var(--ink)); color:var(--rc-on, #fff); }
    #sp-sheet .sp-pill[hidden] { display:none; }

    /* The slider: a filled line and a round thumb in the reader's colour */
    .sp-scrub { -webkit-appearance:none; appearance:none; display:block; width:100%; height:26px; background:transparent; margin:0; --p:0%; cursor:pointer; }
    .sp-scrub::-webkit-slider-runnable-track { height:6px; border-radius:3px; background:linear-gradient(to right, var(--rc, var(--ink)) var(--p), color-mix(in srgb, var(--t3) 25%, transparent) var(--p)); }
    .sp-scrub::-webkit-slider-thumb { -webkit-appearance:none; width:18px; height:18px; border-radius:50%; background:var(--rc, var(--ink)); margin-top:-6px; box-shadow:0 1px 5px rgba(0,0,0,.3); border:2px solid var(--bg); }
    .sp-scrub::-moz-range-track { height:6px; border-radius:3px; background:color-mix(in srgb, var(--t3) 25%, transparent); }
    .sp-scrub::-moz-range-progress { height:6px; border-radius:3px; background:var(--rc, var(--ink)); }
    .sp-scrub::-moz-range-thumb { width:16px; height:16px; border-radius:50%; background:var(--rc, var(--ink)); border:2px solid var(--bg); }

    /* Following along in the text */
    .tz-p.sp-cur, [data-u].sp-cur { background:color-mix(in srgb, var(--rc) 9%, transparent); box-shadow:0 0 0 10px color-mix(in srgb, var(--rc) 9%, transparent); border-radius:6px; transition:background .35s, box-shadow .35s; }
    .tz-p.both:has(> .sp-jump) { row-gap:2px; }
    .sp-jump { grid-column:1 / -1; display:inline-flex; align-items:center; gap:5px; height:24px; padding:0 10px 0 8px; margin:0 0 6px; border:none; border-radius:999px; background:color-mix(in srgb, var(--rc) 12%, transparent); color:var(--rc); font:800 11.5px var(--ui-font); font-variant-numeric:tabular-nums; cursor:pointer; justify-self:start; }
    .sp-cur > .sp-jump { background:var(--rc); color:var(--rc-on, #fff); }
    #sp-back { position:absolute; left:50%; bottom:calc(100% + 10px); transform:translateX(-50%); display:none; align-items:center; gap:7px; height:38px; padding:0 16px; border-radius:999px; border:none; background:var(--rc, var(--ink)); color:var(--rc-on, #fff); font:800 13px var(--ui-font); box-shadow:0 6px 20px rgba(0,0,0,.22); cursor:pointer; white-space:nowrap; z-index:7; }
    #sp-back.on { display:flex; }
    @media (prefers-reduced-motion: reduce) { #sp-sheet .sp-panel, #sp-sheet .sp-shade { transition:none; } }
  `;

  // ── 5. Build the pieces, once ────────────────────────────────────────────
  function build() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    const bottom = document.getElementById('reader-bottom-bar');
    const panel = document.getElementById('chabad-panel');

    // The mini player: tap it for the full player, or just press play
    mini = document.createElement('div');
    mini.id = 'sp-mini';
    mini.setAttribute('role', 'button');
    mini.setAttribute('aria-label', 'Open the shiur player');
    mini.innerHTML = `
      <div class="sp-art" aria-hidden="true"></div>
      <div class="sp-txt"><div class="sp-t"></div><div class="sp-s"></div></div>
      <button class="sp-btn sp-play" aria-label="Play shiur">${svg('play', 22)}</button>
      <div class="sp-line"><i></i></div>`;
    bottom.insertBefore(mini, bottom.firstChild);
    mini.onclick = e => { if (!e.target.closest('.sp-play')) openSheet(); };
    mini.querySelector('.sp-play').onclick = togglePlay;

    // "Back to the shiur" floats above the bottom bar when you've scrolled away
    backPill = document.createElement('button');
    backPill.id = 'sp-back';
    backPill.innerHTML = `${svg('wave', 16)}<span>Back to the shiur</span>`;
    backPill.onclick = () => { detached = false; backPill.classList.remove('on'); bringIntoView(true); };
    bottom.appendChild(backPill);

    // The full player
    sheet = document.createElement('div');
    sheet.id = 'sp-sheet';
    sheet.innerHTML = `
      <div class="sp-shade"></div>
      <div class="sp-panel" role="dialog" aria-label="Shiur player">
        <div class="sp-grab"></div>
        <div class="sp-top"><p class="lbl">Now playing</p><button class="sp-btn sp-close" aria-label="Close player">${svg('down', 20)}</button></div>
        <div class="sp-art" aria-hidden="true"><b></b><small></small></div>
        <div class="sp-t"></div>
        <div class="sp-s"></div>
        <input class="sp-scrub" type="range" min="0" max="1000" step="1" value="0" aria-label="Position in shiur">
        <div class="sp-times"><span class="sp-now">0:00</span><span class="sp-left">–:––</span></div>
        <div class="sp-ctrls">
          <button class="sp-btn sp-skip" data-by="-15" aria-label="Back 15 seconds">${skipIcon(-15, 46)}</button>
          <button class="sp-btn sp-play" aria-label="Play shiur">${svg('play', 34)}</button>
          <button class="sp-btn sp-skip" data-by="30" aria-label="Forward 30 seconds">${skipIcon(30, 46)}</button>
        </div>
        <div class="sp-row">
          <button class="sp-btn sp-pill sp-speed" aria-label="Playback speed">1×</button>
          <button class="sp-btn sp-pill sp-follow" aria-pressed="true" aria-label="Follow along in the text">${svg('follow', 16)}</button>
        </div>
      </div>`;
    panel.appendChild(sheet);
    const $ = s => sheet.querySelector(s);
    $('.sp-shade').onclick = closeSheet;
    $('.sp-close').onclick = closeSheet;
    $('.sp-play').onclick = togglePlay;
    sheet.querySelectorAll('.sp-skip').forEach(b => { b.onclick = () => skip(Number(b.dataset.by)); });
    $('.sp-speed').onclick = () => {
      const next = SPEEDS[(SPEEDS.indexOf(audio.playbackRate) + 1) % SPEEDS.length];
      audio.playbackRate = next;
      localStorage.setItem('shiurSpeed', String(next));
      drawSpeed();
    };
    $('.sp-follow').onclick = () => {
      localStorage.setItem('shiurFollow', following() ? '0' : '1');
      detached = false;
      drawFollow();
      decorate();
      if (following()) bringIntoView(true);
    };
    // Dragging the slider: show the time under your finger, jump when you let go
    const scrub = $('.sp-scrub');
    scrub.oninput = () => {
      dragging = true;
      const t = audio.duration * scrub.value / 1000;
      scrub.style.setProperty('--p', scrub.value / 10 + '%');
      $('.sp-now').textContent = clock(t);
      $('.sp-left').textContent = '−' + clock(audio.duration - t);
    };
    scrub.onchange = () => { if (isFinite(audio.duration)) audio.currentTime = audio.duration * scrub.value / 1000; dragging = false; };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet.classList.contains('open')) { e.stopPropagation(); closeSheet(); } }, true);

    // You touching the text while it follows the shiur: it stops following
    // (until you tap "Back to the shiur"), so nothing moves under your finger
    const r = reader();
    ['touchstart', 'wheel', 'mousedown'].forEach(ev => r.addEventListener(ev, e => {
      if (e.target.closest('.sp-jump')) return;
      if (current?.sync && following() && !audio.paused && !detached) { detached = true; backPill.classList.add('on'); }
    }, { passive: true }));

    // The reader redraws its text (a new language, the guide on or off):
    // put the ▶ times and the light back
    new MutationObserver(() => { litId = null; decorate(); tick(); }).observe(document.getElementById('native-reader-content'), { childList: true });
  }

  // ── 6. Actions ───────────────────────────────────────────────────────────
  function togglePlay(e) {
    if (e) e.stopPropagation();
    if (audio.paused) audio.play().catch(() => {}); else audio.pause();
  }
  function skip(by) { audio.currentTime = Math.min(Math.max(0, audio.currentTime + by), (audio.duration || 1e9) - 1); }
  function openSheet() {
    sheet.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('open')));   // on screen first, then slide up
  }
  function closeSheet() {
    sheet.classList.remove('open');
    setTimeout(() => { if (!sheet.classList.contains('open')) sheet.classList.remove('on'); }, 330);
  }

  // ── 7. Drawing: keep everything in step with the audio ───────────────────
  // The <audio> element announces what happens ("play", "timeupdate" …);
  // each listener redraws the part that changed.
  function drawPlay() {
    if (!mini) return;
    [mini, sheet].forEach(root => {
      const b = root.querySelector('.sp-play');
      b.innerHTML = svg(audio.paused ? 'play' : 'pause', root === mini ? 22 : 34);
      b.setAttribute('aria-label', audio.paused ? 'Play shiur' : 'Pause shiur');
    });
  }
  function drawSpeed() { sheet.querySelector('.sp-speed').textContent = audio.playbackRate + '×'; }
  function drawFollow() {
    const f = sheet.querySelector('.sp-follow');
    f.hidden = !current?.sync;   // only a shiur with a sync file can follow
    f.setAttribute('aria-pressed', String(following()));
    f.innerHTML = `${svg('follow', 16)}<span>${following() ? 'Following' : 'Follow'}</span>`;
    if (!following()) backPill.classList.remove('on');
  }
  function drawTime() {
    if (!mini) return;
    const t = audio.currentTime, d = audio.duration;
    const left = isFinite(d) ? d - t : NaN;
    mini.querySelector('.sp-line i').style.width = isFinite(d) ? (100 * t / d) + '%' : '0';
    mini.querySelector('.sp-s').textContent = `${current?.speakerShort || ''}${isFinite(left) ? ' · ' + clock(left) + ' left' : current?.duration ? ' · ' + current.duration : ''}`;
    if (dragging) return;
    const scrub = sheet.querySelector('.sp-scrub');
    const p = isFinite(d) ? 1000 * t / d : 0;
    scrub.value = String(p);
    scrub.style.setProperty('--p', p / 10 + '%');
    sheet.querySelector('.sp-now').textContent = clock(t);
    sheet.querySelector('.sp-left').textContent = isFinite(left) ? '−' + clock(left) : (current?.duration || '–:––');
  }

  // ── 8. Following along in the text ───────────────────────────────────────
  // The ▶ time chip at the top of each paragraph the sync knows
  function decorate() {
    all('.sp-jump').forEach(b => b.remove());
    all('.sp-cur').forEach(e => e.classList.remove('sp-cur'));
    litId = null;
    const marks = current?.sync?.marks;
    if (!marks || !mini.classList.contains('on')) return;
    Object.entries(marks).forEach(([id, t]) => {
      const p = document.querySelector(`#native-reader-content [data-u="${id}"]`);
      if (!p) return;
      const b = document.createElement('button');
      b.className = 'sp-jump';
      b.type = 'button';
      b.setAttribute('aria-label', 'Play the shiur from here, ' + clock(t));
      b.innerHTML = `${svg('play', 10)}${clock(t)}`;
      b.onclick = e => { e.stopPropagation(); audio.currentTime = t; detached = false; backPill.classList.remove('on'); audio.play().catch(() => {}); };
      p.insertBefore(b, p.firstChild);
    });
  }
  // Which paragraph is being taught now: the last one that has started
  function paragraphNow() {
    const marks = current?.sync?.marks;
    if (!marks) return null;
    let best = null, bestT = -1;
    for (const [id, t] of Object.entries(marks)) if (t <= audio.currentTime + 0.3 && t > bestT) { best = id; bestT = t; }
    return best;
  }
  function tick() {
    if (!current?.sync) return;
    const id = paragraphNow();
    if (id === litId) return;
    all('.sp-cur').forEach(e => e.classList.remove('sp-cur'));
    litId = id;
    if (!id) return;
    document.querySelector(`#native-reader-content [data-u="${id}"]`)?.classList.add('sp-cur');
    if (!audio.paused) bringIntoView(false);
  }
  // Scroll the lit paragraph to a quarter of the way down the screen
  function bringIntoView(always) {
    if (!litId || !following() || detached) return;
    const el = document.querySelector(`#native-reader-content [data-u="${litId}"]`), r = reader();
    if (!el || !r) return;
    const box = el.getBoundingClientRect(), view = r.getBoundingClientRect();
    const comfy = box.top >= view.top + 40 && box.top <= view.top + view.height * 0.45;
    if (comfy && !always) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    r.scrollTo({ top: r.scrollTop + box.top - view.top - view.height * 0.22, behavior: reduce ? 'auto' : 'smooth' });
  }

  // ── 9. The audio's events ────────────────────────────────────────────────
  audio.addEventListener('play', () => { drawPlay(); tick(); bringIntoView(true); });
  audio.addEventListener('pause', () => { drawPlay(); savePlace(); backPill?.classList.remove('on'); detached = false; });
  audio.addEventListener('loadedmetadata', () => {
    // Back where you stopped last time (unless that was the very end)
    const saved = Number(localStorage.getItem(posKey(current.key)) || 0);
    if (saved && saved < audio.duration - 10) audio.currentTime = saved;
    drawTime();
  });
  let lastSave = 0;
  audio.addEventListener('timeupdate', () => {
    drawTime();
    tick();
    if (Date.now() - lastSave > 5000) { lastSave = Date.now(); savePlace(); }   // every 5 seconds
  });
  audio.addEventListener('seeked', () => { litId = null; tick(); });
  audio.addEventListener('ended', () => { if (current) localStorage.removeItem(posKey(current.key)); });

  // ── 10. Load the day's shiur (and its sync, if there is one) ─────────────
  async function load(sid, iso) {
    const key = sid + ':' + iso;
    if (current && current.key === key) { mini.classList.add('on'); decorate(); tick(); return; }   // already loaded

    mini.classList.remove('on');
    savePlace();
    audio.pause();                       // a different day or sefer: the old shiur stops
    let info, sync = null;
    try {
      const r = await fetch(`/api/shiur?section=${sid}&date=${iso}`);
      if (!r.ok) return;                 // no shiur that day (or offline): no player
      info = await r.json();
    } catch (e) { return; }
    try {
      const r = await fetch(`/data/shiur-sync/${sid}-${iso}.json`);
      if (r.ok) sync = await r.json();
    } catch (e) {}
    // A sync only fits the recording it was made from
    const audioId = (info.url.match(/\/file\/(\d+)\.mp3/) || [])[1];
    if (sync && String(sync.audio) !== audioId) sync = null;
    if (wanted !== key) return;          // you moved on while it loaded

    // "Tanya: Chapter 4 - Part 1" → "Chapter 4 · Part 1": the reader already says which sefer
    const short = info.title.replace(/^(Tanya:|Rabbi Gordon -)\s*/, '').replace(/ - /g, ' · ');
    current = { key, sid, ...info, short, sync, speakerShort: 'R. ' + info.speaker.split(' ').pop() };
    audio.src = info.url;
    audio.playbackRate = Number(localStorage.getItem('shiurSpeed')) || 1;

    mini.querySelector('.sp-art').textContent = HEBREW[sid] || '';
    mini.querySelector('.sp-t').textContent = short;
    sheet.querySelector('.sp-art b').textContent = HEBREW[sid] || '';
    sheet.querySelector('.sp-art small').textContent = sid === 'tanya' ? 'Daily Tanya' : 'Daily Chumash';
    sheet.querySelector('.sp-t').textContent = short;
    sheet.querySelector('.sp-s').textContent = info.speaker + (sync ? ' · follows the text' : '');
    drawPlay(); drawSpeed(); drawFollow(); drawTime();
    mini.classList.add('on');
    decorate();

    // The lock screen and Control Center show what's playing, with its buttons
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: short, artist: info.speaker, album: sid === 'tanya' ? 'Daily Tanya' : 'Daily Chumash' });
        navigator.mediaSession.setActionHandler('play', () => audio.play());
        navigator.mediaSession.setActionHandler('pause', () => audio.pause());
        navigator.mediaSession.setActionHandler('seekbackward', () => skip(-15));
        navigator.mediaSession.setActionHandler('seekforward', () => skip(30));
      } catch (e) {}
    }
  }

  // ── 11. What index.html calls ────────────────────────────────────────────
  window.ShiurPlayer = {
    show(sid, iso) {
      if (!ON) return;
      if (!mini) build();
      wanted = SECTIONS.includes(sid) && iso ? sid + ':' + iso : null;
      if (!wanted) { mini.classList.remove('on'); closeSheet(); audio.pause(); return; }
      load(sid, iso);
    },
    hide() {
      if (!mini) return;
      savePlace();
      audio.pause();           // closing the reader stops the shiur (for now)
      mini.classList.remove('on');
      closeSheet();
      wanted = null;
    },
  };
})();
