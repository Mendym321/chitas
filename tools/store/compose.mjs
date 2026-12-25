// Frames the raw screenshots for the stores: a headline and one line over the
// screen, in a device outline, on the app's colours.
// Usage: node compose.mjs <apple|google|ipad|feature>
import { chromium } from 'playwright';
import { readFile, mkdir } from 'node:fs/promises';

const RAW = new URL('./raw/', import.meta.url).pathname;   // made by shoot.mjs (not kept in git)
const OUTROOT = new URL('../../docs/store/', import.meta.url).pathname;   // straight into docs/store
const target = process.argv[2] || 'apple';

const C = { cream: ['#F3EBDB', '#1F1B16', '#6B6152'], gold: ['#E0A030', '#2E1E00', '#5A3E06'], purple: ['#8B54B0', '#FFFFFF', '#EBDDF5'],
  blue: ['#3F6FC0', '#FFFFFF', '#DCE6F7'], ink: ['#1F1B16', '#FBF7EF', '#BFB5A4'], green: ['#5E8A3C', '#FFFFFF', '#E1EED6'] };
export const SET = [   // Apple shows up to 10 (the ones without apple: false); Google 8, picked and ordered by GOOGLE below
  { n: 1,  raw: 'today-light',     bg: 'cream',  head: 'Chitas and Rambam,<br>ready every day',      sub: 'Today’s portions, worked out for you' },
  { n: 2,  raw: 'chumash-light',   bg: 'gold',   head: 'Chumash with Rashi',                         sub: 'Hebrew and English, side by side' },
  { n: 3,  raw: 'place-light',     bg: 'blue',   head: 'Right where<br>you left off',          sub: '',
    pair: [['placeopen-light', '1', 'Close the app, come back later', 'It opens on the same line, not at the top'], ['place-light', '2', 'Switch to another device', 'It offers to go on from where you were']] },
  // The phone's lock screen that morning, with the app's reminders exactly as it sends them that day
  // (_reminderText in index.html): the part, and what's waiting; Chumash with its teaser for the day. The wallpaper is Today, blurred.
  { n: 4,  raw: 'today-light',     name: 'reminders', bg: 'ink',    head: 'A reminder for each,<br>at your time',       sub: 'Says what’s waiting, and opens right to it',
    lock: { time: '7:45', date: 'Wednesday, November 11', notes: [['now', 'Tehillim', 'Kapitlach 1–9'], ['15m ago', 'Chumash · Toldos, Revi\'i', 'Hashem appears to Yitzchak in Be\'er Sheva.']] } },
  { n: 5,  raw: 'tanya-light',     bg: 'purple', head: 'Understand<br>the Tanya',                     sub: 'A plain-English guide walks you through' },
  { n: 6,  raw: 'review-light',    bg: 'ink',    head: 'Check what<br>stayed with you',               sub: 'A few questions, written from today’s text' },
  { n: 7,  raw: 'tehillim-light',  bg: 'green',  head: 'Your Tehillim,<br>and your family’s',         sub: 'Each person’s chapter, from their Hebrew birthday' },
  { n: 8,  raw: 'progress-light',  bg: 'gold',   head: 'Watch your learning<br>add up',               sub: 'Every passuk, chapter and halacha you’ve learned' },
  { n: 9,  raw: 'hayomyom-light',  bg: 'cream',  head: 'Hayom Yom,<br>every day',                     sub: 'The original, with a clear English translation' },
  // Google only (apple: false). One picture for all three guides: each reader's coloured top bar and its
  // guide box, cut from the real screens (y: where the box sits, in the phone's points)
  { n: 12, raw: 'chumashguide-light', name: 'guides', bg: 'purple', head: 'Understand<br>what you learn', sub: 'A short guide in Chumash, Tanya and Rambam', apple: false,
    strips: [['chumashguide-light', 376, 516], ['tanyaguide-light', 376, 516], ['rambamguide-light', 420, 534]] },
  { n: 13, raw: 'chumashrashi-light', name: 'chumash-rashi', bg: 'gold', head: 'Hebrew, English<br>or both', sub: 'Chumash with Rashi, one tap away', apple: false },
  // The reminders as an Android phone shows them, on its lock screen
  { n: 14, raw: 'today-light', name: 'reminders-android', bg: 'ink', head: 'A reminder for each,<br>at your time', sub: 'Says what’s waiting, and opens right to it', apple: false,
    android: { time: '7:45', date: 'Wednesday, November 11', notes: [['now', 'Tehillim', 'Kapitlach 1–9'], ['15m', 'Chumash · Toldos, Revi\'i', 'Hashem appears to Yitzchak in Be\'er Sheva.']] } },
  { n: 17, raw: 'today-light', name: 'home', bg: 'cream', head: 'Never lose track<br>of Chitas', sub: 'See what’s done and what’s left, every day', apple: false },
  { n: 15, raw: 'review-light', name: 'review-cream', bg: 'cream', head: 'Check what<br>stayed with you', sub: 'A few questions, written from today’s text', apple: false },
  { n: 16, raw: 'more-light', name: 'more', bg: 'purple', head: 'More learning,<br>same place', sub: 'Daf Yomi, Nach, Halacha, Hayom Yom and more', apple: false },
  { n: 11, raw: 'friends-light',   bg: 'blue',   head: 'Keep up Chitas<br>with a friend',          sub: 'See when each other finishes today', apple: false },
  { n: 10, raw: 'rambam-dark',     bg: 'green',  head: 'Understand<br>the Rambam',                   sub: 'Headings, notes and tables, from the commentaries' },
];
// Google's 8, in its order (renumbered 1-8 in the file names). Its first three show in search, so after
// Today come two things other daily-learning apps don't have: the guide, and a reminder for each part.
// Chumash with Rashi (every Chitas app has it) gives its place to learning with a friend.
const GOOGLE = ['home', 'guides', 'chumash-rashi', 'reminders-android', 'friends', 'review-cream', 'tehillim', 'more'];
const SIZES = {
  apple:  { w: 1290, h: 2796, dev: 'phone', screenW: 980,  top: 560, head: 92,  sub: 44, radius: 92, bezel: 22 },
  google: { w: 1080, h: 1920, dev: 'phone', screenW: 680,  top: 380, head: 68,  sub: 33, radius: 64, bezel: 16 },   // 9:16, as Google asks for
  ipad:   { w: 2064, h: 2752, dev: 'ipad',  screenW: 1620, top: 520, head: 104, sub: 50, radius: 56, bezel: 26 },
};

