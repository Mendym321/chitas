// ── Nittel Nacht chess ───────────────────────────────────────────────────────
// On Nittel Nacht (the night of 24 December) Chabad doesn't learn Torah until
// midnight. That evening the app offers a game of chess instead, in a glass
// pop-up like What's new (index.html, _nittelQueue / openNittel):
//   · play the computer (easy, medium, hard: js/chess-ai.js, in a Web Worker)
//   · invite a friend: a link (?chess=<id>) to a game on two phones, kept in
//     Firestore (chessGames/<id>, see firestore.rules) and live on both
//   · two players on one phone
// The rules of chess come from chess.js (js/vendor/chess.js, BSD licence).
// The pieces are Colin M.L. Burnett's classic set (BSD licence, via Wikimedia
// Commons, the same set Lichess and Wikipedia use), with a plain ball on top of
// the king and no mark on the bishop, in place of the usual crosses.
//
// Loaded only when needed (import('/js/nittel-chess.js')), so it costs the
// app nothing on every other night of the year.
import { Chess } from './vendor/chess.js';

const PIECE_SVG = {
 "wk": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><circle cx=\"22.5\" cy=\"9\" r=\"2.6\" fill=\"#fff\"/><path fill=\"#fff\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\" d=\"M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5\"/><path fill=\"#fff\" d=\"M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10z\"/><path d=\"M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0\"/></g></svg>",
 "wq": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><g fill=\"#fff\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path d=\"M8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0m16.5-4.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M41 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M16 8.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M33 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0\"/><path stroke-linecap=\"butt\" d=\"M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14z\"/><path stroke-linecap=\"butt\" d=\"M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z\"/><path fill=\"none\" d=\"M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0\"/></g></svg>",
 "wr": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><g fill=\"#fff\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path stroke-linecap=\"butt\" d=\"M9 39h27v-3H9zm3-3v-4h21v4zm-1-22V9h4v2h5V9h5v2h5V9h4v5\"/><path d=\"m34 14-3 3H14l-3-3\"/><path stroke-linecap=\"butt\" stroke-linejoin=\"miter\" d=\"M31 17v12.5H14V17\"/><path d=\"m31 29.5 1.5 2.5h-20l1.5-2.5\"/><path fill=\"none\" stroke-linejoin=\"miter\" d=\"M11 14h23\"/></g></svg>",
 "wb": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><g fill=\"#fff\" stroke-linecap=\"butt\"><path d=\"M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.94 3-2 3-2z\"/><path d=\"M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z\"/><path d=\"M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z\"/></g><path stroke-linejoin=\"miter\" d=\"M17.5 26h10M15 30h15\"/></g></svg>",
 "wn": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path fill=\"#fff\" d=\"M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21\"/><path fill=\"#fff\" d=\"M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3\"/><path fill=\"#000\" d=\"M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0m5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5\"/></g></svg>",
 "wp": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><path fill=\"#fff\" stroke=\"#000\" stroke-linecap=\"round\" stroke-width=\"1.5\" d=\"M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z\"/></svg>",
 "bk": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><circle cx=\"22.5\" cy=\"9\" r=\"2.6\" fill=\"#000\"/><path fill=\"#000\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\" d=\"M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5\"/><path fill=\"#000\" d=\"M11.5 37a22.3 22.3 0 0 0 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10z\"/><path stroke=\"#ececec\" d=\"M32 29.5s8.5-4 6-9.7C34.1 14 25 18 22.5 24.6v2.1-2.1C20 18 9.9 14 7 19.9c-2.5 5.6 4.8 9 4.8 9\"/><path stroke=\"#ececec\" d=\"M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0\"/></g></svg>",
 "bq": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><g fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><g stroke=\"none\"><circle cx=\"6\" cy=\"12\" r=\"2.75\"/><circle cx=\"14\" cy=\"9\" r=\"2.75\"/><circle cx=\"22.5\" cy=\"8\" r=\"2.75\"/><circle cx=\"31\" cy=\"9\" r=\"2.75\"/><circle cx=\"39\" cy=\"12\" r=\"2.75\"/></g><path stroke-linecap=\"butt\" d=\"M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5z\"/><path stroke-linecap=\"butt\" d=\"M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z\"/><path fill=\"none\" stroke-linecap=\"butt\" d=\"M11 38.5a35 35 1 0 0 23 0\"/><path fill=\"none\" stroke=\"#ececec\" d=\"M11 29a35 35 1 0 1 23 0m-21.5 2.5h20m-21 3a35 35 1 0 0 22 0m-23 3a35 35 1 0 0 24 0\"/></g></svg>",
 "br": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><g fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path stroke-linecap=\"butt\" d=\"M9 39h27v-3H9zm3.5-7 1.5-2.5h17l1.5 2.5zm-.5 4v-4h21v4z\"/><path stroke-linecap=\"butt\" stroke-linejoin=\"miter\" d=\"M14 29.5v-13h17v13z\"/><path stroke-linecap=\"butt\" d=\"M14 16.5 11 14h23l-3 2.5zM11 14V9h4v2h5V9h5v2h5V9h4v5z\"/><path fill=\"none\" stroke=\"#ececec\" stroke-linejoin=\"miter\" stroke-width=\"1\" d=\"M12 35.5h21m-20-4h19m-18-2h17m-17-13h17M11 14h23\"/></g></svg>",
 "bb": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><g fill=\"#000\" stroke-linecap=\"butt\"><path d=\"M9 36c3.4-1 10.1.4 13.5-2 3.4 2.4 10.1 1 13.5 2 0 0 1.6.5 3 2-.7 1-1.6 1-3 .5-3.4-1-10.1.5-13.5-1-3.4 1.5-10.1 0-13.5 1-1.4.5-2.3.5-3-.5 1.4-2 3-2 3-2z\"/><path d=\"M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z\"/><path d=\"M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z\"/></g><path stroke=\"#ececec\" stroke-linejoin=\"miter\" d=\"M17.5 26h10M15 30h15\"/></g></svg>",
 "bn": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path fill=\"#000\" d=\"M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21\"/><path fill=\"#000\" d=\"M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-1-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-2 2.5-3c1 0 1 3 1 3\"/><path fill=\"#ececec\" stroke=\"#ececec\" d=\"M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0m5.43-9.75a.5 1.5 30 1 1-.86-.5.5 1.5 30 1 1 .86.5\"/><path fill=\"#ececec\" stroke=\"none\" d=\"m24.55 10.4-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34s-5.79-6.64-9.19-7.16z\"/></g></svg>",
 "bp": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"45\" height=\"45\" viewBox=\"0 0 45 45\"><path stroke=\"#000\" stroke-linecap=\"round\" stroke-width=\"1.5\" d=\"M22.5 9a4 4 0 0 0-3.22 6.38 6.48 6.48 0 0 0-.87 10.65c-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47a6.46 6.46 0 0 0-.87-10.65A4.01 4.01 0 0 0 22.5 9z\"/></svg>"
};

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HAP = { light: 'select', medium: 'tap', success: 'done' };
const buzz = k => { try { window.haptic?.(HAP[k] || k); } catch (e) {} };
const toast = (m, t) => { try { window.fire?.(m, t || 'xp'); } catch (e) {} };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
// (_myFirstName is index.html's: a top-level const, which every script on the page can see)
const myName = () => { try { return (typeof _myFirstName === 'function' ? _myFirstName() : '').slice(0, 24); } catch (e) { return ''; } };
const FILES = 'abcdefgh';
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const LEVEL_NAME = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const SITE = () => location.origin + '/';
// Localhost and preview builds share links to themselves; the app (capacitor://, file:) to the live site
const LINK_BASE = () => /^https?:$/.test(location.protocol) ? SITE() : 'https://chitas.vercel.app/';

