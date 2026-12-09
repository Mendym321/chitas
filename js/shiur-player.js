// js/shiur-player.js
// PROTOTYPE: listen to the day's shiur while you read (Tanya and Chumash,
// Rabbi Gordon, from Chabad.org's podcast feed via /api/shiur).
//
// Hidden from everyone unless switched on, because the app loads this website
// live: open the site once with ?audio=1 to turn it on (?audio=0 turns it off).
// Not for release without Chabad.org's written permission.
//
// index.html calls two things:
//   ShiurPlayer.show(sectionId, isoDate)  when the reader opens or changes day
//   ShiurPlayer.hide()                    when the reader closes
(function () {
  // ── 1. The on/off switch ──────────────────────────────────────────────────
  // localStorage keeps the choice on this device, so ?audio=1 is needed once.
  const q = new URLSearchParams(location.search).get('audio');
  if (q === '1') localStorage.setItem('chitasAudio', '1');
  if (q === '0') localStorage.removeItem('chitasAudio');
  const ON = localStorage.getItem('chitasAudio') === '1';

  const SECTIONS = ['tanya', 'chumash'];   // the ones /api/shiur knows
  const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];

  // ── 2. State: what's loaded and the one <audio> element that plays it ─────
  let current = null;        // { key, title, speaker, url }
  let wanted = null;         // the key the reader is showing now
  let bar = null;            // the player bar (built the first time it's needed)
  const audio = new Audio();
  audio.preload = 'metadata';   // fetch the length straight away, the sound only on Play

  // ── 3. Small helpers ─────────────────────────────────────────────────────
  const $ = sel => bar.querySelector(sel);
  // 75 seconds → "1:15"; 3725 → "1:02:05"
  const clock = s => {
    if (!isFinite(s)) return '–:––';
    s = Math.floor(s);
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };
  const posKey = key => 'shiurPos:' + key;    // where you stopped in each shiur
  const savePlace = () => {
    if (current && audio.currentTime > 5) localStorage.setItem(posKey(current.key), String(Math.floor(audio.currentTime)));
  };

  // ── 4. Build the bar (HTML + CSS), once ──────────────────────────────────
  const ICON = {
    play:  '<path d="M8 5v14l11-7z" fill="currentColor"/>',
    pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/>',
  };
  const svg = (name, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

  function build() {
    const css = document.createElement('style');
    css.textContent = `
      #shiur-bar { display:none; align-items:center; gap:10px; margin:0 0 8px; padding:8px 10px; border-radius:var(--r-m); background:var(--card2); }
      #shiur-bar.on { display:flex; }
      #shiur-bar button { border:none; background:none; color:var(--t1); cursor:pointer; display:flex; align-items:center; justify-content:center; font-family:inherit; padding:0; }
      #shiur-bar .sp-play { width:40px; height:40px; border-radius:50%; flex-shrink:0; background:var(--rc, var(--ink)); color:var(--rc-on, #fff); }
      #shiur-bar .sp-skip { min-width:34px; height:28px; flex-shrink:0; border-radius:999px !important; font:800 12px var(--ui-font) !important; color:var(--t2) !important; font-variant-numeric:tabular-nums; }
      #shiur-bar .sp-mid { flex:1; min-width:0; }
      #shiur-bar .sp-title { font:700 13px/1.25 var(--ui-font); color:var(--t1); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      #shiur-bar .sp-row { display:flex; align-items:center; gap:6px; margin-top:3px; font:600 11px var(--ui-font); color:var(--t3); font-variant-numeric:tabular-nums; }
      #shiur-bar input[type=range] { flex:1; min-width:0; accent-color:var(--rc, var(--ink)); height:18px; margin:0; }
      #shiur-bar .sp-speed { min-width:38px; height:28px; border-radius:999px !important; background:var(--card) !important; font:800 12px var(--ui-font) !important; flex-shrink:0; }
    `;
    document.head.appendChild(css);

    bar = document.createElement('div');
    bar.id = 'shiur-bar';
    bar.innerHTML = `
      <button class="sp-play" aria-label="Play shiur">${svg('play', 20)}</button>
      <div class="sp-mid">
        <div class="sp-title"></div>
        <div class="sp-row">
          <span class="sp-now">0:00</span>
          <input type="range" min="0" max="100" step="1" value="0" aria-label="Position in shiur">
          <span class="sp-len">–:––</span>
        </div>
      </div>
      <button class="sp-skip" data-by="-15" aria-label="Back 15 seconds">−15</button>
      <button class="sp-skip" data-by="15" aria-label="Forward 15 seconds">+15</button>
      <button class="sp-speed" aria-label="Playback speed">1×</button>`;

    // It sits at the top of the reader's bottom bar, above Mark as learned
    const home = document.getElementById('reader-bottom-bar');
    home.insertBefore(bar, home.firstChild);

    // ── 5. What each control does ──────────────────────────────────────────
    $('.sp-play').onclick = () => (audio.paused ? audio.play() : audio.pause());
    bar.querySelectorAll('.sp-skip').forEach(b => {
      b.onclick = () => { audio.currentTime = Math.max(0, audio.currentTime + Number(b.dataset.by)); };
    });
    $('.sp-speed').onclick = () => {
      const next = SPEEDS[(SPEEDS.indexOf(audio.playbackRate) + 1) % SPEEDS.length];
      audio.playbackRate = next;
      localStorage.setItem('shiurSpeed', String(next));
      $('.sp-speed').textContent = next + '×';
    };
    const slider = $('input[type=range]');
    slider.oninput = () => { if (isFinite(audio.duration)) audio.currentTime = audio.duration * slider.value / 100; };
  }

  // ── 6. Keep the bar in step with the audio ───────────────────────────────
  // The <audio> element announces what happens ("play", "timeupdate" …);
  // each listener below redraws the part of the bar that changed.
  const drawPlay = () => {
    if (!bar) return;
    const b = $('.sp-play');
    b.innerHTML = svg(audio.paused ? 'play' : 'pause', 20);
    b.setAttribute('aria-label', audio.paused ? 'Play shiur' : 'Pause shiur');
  };
  audio.addEventListener('play', drawPlay);
  audio.addEventListener('pause', () => { drawPlay(); savePlace(); });
  audio.addEventListener('loadedmetadata', () => {
    if (!bar) return;
    $('.sp-len').textContent = clock(audio.duration);
    // Back where you stopped last time (unless that was the very end)
    const saved = Number(localStorage.getItem(posKey(current.key)) || 0);
    if (saved && saved < audio.duration - 10) audio.currentTime = saved;
  });
  let lastSave = 0;
  audio.addEventListener('timeupdate', () => {
    if (!bar) return;
    $('.sp-now').textContent = clock(audio.currentTime);
    if (isFinite(audio.duration)) $('input[type=range]').value = String(100 * audio.currentTime / audio.duration);
    if (Date.now() - lastSave > 5000) { lastSave = Date.now(); savePlace(); }   // every 5 seconds
  });
  audio.addEventListener('ended', () => { if (current) localStorage.removeItem(posKey(current.key)); });

  // ── 7. Load the day's shiur ──────────────────────────────────────────────
  async function load(sid, iso) {
    const key = sid + ':' + iso;
    if (current && current.key === key) { bar.classList.add('on'); return; }   // already loaded

    bar.classList.remove('on');
    savePlace();
    audio.pause();                       // a different day or sefer: the old shiur stops
    let info;
    try {
      const r = await fetch(`/api/shiur?section=${sid}&date=${iso}`);
      if (!r.ok) return;                 // no shiur that day (or offline): no bar
      info = await r.json();
    } catch (e) { return; }
    if (wanted !== key) return;          // you moved on while it loaded

    current = { key, ...info };
    audio.src = info.url;
    audio.playbackRate = Number(localStorage.getItem('shiurSpeed')) || 1;
    $('.sp-speed').textContent = audio.playbackRate + '×';
    // "Tanya: Chapter 4 - Part 1" → "Chapter 4 · Part 1": the reader already says which sefer
    const short = info.title.replace(/^(Tanya:|Rabbi Gordon -)\s*/, '').replace(/ - /g, ' · ');
    $('.sp-title').textContent = `${short} · R. ${info.speaker.split(' ').pop()}`;
    $('.sp-now').textContent = '0:00';
    $('.sp-len').textContent = info.duration || '–:––';
    $('input[type=range]').value = '0';
    drawPlay();
    bar.classList.add('on');

    // The lock screen and Control Center show what's playing
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: info.title, artist: info.speaker, album: 'Chitas' });
      navigator.mediaSession.setActionHandler('seekbackward', () => { audio.currentTime -= 15; });
      navigator.mediaSession.setActionHandler('seekforward', () => { audio.currentTime += 15; });
    }
  }

  // ── 8. What index.html calls ─────────────────────────────────────────────
  window.ShiurPlayer = {
    show(sid, iso) {
      if (!ON) return;
      if (!bar) build();
      wanted = SECTIONS.includes(sid) && iso ? sid + ':' + iso : null;
      if (!wanted) { bar.classList.remove('on'); audio.pause(); return; }
      load(sid, iso);
    },
    hide() {
      if (!bar) return;
      savePlace();
      audio.pause();           // closing the reader stops the shiur (for now)
      bar.classList.remove('on');
      wanted = null;
    },
  };
})();