import { existsSync } from 'node:fs';
const br = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });
const ctx = await br.newContext({ deviceScaleFactor: 1 });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, async r => {
  const res = await fetch(r.request().url());
  r.fulfill({ status: res.status, contentType: res.headers.get('content-type') || 'text/css', body: Buffer.from(await res.arrayBuffer()), headers: { 'Access-Control-Allow-Origin': '*' } });
});
const ICON = 'data:image/png;base64,' + (await readFile(new URL('../../icons/icon-180.png', import.meta.url))).toString('base64');
const FONTS = '<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Frank+Ruhl+Libre:wght@700&display=block" rel="stylesheet">';

if (target === 'feature') {
  const p = await ctx.newPage(); await p.setViewportSize({ width: 1024, height: 500 });
  const ring = (r, c) => `<circle cx="46" cy="46" r="${r}" fill="none" stroke="${c}" stroke-width="8"/>`;
  await p.setContent(`<html><head>${FONTS}<style>body{margin:0;width:1024px;height:500px;background:#1F1B16;color:#FBF7EF;font-family:'Bricolage Grotesque';display:flex;align-items:center;gap:60px;padding:0 84px;box-sizing:border-box}
h1{margin:0;font-size:92px;font-weight:800;letter-spacing:-3px;line-height:1}p{margin:14px 0 0;font-size:31px;font-weight:700;color:#D8CEBC;line-height:1.2}
.he{font-family:'Frank Ruhl Libre';font-size:30px;display:flex;gap:18px;margin-top:24px;direction:rtl;justify-content:flex-end}</style></head><body>
<svg width="290" height="290" viewBox="0 0 92 92">${ring(40, '#E0A030')}${ring(30, '#4E7ACB')}${ring(20, '#9560BA')}${ring(10, '#659444')}</svg>
<div><h1>Chitas</h1><p>Chumash, Tehillim, Tanya<br>and Rambam, every day</p>
<div class="he"><span style="color:#E0A030">חומש</span><span style="color:#7FA3E6">תהלים</span><span style="color:#B98CDB">תניא</span><span style="color:#8DBB6A">רמב״ם</span></div></div></body></html>`);
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
  await mkdir(OUTROOT, { recursive: true });
  await p.screenshot({ path: OUTROOT + 'feature-graphic.png' });
  console.log('feature-graphic.png');
} else {
  const S = SIZES[target];
  await mkdir(OUTROOT + target, { recursive: true });
  const p = await ctx.newPage(); await p.setViewportSize({ width: S.w, height: S.h });
  const key = it => it.name || it.raw.replace(/-(light|dark)$/, '');
  const list = target === 'google' ? GOOGLE.map((k, i) => ({ ...SET.find(it => key(it) === k), n: i + 1 })) : SET.filter(it => it.apple !== false);
  for (const it of list) {
    const [bg, fg, sub] = C[it.bg];
    const img = 'data:image/png;base64,' + (await readFile(`${RAW}${S.dev}-${it.raw}.png`)).toString('base64');
    const ratio = S.dev === 'ipad' ? 1376 / 1032 : 932 / 430, sh = Math.round(S.screenW * ratio);
    const u = Math.min(S.screenW, 1180) / 980, nw = Math.round(Math.min(S.screenW, 1180) * 0.96);
    const L = it.lock, lu = S.screenW / 430;     // the lock screen, in the phone's own points
    const lockScreen = L ? `<div class="lock" style="position:relative;width:${S.screenW}px;height:${sh}px;border-radius:${S.radius}px;overflow:hidden;background:#3a3226">
      <img src="${img}" style="position:absolute;inset:-6%;width:112%;height:112%;border-radius:0;filter:blur(${Math.round(26 * lu)}px) brightness(.62) saturate(1.25)">
      <div style="position:absolute;top:${Math.round(78 * lu)}px;width:100%;text-align:center;color:#fff">
        <div style="font-size:${Math.round(19 * lu)}px;font-weight:600;opacity:.92">${L.date}</div>
        <div style="font-size:${Math.round(92 * lu)}px;font-weight:700;letter-spacing:-.02em;line-height:1;margin-top:${Math.round(4 * lu)}px">${L.time}</div></div>
      <div style="position:absolute;top:${Math.round(330 * lu)}px;left:${Math.round(12 * lu)}px;right:${Math.round(12 * lu)}px;display:flex;flex-direction:column;gap:${Math.round(8 * lu)}px">
        ${L.notes.map(([when, title, body]) => `<div style="display:flex;gap:${Math.round(11 * lu)}px;align-items:center;padding:${Math.round(12 * lu)}px ${Math.round(14 * lu)}px;border-radius:${Math.round(22 * lu)}px;background:rgba(250,248,244,.86);backdrop-filter:blur(20px)">
          <img src="${ICON}" style="width:${Math.round(38 * lu)}px;height:${Math.round(38 * lu)}px;border-radius:${Math.round(9 * lu)}px;flex:none">
          <div style="flex:1;min-width:0"><div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:${Math.round(15 * lu)}px;color:#1F1B16;font-weight:800">${title}</b><span style="font-size:${Math.round(13 * lu)}px;color:#6E6A64;font-weight:600">${when}</span></div>
          <div style="font-size:${Math.round(15 * lu)}px;color:#3A3631;font-weight:500;margin-top:${Math.round(1 * lu)}px">${body}</div></div></div>`).join('')}</div></div>` : '';
    // Android's lock screen: a big light clock, and each notification its own white card with the
    // app's round icon, "Chitas · now", the title and the line
    const A = it.android;
    const androidLock = A ? `<div style="position:relative;width:${S.screenW}px;height:${sh}px;border-radius:${S.radius}px;overflow:hidden;background:#2b2620;font-family:Roboto,'Bricolage Grotesque',sans-serif">
      <img src="${img}" style="position:absolute;inset:-6%;width:112%;height:112%;border-radius:0;filter:blur(${Math.round(26 * lu)}px) brightness(.55) saturate(1.2)">
      
      <div style="position:absolute;top:${Math.round(70 * lu)}px;width:100%;text-align:center;color:#fff">
        <div style="font-size:${Math.round(118 * lu)}px;font-weight:300;line-height:.95;letter-spacing:-.02em">${A.time}</div>
        <div style="font-size:${Math.round(17 * lu)}px;font-weight:500;margin-top:${Math.round(8 * lu)}px;opacity:.92">${A.date}</div></div>
      <div style="position:absolute;top:${Math.round(300 * lu)}px;left:${Math.round(12 * lu)}px;right:${Math.round(12 * lu)}px;display:flex;flex-direction:column;gap:${Math.round(3 * lu)}px">
        ${A.notes.map(([when, title, body], i) => `<div style="display:flex;gap:${Math.round(12 * lu)}px;align-items:flex-start;padding:${Math.round(14 * lu)}px ${Math.round(16 * lu)}px;border-radius:${Math.round(i === 0 ? 26 : 8) * lu}px ${Math.round(i === 0 ? 26 : 8) * lu}px ${Math.round(i === A.notes.length - 1 ? 26 : 8) * lu}px ${Math.round(i === A.notes.length - 1 ? 26 : 8) * lu}px;background:#F4EFF4">
          <img src="${ICON}" style="width:${Math.round(34 * lu)}px;height:${Math.round(34 * lu)}px;border-radius:50%;flex:none">
          <div style="flex:1;min-width:0"><div style="font-size:${Math.round(12.5 * lu)}px;color:#49454F;font-weight:500">Chitas · ${when}</div>
          <div style="font-size:${Math.round(15.5 * lu)}px;color:#1D1B20;font-weight:600;margin-top:${Math.round(2 * lu)}px">${title}</div>
          <div style="font-size:${Math.round(14.5 * lu)}px;color:#49454F;margin-top:${Math.round(1 * lu)}px">${body}</div></div></div>`).join('')}</div>
      <div style="position:absolute;bottom:${Math.round(34 * lu)}px;width:100%;text-align:center;color:#fff;font-size:${Math.round(26 * lu)}px;opacity:.85">🔒</div></div>` : '';
    // Guide strips: each reader's top bar and its guide box, one card per part
    const SW = Math.round(S.w * .84), sk = SW / 430;
    const cut = (src, y0, y1) => `<div style="height:${Math.round((y1 - y0) * sk)}px;overflow:hidden"><img src="${src}" style="display:block;width:${SW}px;margin-top:${-Math.round(y0 * sk)}px"></div>`;
    const strips = it.strips ? '<div class="strips">' + (await Promise.all(it.strips.map(async ([raw, y0, y1]) => {
      const src = 'data:image/png;base64,' + (await readFile(`${RAW}${S.dev}-${raw}.png`)).toString('base64');
      return `<div class="strip">${cut(src, 0, 76)}${cut(src, y0, y1)}</div>`;
    }))).join('') + '</div>' : '';
    // Two features, one row each: the words on one side, the real screen on the other. Each device is the
    // same one as in the other pictures, only smaller: its frame and corners shrink with it
    const gap = Math.round(S.w * .055), rh = Math.round((S.h - S.top * .8 - gap) / 2), k = (rh - gap) / ratio / S.screenW,
      bz = Math.round(S.bezel * k), rad = Math.round(S.radius * k), dh = rh - gap - 2 * bz, dw = Math.round(dh / ratio), tw = S.w - dw - 2 * bz - 3 * gap;
    const pair = it.pair ? '<div class="pair">' + (await Promise.all(it.pair.map(async ([raw, n, t, d], i) => {
      const src = 'data:image/png;base64,' + (await readFile(`${RAW}${S.dev}-${raw}.png`)).toString('base64');
      return `<div class="row" style="flex-direction:${i % 2 ? 'row-reverse' : 'row'}"><div class="lab" style="width:${tw}px"><i>${n}</i><b>${t}</b><span>${d}</span></div>
        <div class="crop" style="width:${dw}px;height:${dh}px"><img src="${src}"></div></div>`;
    }))).join('') + '</div>' : '';
    const notes = it.notes ? '<div class="notes">' + it.notes.map(([time, title, body]) => `<div class="note"><img src="${ICON}"><div class="t"><div class="r"><span style="color:inherit;font-size:inherit;font-weight:inherit">Chitas</span><span style="color:inherit;font-size:inherit;font-weight:inherit">${time}</span></div><b>${title}</b><span>${body}</span></div></div>`).join('') + '</div>' : '';
    await p.setContent(`<html><head>${FONTS}<style>
      body{margin:0;width:${S.w}px;height:${S.h}px;overflow:hidden;background:${bg};font-family:'Bricolage Grotesque';display:flex;flex-direction:column;align-items:center}
      .cap,.notes,.dev{flex:none}   /* never squeezed: a tall picture runs off the bottom instead */
      .cap{height:${it.notes ? Math.round(S.top * 0.8) : S.top}px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 60px;box-sizing:border-box}
      h1{margin:0;color:${fg};font-size:${S.head}px;font-weight:800;letter-spacing:-.02em;line-height:1.04}
      p{margin:${Math.round(S.sub * .55)}px 0 0;color:${sub};font-size:${S.sub}px;font-weight:600;line-height:1.25}
      .dev{position:relative;width:${S.screenW}px;height:${sh}px;padding:${S.bezel}px;border-radius:${S.radius + S.bezel}px;background:#111;box-shadow:0 40px 90px rgba(0,0,0,.28),0 0 0 2px rgba(255,255,255,.06) inset}
      .dev img{display:block;width:${S.screenW}px;height:${sh}px;border-radius:${S.radius}px}
      .notes{position:relative;z-index:2;width:${nw}px;margin:0 0 ${-Math.round(26 * u)}px;display:flex;flex-direction:column;gap:${Math.round(14 * u)}px}
      .note{display:flex;gap:${Math.round(22 * u)}px;align-items:center;padding:${Math.round(24 * u)}px ${Math.round(28 * u)}px;border-radius:${Math.round(44 * u)}px;background:rgba(247,245,241,.93);backdrop-filter:blur(30px);box-shadow:0 ${Math.round(18 * u)}px ${Math.round(50 * u)}px rgba(0,0,0,.28)}
      .note img{width:${Math.round(84 * u)}px;height:${Math.round(84 * u)}px;border-radius:${Math.round(19 * u)}px;flex:none}
      .note .t{flex:1;min-width:0}.note .r{display:flex;justify-content:space-between;color:#6E6A64;font-size:${Math.round(27 * u)}px;font-weight:600}
      .note b{display:block;color:#1F1B16;font-size:${Math.round(33 * u)}px;font-weight:800;margin-top:${Math.round(2 * u)}px}
      .pair{display:flex;flex-direction:column;gap:${gap}px;margin-top:${-Math.round(S.top * .2)}px}.row{display:flex;align-items:center;gap:${gap}px;height:${rh - gap}px}
      .lab{color:${fg}}.lab i{display:block;width:${Math.round(S.head * .9)}px;height:${Math.round(S.head * .9)}px;border-radius:50%;background:${fg};color:${bg};font:800 ${Math.round(S.head * .55)}px/${Math.round(S.head * .9)}px 'Bricolage Grotesque';text-align:center;font-style:normal;margin-bottom:${Math.round(S.sub * .7)}px}
      .lab b{display:block;font-size:${Math.round(S.head * .72)}px;font-weight:800;line-height:1.05;letter-spacing:-.01em}.lab span{display:block;margin-top:${Math.round(S.sub * .45)}px;font-size:${Math.round(S.sub * 1.05)}px;font-weight:600;color:${sub};line-height:1.25}
      .crop{flex:none;padding:${bz}px;border-radius:${rad + bz}px;background:#111;box-shadow:0 40px 90px rgba(0,0,0,.28),0 0 0 2px rgba(255,255,255,.06) inset}
      .crop img{display:block;width:100%;height:100%;border-radius:${rad}px}
      .strips{display:flex;flex-direction:column;gap:${Math.round(S.w * .035)}px;margin-top:${-Math.round(S.top * .12)}px}
      .strip{width:${SW}px;border-radius:${Math.round(34 * sk / 2.2)}px;overflow:hidden;background:#FBF7EF;box-shadow:0 30px 70px rgba(0,0,0,.25)}
      .note span{display:block;color:#3A3631;font-size:${Math.round(31 * u)}px;font-weight:500}
    </style></head><body><div class="cap"><h1>${it.head}</h1>${it.sub ? `<p>${it.sub}</p>` : ''}</div>${notes}${strips || pair || `<div class="dev">${it.lock ? lockScreen : it.android ? androidLock : `<img src="${img}">`}</div>`}</body></html>`);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    const file = `${OUTROOT}${target}/${it.n}-${key(it)}.png`;
    await p.screenshot({ path: file });
    console.log(file.split('/').slice(-2).join('/'));
  }
}
await br.close();