// ── Look ─────────────────────────────────────────────────────────────────────
// (single quotes: it goes inside style="…" attributes; the SVGs have none)
const pieceUrl = code => "url('data:image/svg+xml;charset=utf-8," + encodeURIComponent(PIECE_SVG[code]) + "')";
function styles() {
  if ($('ch-styles')) return;
  const css = `
/* the pop-up (inside .wn-back / .wn, What's new's glass card) */
.ng .wn-vis { height:190px; background:linear-gradient(#141A2B, #1F1B16); }
.ng .wn-vis::before { background:radial-gradient(70% 70% at 50% 100%, color-mix(in srgb, var(--gold) 38%, transparent), transparent 75%); }
.ng-track { display:flex; align-items:flex-start; transition:transform .45s cubic-bezier(.25,.9,.3,1), height .45s cubic-bezier(.25,.9,.3,1); }
.ng-pg { flex:0 0 100%; min-width:0; }
.ng-stars i { position:absolute; width:2px; height:2px; border-radius:50%; background:#fff; opacity:.2; animation:ngTw 3s var(--d) ease-in-out infinite; }
@keyframes ngTw { 50% { opacity:.9; } }
.ng-moon { position:absolute; top:22px; right:34px; width:26px; height:26px; border-radius:50%; box-shadow:-7px 4px 0 0 #F3E2B8; transform:rotate(-12deg); opacity:.9; }
.ng-scene { position:absolute; left:50%; bottom:-6px; width:230px; height:150px; margin-left:-115px; perspective:420px; }
.ng-plane { position:absolute; inset:0; display:grid; grid-template-columns:repeat(5,1fr); grid-template-rows:repeat(3,1fr); transform:rotateX(52deg); transform-origin:50% 100%; border-radius:10px; overflow:hidden; box-shadow:0 0 60px rgba(232,174,69,.25); }
.ng-plane i:nth-child(odd) { background:#EFE3C8; } .ng-plane i:nth-child(even) { background:#B98B5D; }
.ng-pc { position:absolute; width:44px; height:44px; background-size:contain; background-repeat:no-repeat; filter:drop-shadow(0 6px 4px rgba(0,0,0,.45)); }
.ng-n { left:42px; bottom:30px; animation:ngHop 3.4s .6s cubic-bezier(.45,0,.3,1) infinite; }
@keyframes ngHop { 0%,18% { transform:none; } 30% { transform:translate(40px,-46px) scale(1.06); } 42%,62% { transform:translate(84px,-24px) scale(.92); } 74% { transform:translate(40px,-46px) scale(1.06); } 86%,100% { transform:none; } }
.ng-k { left:150px; bottom:52px; width:38px; height:38px; }
.ng-p1 { left:104px; bottom:64px; width:30px; height:30px; }
.ng-p2 { left:22px; bottom:70px; width:30px; height:30px; opacity:.9; }
.ng .wn-txt { padding-top:16px; }
.ng-opts { display:flex; flex-direction:column; gap:8px; padding:14px 16px 4px; }
.ng-opt { display:flex; align-items:center; gap:12px; width:100%; padding:12px 14px; border:none; border-radius:18px; text-align:left; cursor:pointer;
  background:color-mix(in srgb, var(--t1) 6%, transparent); color:var(--t1); font-family:var(--ui-font); transition:transform .15s, background .2s;
  animation:fadeUp .45s calc(.25s + var(--i) * .07s) ease both; }
.ng-opt:active { transform:scale(.98); background:color-mix(in srgb, var(--t1) 10%, transparent); }
.ng-opt b { display:block; font-size:16px; font-weight:700; }
.ng-opt small { display:block; font-size:13px; color:var(--t2); margin-top:1px; }
.ng-ic { flex:none; display:grid; place-items:center; width:40px; height:40px; border-radius:13px; background:var(--ink); color:var(--on-ink); }
.ng-ic.gold { background:var(--gold); color:#1F1B16; }
.ng-opt .ng-chev { margin-left:auto; color:var(--t3); }
.ng-foot { padding:10px 22px 18px; text-align:center; }
.ng-foot button { border:none; background:none; padding:10px 16px; font:600 15px var(--ui-font); color:var(--t2); cursor:pointer; }
.ng-set { padding:6px 22px 4px; }
.ng-set .lbl2 { font:700 12px var(--ui-font); letter-spacing:.08em; text-transform:uppercase; color:var(--t3); margin:14px 2px 8px; }
.ng-seg { display:flex; gap:4px; padding:4px; border-radius:999px; background:color-mix(in srgb, var(--t1) 7%, transparent); }
.ng-seg button { flex:1; height:38px; border:none; border-radius:999px; background:none; color:var(--t2); font:700 14.5px var(--ui-font); cursor:pointer; transition:background .2s, color .2s, box-shadow .2s; }
.ng-seg button.on { background:var(--card); color:var(--t1); box-shadow:0 2px 8px rgba(0,0,0,.12); }
.ng-sides { display:flex; gap:10px; }
.ng-sides button { flex:1; display:flex; flex-direction:column; align-items:center; gap:4px; padding:12px 0 10px; border:2px solid transparent; border-radius:18px; cursor:pointer;
  background:color-mix(in srgb, var(--t1) 6%, transparent); color:var(--t2); font:700 13px var(--ui-font); transition:border-color .2s, transform .15s; }
.ng-sides button.on { border-color:var(--gold); color:var(--t1); }
.ng-sides button:active { transform:scale(.96); }
.ng-sides span { width:40px; height:40px; background-size:contain; background-repeat:no-repeat; }
.ng-go { display:block; width:100%; height:52px; margin-top:18px; border:none; border-radius:999px; background:var(--t1); color:var(--bg); font:700 16px var(--ui-font); cursor:pointer; }
.ng-go:active { transform:scale(.98); }
.ng-back { display:flex; align-items:center; gap:4px; border:none; background:none; color:var(--t2); font:600 15px var(--ui-font); padding:14px 18px 0; cursor:pointer; }
.ng-h2 { font:800 24px/1.1 var(--title-font); letter-spacing:-.02em; padding:6px 22px 0; }

/* the game */
body:has(#ch-screen) #toast { z-index:10050; }
#ch-screen { position:fixed; inset:0; z-index:10000; display:flex; flex-direction:column; align-items:center; overflow:hidden; font-family:var(--ui-font); color:#F5EFE4;
  background:radial-gradient(120% 70% at 50% -10%, #2A2740 0%, #18151C 48%, #120F0D 100%); animation:chIn .45s cubic-bezier(.2,.9,.25,1) both;
  padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom); -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; touch-action:manipulation; }
#ch-screen.out { animation:chOut .25s ease both; }
@keyframes chIn { from { opacity:0; transform:scale(1.04); } }
@keyframes chOut { to { opacity:0; transform:scale(.98); } }
.ch-stars { position:absolute; inset:0; pointer-events:none; }
.ch-stars i { position:absolute; width:2px; height:2px; border-radius:50%; background:#fff; opacity:.15; animation:ngTw 4s var(--d) ease-in-out infinite; }
.ch-top { position:relative; width:100%; max-width:520px; display:flex; align-items:center; justify-content:space-between; padding:10px 14px 0; }
.ch-title { font:800 17px var(--title-font); letter-spacing:-.01em; text-align:center; }
.ch-title small { display:block; font:600 12px var(--ui-font); color:rgba(245,239,228,.55); letter-spacing:0; margin-top:1px; }
.ch-btn { display:grid; place-items:center; width:40px; height:40px; border:none; border-radius:50%; background:rgba(255,255,255,.08); color:#F5EFE4; cursor:pointer; transition:transform .15s, background .2s; }
.ch-btn:active { transform:scale(.92); background:rgba(255,255,255,.16); }
.ch-main { position:relative; flex:1; width:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; padding:0 12px; min-height:0; }
.ch-player { width:var(--bw); display:flex; align-items:center; gap:10px; min-height:44px; transition:opacity .3s; }
.ch-av { flex:none; display:grid; place-items:center; width:36px; height:36px; border-radius:12px; background:rgba(255,255,255,.1); font:800 15px var(--title-font); color:#F5EFE4; position:relative; }
.ch-av.cpu { background:var(--gold); color:#1F1B16; }
.ch-av .ch-col { position:absolute; right:-3px; bottom:-3px; width:13px; height:13px; border-radius:50%; border:2px solid #18151C; }
.ch-pname { font:700 15px var(--ui-font); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ch-pmeta { display:flex; align-items:center; height:21px; margin-top:1px; }
.ch-pmeta:empty { display:none; }
.ch-pmeta i { width:21px; height:21px; margin-right:-6px; background-size:contain; background-repeat:no-repeat; opacity:.9; }
.ch-turn { margin-left:auto; display:flex; align-items:center; gap:6px; padding:6px 11px; border-radius:999px; font:700 12.5px var(--ui-font); color:#1F1B16; background:var(--gold); opacity:0; transform:scale(.8); transition:opacity .25s, transform .3s cubic-bezier(.3,1.5,.5,1); white-space:nowrap; }
.ch-player.on .ch-turn { opacity:1; transform:none; }
.ch-dots { display:inline-flex; gap:3px; } .ch-dots i { width:4px; height:4px; border-radius:50%; background:currentColor; animation:wnDot 1.2s infinite; }
.ch-dots i:nth-child(2) { animation-delay:.15s; } .ch-dots i:nth-child(3) { animation-delay:.3s; }

.ch-board { position:relative; width:var(--bw); height:var(--bw); border-radius:14px; overflow:hidden; touch-action:none;
  box-shadow:0 24px 60px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.08), 0 0 80px rgba(232,174,69,.12); }
.ch-sqs { position:absolute; inset:0; display:grid; grid-template-columns:repeat(8,1fr); grid-template-rows:repeat(8,1fr); }
.ch-sq { position:relative; background:#EFE3C8; }
.ch-sq.d { background:#B98B5D; }
.ch-sq.last::after { content:''; position:absolute; inset:0; background:rgba(232,174,69,.5); animation:chFade .3s ease both; }
.ch-sq.sel::after { content:''; position:absolute; inset:0; background:rgba(232,174,69,.7); }
.ch-sq.chk::before { content:''; position:absolute; inset:0; background:radial-gradient(circle, rgba(255,120,80,.95) 0%, rgba(230,80,50,.55) 40%, transparent 72%); animation:chPulse 1.4s ease-in-out infinite; }
@keyframes chPulse { 50% { opacity:.6; } }
@keyframes chFade { from { opacity:0; } }
.ch-sq .hint { position:absolute; inset:0; display:grid; place-items:center; pointer-events:none; z-index:2; }
.ch-sq .hint::after { content:''; width:30%; height:30%; border-radius:50%; background:rgba(40,30,20,.28); animation:chPop .2s cubic-bezier(.3,1.6,.5,1) both; }
.ch-sq .hint.cap::after { width:86%; height:86%; background:none; border:5px solid rgba(40,30,20,.28); box-sizing:border-box; }
.ch-sq.over { box-shadow:inset 0 0 0 4px rgba(255,255,255,.75); }
@keyframes chPop { from { transform:scale(0); } }
.ch-co { position:absolute; font:700 10px var(--ui-font); pointer-events:none; opacity:.85; }
.ch-co.f { right:3px; bottom:1px; } .ch-co.r { left:3px; top:2px; }
.ch-sq .ch-co { color:#B98B5D; } .ch-sq.d .ch-co { color:#EFE3C8; }
.ch-pcs { position:absolute; inset:0; pointer-events:none; }
.ch-pc { position:absolute; left:0; top:0; width:12.5%; height:12.5%; z-index:3; transition:transform .26s cubic-bezier(.25,.85,.3,1), opacity .25s; will-change:transform; }
/* the picture is inside, so it can grow, spin or topple about its own middle while the outside slides */
.ch-pc > i { position:absolute; inset:0; background-size:88%; background-position:center; background-repeat:no-repeat; }
.ch-pc.drag { transition:none; z-index:9; filter:drop-shadow(0 12px 10px rgba(0,0,0,.4)); }
.ch-pc.drag > i { transform:scale(1.18); transition:transform .12s; }
.ch-pc.up { z-index:8; }
/* a move: the piece is picked up, carried over and set down; a knight jumps */
.ch-pc.lift > i { animation:chLift var(--t) ease-in-out both; }
@keyframes chLift { 45% { transform:scale(1.2); filter:drop-shadow(0 10px 7px rgba(0,0,0,.4)); } }
.ch-pc.hop > i { animation:chHop var(--t) cubic-bezier(.35,0,.4,1) both; }
@keyframes chHop { 12% { transform:scale(1.08,.88); } 50% { transform:translateY(-55%) scale(1.22) rotate(-7deg); filter:drop-shadow(0 26px 8px rgba(0,0,0,.35)); } 88% { transform:scale(1.1,.9); } }
.ch-pc.gone { opacity:0; transition:opacity .22s, transform .3s; }
/* a new game: the pieces drop onto the board, one after another */
.ch-pc.deal > i { animation:chDeal .5s var(--d) cubic-bezier(.3,1.25,.5,1) both; }
@keyframes chDeal { from { opacity:0; transform:translateY(-130%) scale(1.25); } 60% { opacity:1; } }
/* where a piece lands: a soft ring; a taken one: a burst */
.ch-ring { position:absolute; z-index:2; width:12.5%; height:12.5%; pointer-events:none; }
.ch-ring::after { content:''; position:absolute; inset:8%; border-radius:50%; border:2px solid rgba(255,250,235,.9); animation:chRing .5s ease-out both; }
.ch-ring.big::after { border:4px solid #E8AE45; animation-duration:.65s; }
@keyframes chRing { from { opacity:.9; transform:scale(.5); } to { opacity:0; transform:scale(1.7); } }
/* a taken piece flies to the side of whoever took it */
.ch-fly { position:fixed; z-index:20; pointer-events:none; background-size:88%; background-position:center; background-repeat:no-repeat; filter:drop-shadow(0 10px 8px rgba(0,0,0,.45)); }
.ch-pmeta i.bk { filter:drop-shadow(0 0 1px #F5EFE4) drop-shadow(0 0 1px #F5EFE4) drop-shadow(0 0 1px #F5EFE4); }   /* a black piece on the night sky needs an edge */
.ch-pmeta i.in { animation:chIn2 .35s var(--d) cubic-bezier(.3,1.8,.5,1) both; }
@keyframes chIn2 { from { opacity:0; transform:scale(0); } }
/* what the other side just did, and a hint: a gold line from square to square */
.ch-trail { position:absolute; inset:0; z-index:2; width:100%; height:100%; pointer-events:none; animation:chTrail 1.3s ease both; }
.ch-trail.slow { z-index:7; animation-duration:2.4s; }
.ch-trail line { stroke:#E8AE45; stroke-width:1.7; stroke-linecap:round; stroke-dasharray:1; stroke-dashoffset:1; animation:chDraw .4s ease-out forwards; }
.ch-trail circle { fill:none; stroke:#E8AE45; stroke-width:1; }
@keyframes chDraw { to { stroke-dashoffset:0; } }
@keyframes chTrail { 0%, 60% { opacity:.85; } 100% { opacity:0; } }
/* check: the board gives a jolt and says so */
.ch-board.jolt { animation:chJolt .38s ease both; }
@keyframes chJolt { 20% { transform:translateX(-5px) rotate(-.4deg); } 45% { transform:translateX(5px) rotate(.4deg); } 70% { transform:translateX(-3px); } }
.ch-word { position:absolute; z-index:14; inset:0; display:grid; place-items:center; pointer-events:none; }
.ch-word b { padding:12px 28px 13px; border-radius:999px; background:#1B1721; color:#F5EFE4; font:800 30px/1 var(--title-font); letter-spacing:-.02em; box-shadow:0 16px 50px rgba(0,0,0,.5), 0 0 0 2px #E8AE45; animation:chWord 1.15s cubic-bezier(.2,1.3,.4,1) both; }
@keyframes chWord { 0% { opacity:0; transform:scale(1.9); } 22%, 72% { opacity:1; transform:none; } 100% { opacity:0; transform:scale(.92) translateY(-14px); } }
/* a pawn becomes a queen: a flash of gold */
.ch-pc.crown > i { animation:chCrown .9s cubic-bezier(.3,1.3,.5,1) both; }
@keyframes chCrown { from { transform:scale(.3); filter:brightness(3) drop-shadow(0 0 20px #E8AE45); } 45% { transform:scale(1.4); filter:drop-shadow(0 0 18px #E8AE45); } }
/* you won: confetti over the whole screen */
.ch-conf { position:absolute; inset:0; z-index:35; overflow:hidden; pointer-events:none; }
.ch-conf i { position:absolute; top:-4%; width:9px; height:14px; border-radius:2px; animation:chConf var(--t) var(--d) cubic-bezier(.3,.3,.6,1) both; }
@keyframes chConf { 0% { transform:none; opacity:1; } 85% { opacity:1; } 100% { transform:translate(var(--x), 108vh) rotate3d(1,.6,.3,var(--r)); opacity:0; } }
.ch-pc.born > i { animation:chBorn .35s cubic-bezier(.3,1.5,.5,1) both; }
@keyframes chBorn { from { opacity:0; transform:scale(.4); } }
.ch-pc.fall > i { animation:chFall 1s .2s cubic-bezier(.5,0,.4,1.3) forwards; }
@keyframes chFall { 0% { transform:none; } 25% { transform:rotate(-8deg); } 100% { transform:translate(8%, 16%) rotate(84deg); } }
.ch-pc.win > i { animation:chWin 1.6s .2s ease-in-out both; }
@keyframes chWin { 30% { transform:scale(1.25); filter:drop-shadow(0 0 14px rgba(232,174,69,.95)); } 100% { transform:none; filter:drop-shadow(0 0 8px rgba(232,174,69,.6)); } }
.ch-spark { position:absolute; width:8px; height:8px; margin:-4px; border-radius:2px; z-index:12; pointer-events:none; animation:chSpark 1.1s cubic-bezier(.2,.8,.3,1) forwards; }
@keyframes chSpark { to { transform:translate(var(--x), var(--y)) rotate(var(--r)); opacity:0; } }
.ch-promo { position:absolute; z-index:20; display:flex; flex-direction:column; width:12.5%; border-radius:12px; overflow:hidden; background:#FBF7EF; box-shadow:0 14px 40px rgba(0,0,0,.5); animation:chPop .22s cubic-bezier(.3,1.4,.5,1) both; }
.ch-promo button { aspect-ratio:1; border:none; background-color:transparent; background-size:84%; background-position:center; background-repeat:no-repeat; cursor:pointer; }
.ch-promo button:active { background-color:rgba(232,174,69,.4); }
.ch-shade { position:absolute; inset:0; z-index:15; background:rgba(0,0,0,.35); animation:chFade .2s both; }

.ch-bar { width:var(--bw); display:flex; justify-content:space-around; gap:6px; padding:4px 0 10px; }
.ch-act { display:flex; flex-direction:column; align-items:center; gap:4px; min-width:64px; padding:8px 6px; border:none; border-radius:16px; background:none; color:rgba(245,239,228,.8); font:600 12px var(--ui-font); cursor:pointer; transition:transform .15s, opacity .2s; }
.ch-act:active { transform:scale(.92); }
.ch-act[disabled] { opacity:.3; pointer-events:none; }
.ch-act span { display:grid; place-items:center; width:44px; height:44px; border-radius:15px; background:rgba(255,255,255,.08); }

/* cards over the board: game over, waiting for a friend, a draw offered */
.ch-card { position:absolute; z-index:30; left:50%; top:50%; width:min(86%, 330px); translate:-50% -50%; padding:22px 20px 18px; border-radius:26px; text-align:center; color:var(--t1);
  background:color-mix(in srgb, var(--bg) 88%, transparent); -webkit-backdrop-filter:blur(24px) saturate(1.5); backdrop-filter:blur(24px) saturate(1.5);
  box-shadow:0 30px 80px rgba(0,0,0,.45), inset 0 0 0 1px color-mix(in srgb, var(--t1) 8%, transparent); animation:wnIn .5s cubic-bezier(.2,.9,.25,1.12) both; }
.ch-card.out { animation:wnOut .2s ease both; }
.ch-card .k { font:700 12px var(--ui-font); letter-spacing:.1em; text-transform:uppercase; color:var(--gold); }
.ch-card .h { font:800 28px/1.1 var(--title-font); letter-spacing:-.02em; margin-top:6px; }
.ch-card .s { font-size:15px; line-height:1.45; color:var(--t2); margin-top:6px; }
.ch-card .row { display:flex; gap:10px; margin-top:18px; }
.ch-card .row button, .ch-card .one { flex:1; height:48px; border:none; border-radius:999px; font:700 15px var(--ui-font); cursor:pointer; background:var(--card2); color:var(--t1); }
.ch-card .row button.p, .ch-card .one { background:var(--t1); color:var(--bg); }
.ch-card .one { width:100%; margin-top:16px; }
.ch-card button:active { transform:scale(.97); }
.ch-link { display:flex; align-items:center; gap:8px; margin-top:14px; padding:10px 12px; border-radius:14px; background:var(--card2); font:600 13px var(--ui-font); color:var(--t2); text-align:left; }
.ch-link span { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ch-link button { flex:none; border:none; background:none; color:var(--t1); font:700 13px var(--ui-font); cursor:pointer; padding:4px; }
.ch-wait { display:flex; justify-content:center; gap:7px; margin:4px 0 12px; }
.ch-wait i { width:10px; height:10px; border-radius:50%; background:var(--gold); animation:chBounce 1.2s calc(var(--i) * .15s) ease-in-out infinite; }
@keyframes chBounce { 30% { transform:translateY(-8px); } 60% { transform:none; } }
.ch-mini { position:absolute; z-index:25; left:50%; bottom:10px; translate:-50% 0; display:flex; align-items:center; gap:10px; padding:8px 8px 8px 16px; border-radius:999px; white-space:nowrap;
  background:color-mix(in srgb, var(--bg) 92%, transparent); color:var(--t1); box-shadow:0 12px 40px rgba(0,0,0,.4); font:600 14px var(--ui-font); animation:fadeUp .3s ease both; }
.ch-mini button { border:none; border-radius:999px; padding:8px 14px; font:700 13.5px var(--ui-font); background:var(--card2); color:var(--t1); cursor:pointer; }
.ch-mini button.p { background:var(--t1); color:var(--bg); }
.ch-menu { position:absolute; z-index:40; right:12px; top:calc(env(safe-area-inset-top) + 56px); min-width:220px; padding:6px; border-radius:20px; color:var(--t1);
  background:color-mix(in srgb, var(--bg) 92%, transparent); -webkit-backdrop-filter:blur(24px); backdrop-filter:blur(24px); box-shadow:0 20px 60px rgba(0,0,0,.45);
  transform-origin:top right; animation:chMenu .3s cubic-bezier(.3,1.3,.5,1) both; }
@keyframes chMenu { from { opacity:0; transform:scale(.85); } }
.ch-menu button { display:flex; align-items:center; gap:10px; width:100%; padding:12px 14px; border:none; border-radius:14px; background:none; color:var(--t1); font:600 15px var(--ui-font); text-align:left; cursor:pointer; }
.ch-menu button:active { background:var(--card2); }
.ch-menu hr { border:none; height:1px; background:var(--hi); margin:4px 10px; }
@media (prefers-reduced-motion: reduce) { .ch-pc { transition:opacity .2s; } .ng-n, .ch-pc > i, .ch-board.jolt, .ch-word b { animation:none !important; } .ch-trail line { animation:none; stroke-dashoffset:0; } }
`;
  const st = document.createElement('style');
  st.id = 'ch-styles'; st.textContent = css;
  document.head.appendChild(st);
}

const ICON = {
  x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  more: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  back: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
  cpu: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/></svg>',
  link: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  two: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="3.2"/><circle cx="16.5" cy="9.5" r="2.6"/><path d="M2.5 19.5c.6-3.3 2.8-5.2 5.5-5.2s4.9 1.9 5.5 5.2M14 14.6c.8-.4 1.6-.6 2.5-.6 2.4 0 4.3 1.7 4.9 4.6"/></svg>',
  play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.4-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z"/></svg>',
  undo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  flip: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/></svg>',
  flag: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
  hand: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 12h0M7 11V6.5a1.5 1.5 0 0 1 3 0V11M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6.5 6.5 0 0 1-5.3-2.7L3.6 14.6a1.6 1.6 0 0 1 2.4-2.1L7 13.5"/></svg>',
  newg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5"/><path d="M20 3.5v5h-5"/></svg>',
  share: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7.5 7.5L12 3l4.5 4.5"/><path d="M5 12v6.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V12"/></svg>',
  sound: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  mute: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
};
const stars = n => Array.from({ length: n }, () => '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;top:' + (Math.random() * 60).toFixed(1) + '%;--d:' + (Math.random() * 3).toFixed(2) + 's"></i>').join('');

// ── Sound: a soft wooden click, made on the spot (no sound files) ────────────
let _ac = null;
const soundOn = () => store.get('chitas_chess_sound', true);
function click(kind) {
  if (!soundOn()) return;
  try {
    _ac = _ac || new (window.AudioContext || window.webkitAudioContext)();
    const ac = _ac, t = ac.currentTime;
    const hit = (at, freq, vol, len) => {
      const n = ac.createBufferSource(), buf = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
      n.buffer = buf;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 4;
      const g = ac.createGain(); g.gain.value = vol;
      n.connect(f).connect(g).connect(ac.destination); n.start(t + at);
    };
    if (kind === 'capture') { hit(0, 900, 1.4, .07); hit(.05, 1300, 1, .06); }
    else if (kind === 'end') { [523, 659, 784].forEach((fr, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = fr; g.gain.setValueAtTime(0, t + i * .12); g.gain.linearRampToValueAtTime(.08, t + i * .12 + .02); g.gain.exponentialRampToValueAtTime(.001, t + i * .12 + .6); o.connect(g).connect(ac.destination); o.start(t + i * .12); o.stop(t + i * .12 + .7); }); }
    else hit(0, kind === 'check' ? 1500 : 1100, 1.2, .06);
  } catch (e) {}
}

// ── The game's state ─────────────────────────────────────────────────────────
// mode: 'cpu' (you and the computer), 'two' (two people, one phone), 'online'
const S = {
  mode: 'cpu', g: new Chess(), me: 'w', level: 'medium', flipped: false,
  sel: null, els: new Map(), busy: false, over: false, aiId: 0, worker: null,
  online: null,   // { id, unsub, data, seat }
};
const SAVE_KEY = 'chitas_chess_game';   // a game against the computer or on one phone, kept until it's over
const SEATS_KEY = 'chitas_chess_seats'; // online games you're in: { id: 'w' | 'b' }
const LAST_ONLINE = 'chitas_chess_online';

function saveLocal() {
  if (S.mode === 'online') return;
  store.set(SAVE_KEY, S.over ? null : { mode: S.mode, me: S.me, level: S.level, moves: S.g.history({ verbose: true }).map(m => m.lan), flipped: S.flipped });
}
const savedLocal = () => { const s = store.get(SAVE_KEY, null); return s && s.moves && s.moves.length ? s : null; };

// ── The pop-up ───────────────────────────────────────────────────────────────
export function openNittel() {
  styles();
  document.getElementById('nittel-sheet')?.remove();
  const saved = savedLocal(), lastOn = store.get(LAST_ONLINE, null);
  const opt = (i, ic, gold, t, s, on) => '<button type="button" class="ng-opt" style="--i:' + i + '" onclick="' + on + '"><span class="ng-ic' + (gold ? ' gold' : '') + '">' + ic + '</span><span><b>' + t + '</b><small>' + s + '</small></span><span class="ng-chev">' + ICON.chev + '</span></button>';
  let i = 0;
  const opts = (saved ? opt(i++, ICON.play, true, 'Continue your game', saved.mode === 'cpu' ? 'Against the computer · ' + LEVEL_NAME[saved.level] : 'Two players, one phone', '_ng.resume()') : '')
    + (lastOn && !saved ? opt(i++, ICON.play, true, 'Back to your game', 'With ' + esc(lastOn.n || 'your friend'), "_ng.joinLink('" + esc(lastOn.id) + "')") : '')
    + opt(i++, ICON.cpu, false, 'Play the computer', 'Easy, medium or hard', '_ng.page(1)')
    + opt(i++, ICON.link, false, 'Invite a friend', 'Send a link, play on two phones', '_ng.invite()')
    + opt(i++, ICON.two, false, 'Two players, one phone', 'Take turns on this phone', "_ng.start('two')");
  const pc = c => 'style="background-image:' + pieceUrl(c) + '"';
  const m = document.createElement('div');
  m.id = 'nittel-sheet'; m.className = 'wn-back';
  m.onclick = e => { if (e.target === m) closeNittel(); };
  m.innerHTML = '<div class="wn ng" role="dialog" aria-modal="true" aria-label="Nittel Nacht chess"><div class="ng-track" id="ng-track">'
    // page 1: the night, and what to play
    + '<section class="ng-pg"><div class="wn-vis"><div class="ng-stars">' + stars(26) + '</div><span class="ng-moon"></span>'
    + '<div class="ng-scene"><div class="ng-plane">' + '<i></i>'.repeat(15) + '</div>'
    + '<span class="ng-pc ng-p2" ' + pc('bp') + '></span><span class="ng-pc ng-p1" ' + pc('bp') + '></span><span class="ng-pc ng-k" ' + pc('bk') + '></span><span class="ng-pc ng-n" ' + pc('wn') + '></span></div></div>'
    + '<div class="wn-txt"><p class="wn-k">Tonight</p><p class="wn-h">Nittel Nacht</p><p class="wn-s">No learning until midnight. A good night for a game of chess.</p></div>'
    + '<div class="ng-opts">' + opts + '</div>'
    + '<div class="ng-foot"><button type="button" onclick="_ng.close()">Not tonight</button></div></section>'
    // page 2: the computer's level, and your side
    + '<section class="ng-pg"><button type="button" class="ng-back" onclick="_ng.page(0)">' + ICON.back + 'Back</button>'
    + '<p class="ng-h2">Play the computer</p><div class="ng-set">'
    + '<p class="lbl2">How strong</p><div class="ng-seg" id="ng-level">' + ['easy', 'medium', 'hard'].map(l => '<button type="button" data-v="' + l + '"' + (l === (store.get('chitas_chess_level', 'medium')) ? ' class="on"' : '') + '>' + LEVEL_NAME[l] + '</button>').join('') + '</div>'
    + '<p class="lbl2">You play</p><div class="ng-sides" id="ng-side">'
    + '<button type="button" data-v="w" class="on"><span ' + pc('wk') + '></span>White</button>'
    + '<button type="button" data-v="r"><span></span>Either</button>'
    + '<button type="button" data-v="b"><span ' + pc('bk') + '></span>Black</button></div>'
    + '<button type="button" class="ng-go" onclick="_ng.startCpu()">Start game</button></div><div class="ng-foot"></div></section>'
    + '</div></div>';
  document.body.appendChild(m);
  // "Either": half a white king, half a black one
  const either = m.querySelector('#ng-side [data-v="r"] span');
  either.style.position = 'relative';
  either.innerHTML = '<i style="position:absolute;inset:0;background:' + pieceUrl('wk') + ' center/contain no-repeat;clip-path:inset(0 50% 0 0)"></i><i style="position:absolute;inset:0;background:' + pieceUrl('bk') + ' center/contain no-repeat;clip-path:inset(0 0 0 50%)"></i>';
  for (const id of ['ng-level', 'ng-side']) m.querySelector('#' + id).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    m.querySelectorAll('#' + id + ' button').forEach(x => x.classList.toggle('on', x === b)); buzz('select');
  });
  buzz('tap');
}
function closeNittel() {
  const m = $('nittel-sheet'); if (!m) return;
  m.classList.add('out'); setTimeout(() => m.remove(), 220);
}
window._ng = {
  close: closeNittel,
  page(n) {   // slide to it, the card taking that page's height
    const t = $('ng-track'); if (!t) return;
    const pg = t.children[n];
    t.style.height = t.offsetHeight + 'px'; void t.offsetHeight;
    t.style.transform = 'translateX(' + (-100 * n) + '%)';
    t.style.height = pg.offsetHeight + 'px';
    buzz('select');
  },
  startCpu() {
    const lvl = document.querySelector('#ng-level .on')?.dataset.v || 'medium';
    let side = document.querySelector('#ng-side .on')?.dataset.v || 'w';
    if (side === 'r') side = Math.random() < .5 ? 'w' : 'b';
    store.set('chitas_chess_level', lvl);
    closeNittel();
    startGame({ mode: 'cpu', level: lvl, me: side });
  },
  start(mode) { closeNittel(); startGame({ mode }); },
  resume() { const s = savedLocal(); closeNittel(); if (s) startGame(s); },
  invite() { closeNittel(); invite(); },
  joinLink(id) { closeNittel(); openChessLink(id); },
};

// ── The game screen ──────────────────────────────────────────────────────────
function startGame(o) {
  styles();
  stopOnline();
  S.mode = o.mode || 'cpu'; S.me = o.me || 'w'; S.level = o.level || 'medium';
  S.g = new Chess(); S.over = false; S.sel = null; S.busy = false; S.aiId++;
  for (const lan of o.moves || []) { try { S.g.move(lan); } catch (e) { break; } }
  S.flipped = S.mode === 'two' ? !!o.flipped : S.me === 'b';
  buildScreen();
  saveLocal();
  maybeAi();
}

function buildScreen() {
  let el = $('ch-screen');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ch-screen';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Chess');
    document.body.appendChild(el);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', fit);
  }
  const sub = S.mode === 'cpu' ? 'Against the computer · ' + LEVEL_NAME[S.level] : S.mode === 'two' ? 'Two players, one phone' : 'With a friend, online';
  el.innerHTML = '<div class="ch-stars">' + stars(40) + '</div>'
    + '<div class="ch-top"><button type="button" class="ch-btn" aria-label="Close" onclick="_chess.close()">' + ICON.x + '</button>'
    + '<div class="ch-title">Nittel Nacht<small>' + sub + '</small></div>'
    + '<button type="button" class="ch-btn" aria-label="More" onclick="_chess.menu()">' + ICON.more + '</button></div>'
    + '<div class="ch-main" id="ch-main">'
    + '<div class="ch-player" id="ch-p-top"></div>'
    + '<div class="ch-board" id="ch-board"><div class="ch-sqs" id="ch-sqs"></div><div class="ch-pcs" id="ch-pcs"></div></div>'
    + '<div class="ch-player" id="ch-p-bot"></div>'
    + '<p class="sr-only" id="ch-say" aria-live="polite"></p>'
    + '<div class="ch-bar" id="ch-bar"></div></div>';
  S.els = new Map();
  fit();
  drawSquares();
  sync(null, true);
  wireBoard();
  renderChrome();
}
// The board as big as fits: the width, or the height left over
function fit() {
  const el = $('ch-screen'); if (!el) return;
  const w = Math.min(window.innerWidth - 20, 520), h = window.innerHeight - 296;
  el.style.setProperty('--bw', Math.max(240, Math.floor(Math.min(w, h) / 8) * 8) + 'px');
}

// Square name ↔ place on screen (a8 is top left for White; flipped for Black)
const sqXY = sq => { const f = FILES.indexOf(sq[0]), r = +sq[1] - 1; return S.flipped ? [7 - f, r] : [f, 7 - r]; };
const xySq = (x, y) => S.flipped ? FILES[7 - x] + (y + 1) : FILES[x] + (8 - y);

function drawSquares() {
  const box = $('ch-sqs'); if (!box) return;
  let h = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const sq = xySq(x, y), dark = (FILES.indexOf(sq[0]) + +sq[1]) % 2 === 0;
    h += '<div class="ch-sq' + (dark ? ' d' : '') + '" data-sq="' + sq + '">'
      + (y === 7 ? '<span class="ch-co f">' + sq[0] + '</span>' : '') + (x === 0 ? '<span class="ch-co r">' + sq[1] + '</span>' : '') + '</div>';
  }
  box.innerHTML = h;
}
const sqEl = sq => document.querySelector('#ch-sqs [data-sq="' + sq + '"]');
const place = (el, sq) => { const [x, y] = sqXY(sq); el.style.transform = 'translate(' + x * 100 + '%,' + y * 100 + '%)'; el.dataset.sq = sq; };

// Bring the pieces on screen in line with the game, sliding the ones that
// moved (hint: the move just made, so a promoted pawn becomes its new piece
// where it lands, and the right rook slides when castling).
function sync(hint, instant, dropped) {
  const box = $('ch-pcs'); if (!box) return 0;
  let land = 0;   // how long until the moved piece lands
  const want = [];
  for (const row of S.g.board()) for (const p of row) if (p) want.push({ sq: p.square, code: p.color + p.type });
  const have = [...S.els.entries()].map(([el, v]) => ({ el, ...v }));
  const used = new Set(), done = new Set();
  const take = (h, w) => { used.add(h.el); done.add(w); };
  // 1. unchanged
  for (const w of want) { const h = have.find(h => !used.has(h.el) && h.sq === w.sq && h.code === w.code); if (h) take(h, w); }
  // 2. the moved piece (and a pawn that became a queen)
  if (hint) {
    const w = want.find(w => !done.has(w) && w.sq === hint.to);
    const h = have.find(h => !used.has(h.el) && h.sq === hint.from);
    if (w && h) { take(h, w); move(h.el, w); }
  }
  // 3. the rest, each to the nearest of its kind
  for (const w of want) {
    if (done.has(w)) continue;
    let best = null, bd = 99;
    for (const h of have) if (!used.has(h.el) && h.code === w.code) {
      const [ax, ay] = sqXY(h.sq), [bx, by] = sqXY(w.sq), d = Math.abs(ax - bx) + Math.abs(ay - by);
      if (d < bd) { bd = d; best = h; }
    }
    if (best) { take(best, w); move(best.el, w); }
  }
  // 4. a taken piece waits to be hit, then flies off; others fade; new ones
  // (undo) pop in, and at the start of a game they drop onto the board
  const deal = instant && !S.g.history().length && !calm();
  for (const h of have) if (!used.has(h.el)) {
    S.els.delete(h.el);
    if (hint?.captured && !calm()) { setTimeout(() => flyOff(h.el, h.sq, h.code, hint.color), land * .8); continue; }
    h.el.classList.add('gone'); h.el.style.transform += ' scale(.6)'; setTimeout(() => h.el.remove(), instant ? 0 : 300);
  }
  for (const w of want) if (!done.has(w)) {
    const el = document.createElement('div');
    el.className = 'ch-pc' + (deal ? ' deal' : instant ? '' : ' born');
    el.dataset.p = w.code;
    if (deal) { const [x, y] = sqXY(w.sq); el.style.setProperty('--d', (x * 38 + (y < 4 ? 1 - y : y - 6) * 110 + 120) + 'ms'); setTimeout(() => el.classList.remove('deal'), 1100); }
    el.innerHTML = '<i></i>'; el.firstChild.style.backgroundImage = pieceUrl(w.code);
    place(el, w.sq); box.appendChild(el); S.els.set(el, { sq: w.sq, code: w.code });
  }
  function move(el, w) {
    const v = S.els.get(el);
    let t = 0;
    if (v.sq !== w.sq) {
      if (dropped && hint && w.sq === hint.to) place(el, w.sq);   // set down by hand: it's already there
      else {
        const [ax, ay] = sqXY(v.sq), [bx, by] = sqXY(w.sq), how = w.code[1] === 'n' ? 'hop' : 'lift';
        t = calm() ? 0 : Math.round(260 + 28 * Math.hypot(ax - bx, ay - by) + (how === 'hop' ? 110 : 0));   // further takes a little longer
        el.classList.remove('lift', 'hop'); void el.offsetWidth;
        el.style.setProperty('--t', t + 'ms'); el.style.transitionDuration = t + 'ms';
        el.classList.add('up', how); place(el, w.sq);
        clearTimeout(el._t); el._t = setTimeout(() => { el.classList.remove('up', how); el.style.transitionDuration = ''; }, t + 20);
      }
    }
    if (hint && w.sq === hint.to) land = t;
    el.dataset.p = w.code;
    if (v.code !== w.code) setTimeout(() => { el.firstChild.style.backgroundImage = pieceUrl(w.code); if (hint) { el.classList.add('crown'); ring(w.sq, true); setTimeout(() => el.classList.remove('crown'), 950); } }, instant ? 0 : t);
    S.els.set(el, { sq: w.sq, code: w.code });
  }
  marks();
  return land;
}
// ── Flourishes ───────────────────────────────────────────────────────────────
// None of them hold up the game: you can make your next move while they play.
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
function ring(sq, big) {
  const b = $('ch-board'); if (!b || calm()) return;
  const el = document.createElement('div'); el.className = 'ch-ring' + (big ? ' big' : ''); place(el, sq);
  b.appendChild(el); setTimeout(() => el.remove(), 700);
}
// The taken piece is knocked off its square and flies to the row of whoever took it
function flyOff(el, sq, code, by) {
  const scr = $('ch-screen');
  if (!scr || !el.isConnected) return el.remove();
  const a = el.getBoundingClientRect();
  el.remove(); burst(sq, code[0] === 'w' ? ['#FFFFFF', '#E9DDC4', '#E8AE45'] : ['#1F1B16', '#4A4038', '#E8AE45'], 14, 46); ring(sq, true);
  const row = $((by === 'w') !== S.flipped ? 'ch-p-bot' : 'ch-p-top');
  const to = (row?.querySelector('.ch-pmeta i.in') || row)?.getBoundingClientRect(); if (!to || !el.animate) return;
  const f = document.createElement('div'); f.className = 'ch-fly'; f.style.backgroundImage = pieceUrl(code);
  f.style.cssText += ';left:' + a.left + 'px;top:' + a.top + 'px;width:' + a.width + 'px;height:' + a.height + 'px';
  scr.appendChild(f);
  const dx = to.left + 8 - a.left - a.width / 2, dy = to.top + to.height / 2 - a.top - a.height / 2, spin = dx < 0 ? -1 : 1;
  f.animate([
    { transform: 'none', offset: 0 },
    { transform: 'translate(' + dx * .25 + 'px,' + (dy * .25 - 46) + 'px) scale(1.3) rotate(' + spin * 70 + 'deg)', offset: .4 },
    { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + 16 / a.width + ') rotate(' + spin * 360 + 'deg)', offset: 1 },
  ], { duration: FLY, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'forwards' });
  setTimeout(() => f.remove(), FLY);
}
const FLY = 560;
function burst(sq, cols, n, far) {
  const b = $('ch-board'); if (!b || calm()) return;
  const [x, y] = sqXY(sq);
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'), a = Math.random() * Math.PI * 2, d = far * (.5 + Math.random());
    s.className = 'ch-spark';
    s.style.cssText = 'left:' + (x * 12.5 + 6.25) + '%;top:' + (y * 12.5 + 6.25) + '%;background:' + cols[i % cols.length] + ';--x:' + Math.cos(a) * d + 'px;--y:' + (Math.sin(a) * d - far * .3) + 'px;--r:' + (Math.random() * 540) + 'deg;animation-delay:' + (Math.random() * .08) + 's';
    b.appendChild(s); setTimeout(() => s.remove(), 1300);
  }
}
function trail(from, to, slow) {
  const b = $('ch-board'); if (!b) return;
  b.querySelector('.ch-trail')?.remove();
  const c = sq => sqXY(sq).map(v => v * 12.5 + 6.25), [x1, y1] = c(from), [x2, y2] = c(to);
  b.insertAdjacentHTML('beforeend', '<svg class="ch-trail' + (slow ? ' slow' : '') + '" viewBox="0 0 100 100" aria-hidden="true"><line pathLength="1" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>' + (slow ? '<circle cx="' + x2 + '" cy="' + y2 + '" r="5"/>' : '') + '</svg>');
  const el = b.lastElementChild; setTimeout(() => el.remove(), slow ? 2400 : 1300);
}
function sayCheck() {
  const b = $('ch-board'); if (!b) return;
  b.classList.remove('jolt'); void b.offsetWidth; b.classList.add('jolt');
  const w = document.createElement('div'); w.className = 'ch-word'; w.innerHTML = '<b>Check</b>';
  b.appendChild(w); setTimeout(() => { w.remove(); b.classList.remove('jolt'); }, 1150);
}
const PARTY = ['#E8AE45', '#F5EFE4', 'var(--c-chumash)', 'var(--c-tehillim)', 'var(--c-tanya)', 'var(--c-rambam)'];
function confetti() {
  const scr = $('ch-screen'); if (!scr || calm()) return;
  const c = document.createElement('div'); c.className = 'ch-conf';
  c.innerHTML = Array.from({ length: 80 }, (_, i) => '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;background:' + PARTY[i % 6] + ';--t:' + (1.8 + Math.random() * 1.6).toFixed(2) + 's;--d:' + (Math.random() * .7).toFixed(2) + 's;--x:' + (Math.random() * 120 - 60).toFixed(0) + 'px;--r:' + (400 + Math.random() * 900).toFixed(0) + 'deg"></i>').join('');
  scr.appendChild(c); setTimeout(() => c.remove(), 4300);
}
// The move in words, for screen readers
const PNAME = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
function say(m) {
  const el = $('ch-say'); if (!el) return;
  el.textContent = nameOf(m.color) + ': ' + PNAME[m.piece].toLowerCase() + ' to ' + m.to + (m.captured ? ', takes ' + PNAME[m.captured].toLowerCase() : '') + (S.g.isCheckmate() ? ', checkmate' : S.g.inCheck() ? ', check' : '');
}
// Last move, check, the selected piece and where it can go
function marks() {
  document.querySelectorAll('#ch-sqs .ch-sq').forEach(s => { s.classList.remove('last', 'chk', 'sel'); s.querySelector('.hint')?.remove(); });
  const h = S.g.history({ verbose: true }), last = h[h.length - 1];
  if (last) { sqEl(last.from)?.classList.add('last'); sqEl(last.to)?.classList.add('last'); }
  if (S.g.inCheck()) { const k = kingSq(S.g.turn()); k && sqEl(k)?.classList.add('chk'); }
  if (S.sel) {
    sqEl(S.sel)?.classList.add('sel');
    for (const m of S.g.moves({ square: S.sel, verbose: true })) {
      const t = sqEl(m.to); if (!t || t.querySelector('.hint')) continue;
      const i = document.createElement('i'); i.className = 'hint' + (m.captured ? ' cap' : ''); t.appendChild(i);
    }
  }
}
const kingSq = c => { for (const row of S.g.board()) for (const p of row) if (p && p.type === 'k' && p.color === c) return p.square; return null; };

// Whose turn it is, the players, what's been taken, the buttons
function renderChrome() {
  const g = S.g, turn = g.turn(), bottom = S.flipped ? 'b' : 'w', top = bottom === 'w' ? 'b' : 'w';
  const taken = { w: [], b: [] };   // what each side has taken
  for (const m of g.history({ verbose: true })) if (m.captured) taken[m.color].push(m.captured);
  const who = c => {
    if (S.mode === 'cpu') return c === S.me ? { n: myName() || 'You', you: true } : { n: 'Computer', cpu: true };
    if (S.mode === 'two') return { n: c === 'w' ? 'White' : 'Black' };
    const d = S.online?.data || {}, hostC = d.hc || 'w';
    const nm = c === hostC ? d.host?.n : d.guest?.n;
    const mine = c === S.me;
    return { n: mine ? (myName() || 'You') : (nm || (d.guest || c === hostC ? 'Your friend' : 'Waiting…')), you: mine };
  };
  const fresh = (c, t) => S.fly && S.fly.by === c && S.fly.t === t && Date.now() < S.fly.at + 350;   // still on its way
  const row = (c, el) => {
    const p = who(c);
    const thinking = !S.over && turn === c && (S.mode === 'cpu' ? c !== S.me : S.mode === 'online' ? c !== S.me : true);
    const label = S.mode === 'cpu' && c !== S.me ? 'Thinking <span class="ch-dots"><i></i><i></i><i></i></span>'
      : S.mode === 'online' && c !== S.me ? 'Their move' : S.mode === 'two' ? 'To move' : 'Your move';
    el.innerHTML = '<span class="ch-av' + (p.cpu ? ' cpu' : '') + '">' + (p.cpu ? ICON.cpu : esc((p.n || '?')[0].toUpperCase()))
      + '<span class="ch-col" style="background:' + (c === 'w' ? '#F5EFE4' : '#2a2520') + '"></span></span>'
      + '<span style="min-width:0"><span class="ch-pname" style="display:block">' + esc(p.n) + '</span><span class="ch-pmeta">'
      + taken[c].sort((a, b) => VAL[b] - VAL[a]).map((t, i, all) => '<i class="' + (c === 'w' ? 'bk' : '') + (fresh(c, t) && all.indexOf(t) === i ? ' in' : '') + '" style="--d:' + Math.max(0, S.fly?.at - Date.now() || 0) + 'ms;background-image:' + pieceUrl((c === 'w' ? 'b' : 'w') + t) + '"></i>').join('')
      + '</span></span>'
      + '<span class="ch-turn">' + label + '</span>';
    el.classList.toggle('on', !S.over && turn === c && (thinking || S.mode !== 'online' || c === S.me));
  };
  row(top, $('ch-p-top')); row(bottom, $('ch-p-bot'));
  // the buttons under the board
  const act = (ic, t, on, dis) => '<button type="button" class="ch-act" onclick="' + on + '"' + (dis ? ' disabled' : '') + '><span>' + ic + '</span>' + t + '</button>';
  const none = !g.history().length;
  $('ch-bar').innerHTML = S.mode === 'online'
    ? act(ICON.share, 'Invite link', '_chess.shareLink()') + act(ICON.hand, 'Offer draw', '_chess.offerDraw()', S.over || none || !S.online?.data?.guest) + act(ICON.flag, 'Resign', '_chess.resign()', S.over || !S.online?.data?.guest) + act(ICON.newg, 'Rematch', '_chess.rematch()', !S.over)
    : act(ICON.undo, 'Undo', '_chess.undo()', none || S.busy) + (S.mode === 'two' ? act(ICON.flip, 'Turn board', '_chess.flip()') : act(ICON.hand, 'Hint', '_chess.hint()', S.over || S.busy || S.g.turn() !== S.me)) + act(ICON.flag, 'Resign', '_chess.resign()', S.over || none) + act(ICON.newg, 'New game', '_chess.again()');
}

// ── Touch: tap a piece then a square, or drag it ─────────────────────────────
function canMove() {
  if (S.over || S.busy) return false;
  if (S.mode === 'cpu') return S.g.turn() === S.me;
  if (S.mode === 'online') return !!S.online?.data?.guest && S.g.turn() === S.me && !S.online.data.end;
  return true;
}
function wireBoard() {
  const b = $('ch-board');
  let drag = null;
  const at = e => {
    const r = b.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
    return x >= 0 && x < 8 && y >= 0 && y < 8 ? xySq(x, y) : null;
  };
  const pieceOn = sq => [...S.els.entries()].find(([, v]) => v.sq === sq)?.[0];
  b.addEventListener('pointerdown', e => {
    if (!canMove() || $('ch-promo')) return;
    const sq = at(e); if (!sq) return;
    const p = S.g.get(sq);
    if (S.sel && S.sel !== sq && S.g.moves({ square: S.sel, verbose: true }).some(m => m.to === sq)) { tryMove(S.sel, sq); return; }
    if (p && p.color === S.g.turn()) {
      const again = S.sel === sq;
      S.sel = sq; marks(); buzz('select');
      const el = pieceOn(sq), r = b.getBoundingClientRect();
      if (el) { drag = { el, sq, again, r, moved: false, x0: e.clientX, y0: e.clientY, over: null }; b.setPointerCapture(e.pointerId); }
    } else { S.sel = null; marks(); }
  });
  b.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
    drag.moved = true;
    const s = drag.r.width / 8;
    drag.el.classList.add('drag');
    drag.el.style.transform = 'translate(' + (e.clientX - drag.r.left - s / 2) + 'px,' + (e.clientY - drag.r.top - s * .75) + 'px)';
    const over = at(e);
    if (over !== drag.over) { drag.over && sqEl(drag.over)?.classList.remove('over'); drag.over = over; over && over !== drag.sq && sqEl(over)?.classList.add('over'); }
  });
  const end = e => {
    if (!drag) return;
    const d = drag; drag = null;
    d.over && sqEl(d.over)?.classList.remove('over');
    d.el.classList.remove('drag');
    if (!d.moved) { if (d.again) { S.sel = null; marks(); } return; }   // a tap on the selected piece lets it go
    const to = at(e);
    if (to && to !== d.sq && S.g.moves({ square: d.sq, verbose: true }).some(m => m.to === to)) {
      d.el.style.transition = 'none'; place(d.el, to); void d.el.offsetWidth; d.el.style.transition = '';   // dropped: it lands there, no slide
      tryMove(d.sq, to, true);
    } else { place(d.el, d.sq); }
  };
  b.addEventListener('pointerup', end);
  b.addEventListener('pointercancel', end);
}
function tryMove(from, to, dropped) {
  const opts = S.g.moves({ square: from, verbose: true }).filter(m => m.to === to);
  if (!opts.length) return;
  if (opts.some(m => m.promotion)) return pickPromotion(from, to, dropped);
  play({ from, to }, false, dropped);
}
function pickPromotion(from, to, dropped) {
  const c = S.g.turn(), [x, y] = sqXY(to), b = $('ch-board');
  const sh = document.createElement('div'); sh.className = 'ch-shade'; sh.id = 'ch-promo-shade';
  const p = document.createElement('div'); p.className = 'ch-promo'; p.id = 'ch-promo';
  p.style.left = x * 12.5 + '%';
  if (y === 0) p.style.top = '0'; else p.style.bottom = '0';
  const list = ['q', 'n', 'r', 'b'];
  (y === 0 ? list : list.reverse()).forEach(t => {
    const bt = document.createElement('button'); bt.type = 'button'; bt.style.backgroundImage = pieceUrl(c + t); bt.setAttribute('aria-label', { q: 'Queen', n: 'Knight', r: 'Rook', b: 'Bishop' }[t]);
    bt.onclick = () => { done(); play({ from, to, promotion: t }, false, dropped); };
    p.appendChild(bt);
  });
  const done = () => { p.remove(); sh.remove(); };
  sh.onclick = () => { done(); S.sel = null; sync(null); };
  b.append(sh, p);
}

// A move made (by you, the computer or your friend)
function play(mv, fromRemote, dropped) {
  let m;
  try { m = S.g.move(mv); } catch (e) { return false; }
  S.sel = null;
  const theirs = fromRemote || (S.mode === 'cpu' && m.color !== S.me);
  const land = sync(m, false, dropped), g = S.g, check = g.inCheck(), mate = g.isCheckmate();
  S.fly = m.captured && !calm() ? { by: m.color, t: m.captured, at: Date.now() + land * .8 + FLY - 60 } : null;
  if (theirs) trail(m.from, m.to);
  setTimeout(() => {   // as it touches the board
    if (S.g !== g || !$('ch-screen')) return;
    click(m.captured ? 'capture' : check ? 'check' : 'move');
    buzz(m.captured ? 'medium' : 'light');
    if (!m.captured) ring(m.to);
    if (check && !mate) sayCheck();
  }, land * .85);
  say(m);
  renderChrome();
  if (S.mode === 'online' && !fromRemote) sendMove(m);
  saveLocal();
  checkEnd();
  if (!S.over) maybeAi();
  return true;
}

// ── The computer ─────────────────────────────────────────────────────────────
function worker() {
  if (S.worker) return S.worker;
  try { S.worker = new Worker(new URL('./chess-ai.js', import.meta.url), { type: 'module' }); } catch (e) { S.worker = null; }
  return S.worker;
}
function think(fen, level) {
  return new Promise(res => {
    const w = worker();
    if (!w) return res(null);
    const id = ++S.aiId;
    const on = e => { if (e.data?.id !== id) return; w.removeEventListener('message', on); res(e.data.move); };
    w.addEventListener('message', on);
    w.postMessage({ id, fen, level });
  });
}
async function maybeAi() {
  if (S.mode !== 'cpu' || S.over || S.g.turn() === S.me) return;
  S.busy = true; renderChrome();
  const fen = S.g.fen(), t0 = Date.now(), myId = S.aiId + 1;
  const mv = await think(fen, S.level);
  if (S.aiId !== myId || S.g.fen() !== fen) return;   // a new game or an undo meanwhile
  await new Promise(r => setTimeout(r, Math.max(0, (S.g.history().length ? 750 : 1300) + Math.random() * 350 - (Date.now() - t0))));   // never instant: it feels like a person
  if (S.aiId !== myId || S.g.fen() !== fen) return;
  S.busy = false;
  if (mv) play(mv); else renderChrome();
}

// ── The end of a game ────────────────────────────────────────────────────────
function result() {
  const g = S.g, d = S.online?.data;
  if (d?.end === 'd') return { k: 'Draw', h: 'Draw agreed', s: 'A peaceful ending.', win: null };
  if (d?.end === 'rw' || d?.end === 'rb' || S.resigned) {
    const loser = S.resigned || d.end[1], winner = loser === 'w' ? 'b' : 'w';
    return { k: 'Resigned', h: headline(winner), s: (nameOf(loser)) + ' resigned.', win: winner };
  }
  if (g.isCheckmate()) { const winner = g.turn() === 'w' ? 'b' : 'w'; return { k: 'Checkmate', h: headline(winner), s: 'In ' + Math.ceil(g.history().length / 2) + ' moves.', win: winner }; }
  if (g.isStalemate()) return { k: 'Stalemate', h: 'A draw', s: 'No moves left, and no check.', win: null };
  if (g.isInsufficientMaterial()) return { k: 'Draw', h: 'A draw', s: 'Not enough pieces left to mate.', win: null };
  if (g.isThreefoldRepetition()) return { k: 'Draw', h: 'A draw', s: 'The same position, three times.', win: null };
  if (g.isDraw()) return { k: 'Draw', h: 'A draw', s: 'Fifty moves without a capture or a pawn move.', win: null };
  return null;
}
const nameOf = c => S.mode === 'two' ? (c === 'w' ? 'White' : 'Black') : c === S.me ? 'You' : S.mode === 'cpu' ? 'The computer' : ((S.online?.data && (c === (S.online.data.hc || 'w') ? S.online.data.host?.n : S.online.data.guest?.n)) || 'Your friend');
const headline = winner => S.mode === 'two' ? (winner === 'w' ? 'White wins' : 'Black wins') : winner === S.me ? 'You won!' : S.mode === 'cpu' ? 'The computer wins' : nameOf(winner) + ' wins';
function checkEnd() {
  const r = result(); if (!r || S.over) return;
  S.over = true; S.busy = false; S.sel = null;
  store.set(SAVE_KEY, null);
  if (S.mode === 'online') store.set(LAST_ONLINE, null);
  marks(); renderChrome();
  setTimeout(() => {
    click('end'); buzz(r.win && (S.mode === 'two' || r.win === S.me) ? 'success' : 'medium');
    if (r.win) {
      const lk = kingSq(r.win === 'w' ? 'b' : 'w'), wk = kingSq(r.win);
      const lose = [...S.els.entries()].find(([, v]) => v.sq === lk)?.[0], win = [...S.els.entries()].find(([, v]) => v.sq === wk)?.[0];
      lose?.classList.add('fall'); win?.classList.add('win');
      if (wk) burst(wk, PARTY, 28, 110);
      if (S.mode === 'two' || r.win === S.me) setTimeout(confetti, 500);
    }
    const g = S.g;
    setTimeout(() => { if (S.g === g && S.over) showEnd(r); }, r.win ? 1700 : 300);   // time to see the king go down
  }, 650);
}
function card(html, id) {
  $(id || 'ch-card')?.remove();
  const c = document.createElement('div'); c.className = 'ch-card'; c.id = id || 'ch-card'; c.innerHTML = html;
  $('ch-main').appendChild(c);
  return c;
}
const closeCard = (id) => { const c = $(id || 'ch-card'); if (!c) return; c.classList.add('out'); setTimeout(() => c.remove(), 200); };
function showEnd(r) {
  if (!$('ch-screen')) return;
  const again = S.mode === 'online' ? '<button type="button" class="p" onclick="_chess.rematch()">Rematch</button>' : '<button type="button" class="p" onclick="_chess.again()">Play again</button>';
  card('<p class="k">' + esc(r.k) + '</p><p class="h">' + esc(r.h) + '</p><p class="s">' + esc(r.s) + '</p>'
    + '<div class="row"><button type="button" onclick="_chess.closeCard()">See the board</button>' + again + '</div>');
}

// ── Playing a friend online ──────────────────────────────────────────────────
// One document per game, chessGames/<id>: the moves so far (each like "e2e4"),
// which side the one who invited plays (hc), both names, how it ended
// (end: 'rw'/'rb' a resignation, 'd' a draw agreed), a draw offered (draw),
// and a rematch's new game (next). Anyone with the link can watch; the first
// to open it plays the other side. firestore.rules checks every write.
const fs = () => window._fsLive || null;
const newId = () => { const a = 'abcdefghijkmnpqrstuvwxyz23456789', r = crypto.getRandomValues(new Uint8Array(16)); return [...r].map(x => a[x % a.length]).join(''); };
const linkFor = id => LINK_BASE() + '?chess=' + id;
async function invite(hc, quiet) {
  styles();
  const F = fs();
  if (!F) { toast('Online play needs a connection. Try again in a moment.', 'gold'); return; }
  const id = newId(), color = hc || (Math.random() < .5 ? 'w' : 'b');
  const data = { v: 1, moves: [], hc: color, host: { n: myName() }, guest: null, end: '', draw: '', next: '', created: F.serverTimestamp(), t: F.serverTimestamp() };
  try { await F.setDoc(F.doc(F.db, 'chessGames', id), data); }
  catch (e) { toast('Couldn\'t start an online game. Check your connection.', 'gold'); return null; }
  const seats = store.get(SEATS_KEY, {}); seats[id] = color; store.set(SEATS_KEY, seats);
  store.set(LAST_ONLINE, { id, n: '' });
  enterOnline(id, color, data);
  if (!quiet) shareLink(true);
  return id;
}
export async function openChessLink(id) {
  styles();
  if (!/^[a-z0-9]{12,32}$/.test(id || '')) return;
  const F = await waitFs();
  if (!F) { toast('Couldn\'t open the game. Check your connection.', 'gold'); return; }
  let snap;
  try { snap = await F.getDoc(F.doc(F.db, 'chessGames', id)); } catch (e) { snap = null; }
  if (!snap || !snap.exists()) { toast('That game wasn\'t found.', 'gold'); return; }
  const d = snap.data(), seats = store.get(SEATS_KEY, {});
  let seat = seats[id];
  if (!seat && !d.guest && !d.end) {   // the first to open the link: you play the other side
    seat = d.hc === 'w' ? 'b' : 'w';
    try { await F.updateDoc(F.doc(F.db, 'chessGames', id), { guest: { n: myName() }, t: F.serverTimestamp() }); }
    catch (e) { toast('Couldn\'t join the game. Check your connection.', 'gold'); return; }
    seats[id] = seat; store.set(SEATS_KEY, seats);
    d.guest = { n: myName() };
  }
  store.set(LAST_ONLINE, seat ? { id, n: (seat === d.hc ? d.guest?.n : d.host?.n) || '' } : null);
  enterOnline(id, seat || null, d);
  if (!seat) toast('This game already has two players. You\'re watching.', 'gold');
}
const waitFs = () => new Promise(res => { let n = 0; const t = setInterval(() => { if (fs() || ++n > 40) { clearInterval(t); res(fs()); } }, 150); });
function enterOnline(id, seat, data) {
  stopOnline();
  S.mode = 'online'; S.me = seat || 'w'; S.g = new Chess(); S.over = false; S.sel = null; S.busy = false; S.resigned = null;
  S.online = { id, data, seat, sent: 0 };
  for (const lan of data.moves || []) { try { S.g.move(lan); } catch (e) { break; } }
  S.flipped = S.me === 'b';
  buildScreen();
  if (!seat) S.busy = true;   // watching
  waitingCard();
  const F = fs();
  S.online.unsub = F.onSnapshot(F.doc(F.db, 'chessGames', id), snap => {
    if (!S.online || S.online.id !== id || !snap.exists()) return;
    onRemote(snap.data());
  }, err => { console.warn('chess game:', err); toast('Lost touch with the game. Check your connection.', 'gold'); });
}
function stopOnline() { try { S.online?.unsub?.(); } catch (e) {} S.online = null; }
function waitingCard() {
  const d = S.online?.data;
  if (!d || d.guest || !S.online.seat) { closeCard('ch-wait-card'); return; }
  if ($('ch-wait-card')) return;
  card('<div class="ch-wait"><i style="--i:0"></i><i style="--i:1"></i><i style="--i:2"></i></div>'
    + '<p class="h" style="font-size:24px">Waiting for your friend</p><p class="s">Send them this link. The game starts when they open it. You play ' + (S.me === 'w' ? 'White' : 'Black') + '.</p>'
    + '<div class="ch-link"><span>' + esc(linkFor(S.online.id).replace(/^https?:\/\//, '')) + '</span><button type="button" onclick="_chess.copyLink()">Copy</button></div>'
    + '<button type="button" class="one" onclick="_chess.shareLink()">Share the link</button>', 'ch-wait-card');
}
function onRemote(d) {
  const prev = S.online.data || {};
  S.online.data = d;
  if (!prev.guest && d.guest && S.online.seat) { toast((d.guest.n || 'Your friend') + ' joined. Let\'s play!'); buzz('success'); store.set(LAST_ONLINE, { id: S.online.id, n: d.guest.n || '' }); }
  waitingCard();
  // moves we haven't seen yet: play them (only ever one ahead, in practice)
  const have = S.g.history({ verbose: true }).map(m => m.lan), theirs = d.moves || [];
  if (theirs.length > have.length && theirs.slice(0, have.length).every((m, i) => m === have[i])) {
    for (const lan of theirs.slice(have.length)) { const [from, to, promotion] = [lan.slice(0, 2), lan.slice(2, 4), lan[4]]; play({ from, to, promotion }, true); }
  } else if (theirs.length < have.length || !theirs.every((m, i) => m === have[i])) {
    S.g = new Chess(); for (const lan of theirs) { try { S.g.move(lan); } catch (e) { break; } }   // out of step: the game's own copy wins
    sync(null); renderChrome();
  }
  // a draw offered to you
  if (d.draw && d.draw !== S.me && S.online.seat && !d.end && !$('ch-draw')) {
    const c = document.createElement('div'); c.className = 'ch-mini'; c.id = 'ch-draw';
    c.innerHTML = '<span>' + esc(nameOf(d.draw)) + ' offers a draw</span><button type="button" onclick="_chess.drawReply(false)">No</button><button type="button" class="p" onclick="_chess.drawReply(true)">Accept</button>';
    $('ch-main').appendChild(c); buzz('tap');
  } else if (!d.draw) $('ch-draw')?.remove();
  if (d.end && !prev.end) checkEnd();
  if (d.next && !prev.next && S.online.seat) {   // a rematch: go to the new game
    const next = d.next;
    toast('New game!'); setTimeout(() => openChessLink(next), 600);
  }
  renderChrome();
}
async function sendMove(m) {
  const F = fs(), o = S.online; if (!F || !o) return;
  try { await F.updateDoc(F.doc(F.db, 'chessGames', o.id), { moves: S.g.history({ verbose: true }).map(x => x.lan), draw: '', t: F.serverTimestamp() }); }
  catch (e) { toast('Your move didn\'t send. Check your connection.', 'gold'); }
}
async function patch(fields) {
  const F = fs(), o = S.online; if (!F || !o) return;
  try { await F.updateDoc(F.doc(F.db, 'chessGames', o.id), { ...fields, t: F.serverTimestamp() }); } catch (e) { toast('That didn\'t send. Check your connection.', 'gold'); }
}
async function shareLink(first) {
  const id = S.online?.id; if (!id) return;
  const url = linkFor(id), text = 'Let\'s play chess tonight. Tap to join my game:';
  try {
    if (navigator.share) { await navigator.share({ title: 'Chess on Nittel Nacht', text, url }); return; }
  } catch (e) { return; }   // closed the share sheet
  if (!first) copyLink();
}
function copyLink() {
  const url = linkFor(S.online?.id || '');
  (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => toast('Link copied')).catch(() => prompt('Copy this link', url));
}

// ── Buttons ──────────────────────────────────────────────────────────────────
function closeGame() {
  const el = $('ch-screen'); if (!el) return;
  S.aiId++; saveLocal(); stopOnline();
  document.removeEventListener('keydown', onKey); window.removeEventListener('resize', fit);
  el.classList.add('out'); setTimeout(() => el.remove(), 250);
}
function onKey(e) {
  if (e.key !== 'Escape') return;
  if ($('ch-menu')) return $('ch-menu').remove();
  if ($('ch-promo')) { $('ch-promo').remove(); $('ch-promo-shade')?.remove(); return; }
  closeGame();
}
function confirmCard(h, s, yes, on) {
  card('<p class="h" style="font-size:24px">' + h + '</p><p class="s">' + s + '</p><div class="row"><button type="button" onclick="_chess.closeCard()">Cancel</button><button type="button" class="p" id="ch-yes">' + yes + '</button></div>');
  $('ch-yes').onclick = () => { closeCard(); on(); };
}
window._chess = {
  close: closeGame,
  closeCard: () => closeCard(),
  menu() {
    if ($('ch-menu')) return $('ch-menu').remove();
    const m = document.createElement('div'); m.className = 'ch-menu'; m.id = 'ch-menu';
    const it = (ic, t, on) => '<button type="button" onclick="document.getElementById(\'ch-menu\').remove();' + on + '">' + ic + t + '</button>';
    m.innerHTML = it(soundOn() ? ICON.sound : ICON.mute, soundOn() ? 'Sound on' : 'Sound off', '_chess.sound()')
      + (S.mode === 'online' ? '' : it(ICON.flip, 'Turn the board', '_chess.flip()'))
      + '<hr>' + it(ICON.cpu, 'Play the computer', "_chess.switchTo('cpu')") + it(ICON.link, 'Invite a friend', "_chess.switchTo('online')") + it(ICON.two, 'Two players, one phone', "_chess.switchTo('two')");
    $('ch-screen').appendChild(m);
    setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!m.contains(e.target)) { m.remove(); } document.removeEventListener('pointerdown', off, true); }, true), 0);
  },
  sound() { store.set('chitas_chess_sound', !soundOn()); toast(soundOn() ? 'Sound on' : 'Sound off'); click('move'); },
  flip() { S.flipped = !S.flipped; drawSquares(); for (const [el, v] of S.els) place(el, v.sq); marks(); renderChrome(); saveLocal(); buzz('select'); },
  undo() {
    if (S.mode === 'online' || S.busy) return;
    S.aiId++;
    S.g.undo();
    if (S.mode === 'cpu' && S.g.turn() !== S.me) S.g.undo();   // take back the computer's answer too
    S.over = false; S.sel = null; closeCard();
    for (const el of S.els.keys()) el.classList.remove('fall', 'win');
    sync(null); renderChrome(); saveLocal(); buzz('select');
  },
  async hint() {
    if (S.mode !== 'cpu' || S.busy || S.over) return;
    S.busy = true; renderChrome();
    const mv = await think(S.g.fen(), 'medium');
    S.busy = false; renderChrome();
    if (!mv) return;
    S.sel = mv.from; marks();
    trail(mv.from, mv.to, true);
    buzz('select');
  },
  resign() {
    if (S.over) return;
    const who = S.mode === 'two' ? S.g.turn() : S.me;
    confirmCard('Resign?', S.mode === 'two' ? (who === 'w' ? 'White' : 'Black') + ' gives up this game.' : 'You\'ll lose this game.', 'Resign', () => {
      if (S.mode === 'online') patch({ end: 'r' + who });
      else { S.resigned = who; checkEnd(); S.resigned = null; }
    });
  },
  again() {
    const go = () => { closeCard(); startGame({ mode: S.mode, level: S.level, me: S.mode === 'cpu' ? (S.me === 'w' ? 'b' : 'w') : 'w' }); };
    if (S.over || !S.g.history().length) go(); else confirmCard('Start a new game?', 'This game will end.', 'New game', go);
  },
  switchTo(mode) {
    const go = () => {
      if (mode === 'cpu') { closeGame(); setTimeout(() => { openNittel(); window._ng.page(1); }, 260); }
      else if (mode === 'online') { closeGame(); setTimeout(() => invite(), 260); }
      else startGame({ mode: 'two' });
    };
    if (S.over || !S.g.history().length || S.mode === 'online') go(); else confirmCard('Leave this game?', 'It will be kept: Continue your game, from the Nittel Nacht card.', 'Leave', go);
  },
  shareLink: () => shareLink(),
  copyLink,
  offerDraw() { if (S.mode === 'online' && !S.over) { patch({ draw: S.me }); toast('Draw offered'); } },
  drawReply(yes) { $('ch-draw')?.remove(); patch(yes ? { end: 'd', draw: '' } : { draw: '' }); },
  async rematch() {
    if (S.mode !== 'online') return window._chess.again();
    if (S.online?.data?.next) return openChessLink(S.online.data.next);   // they asked first: join theirs
    const old = S.online?.id, mine = S.me === 'w' ? 'b' : 'w';   // switch sides
    const id = await invite(mine, true);
    if (id && old) { const F = fs(); try { await F.updateDoc(F.doc(F.db, 'chessGames', old), { next: id, t: F.serverTimestamp() }); } catch (e) {} }
  },
};
window.openNittel = openNittel;
window.openChessLink = openChessLink;
