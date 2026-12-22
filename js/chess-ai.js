// The computer's side in Nittel Nacht chess (js/nittel-chess.js).
// Runs in a Web Worker, so the board stays smooth while it thinks.
// Asked { fen, level } ('easy' | 'medium' | 'hard'), it answers with a move
// { from, to, promotion }.
//
// How it chooses: it looks a few moves ahead (alpha-beta search), scoring each
// position by the pieces on the board and where they stand (a piece in the
// centre is worth a little more than one in the corner). At the end of its
// look-ahead it keeps following captures, so it doesn't stop in the middle of
// a trade. Easy looks one move ahead and sometimes picks a merely decent move;
// Hard looks up to four moves ahead.
import { Chess } from './vendor/chess.js';

const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
// Where each piece likes to stand, from White's side (a8 first, h1 last).
// Black reads the same tables upside down.
const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
  // the king late in the game: come to the centre
  ke: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
       -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
};
const MATE = 100000;

// The position's score for the side to move (positive: good for them)
function evaluate(g) {
  const b = g.board();
  let s = 0, heavy = 0;
  for (const row of b) for (const p of row) if (p && p.type !== 'p' && p.type !== 'k') heavy += VAL[p.type];
  const endgame = heavy <= 1600;
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = b[r][f]; if (!p) continue;
    const i = p.color === 'w' ? r * 8 + f : (7 - r) * 8 + f;
    const t = p.type === 'k' && endgame ? 'ke' : p.type;
    const v = VAL[p.type] + PST[t][i];
    s += p.color === 'w' ? v : -v;
  }
  return g.turn() === 'w' ? s : -s;
}

// Captures first, the biggest prize taken by the smallest piece
const order = ms => ms.sort((a, b) => score(b) - score(a));
const score = m => (m.captured ? 10 * VAL[m.captured] - VAL[m.piece] + 1000 : 0) + (m.promotion ? 800 : 0);

let nodes = 0, deadline = 0, stop = false;
function quiesce(g, alpha, beta, depth) {
  const stand = evaluate(g);
  if (stand >= beta) return beta;
  if (alpha < stand) alpha = stand;
  if (depth <= 0) return alpha;
  const caps = order(g.moves({ verbose: true }).filter(m => m.captured || m.promotion));
  for (const m of caps) {
    g.move(m); const v = -quiesce(g, -beta, -alpha, depth - 1); g.undo();
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}
function search(g, depth, alpha, beta, ply) {
  if ((++nodes & 255) === 0 && Date.now() > deadline) stop = true;
  if (stop) return 0;
  const ms = g.moves({ verbose: true });
  if (!ms.length) return g.inCheck() ? -MATE + ply : 0;   // mated (sooner is worse), or stalemate
  if (g.isDraw()) return 0;
  if (depth <= 0) return quiesce(g, alpha, beta, 4);
  order(ms);
  for (const m of ms) {
    g.move(m); const v = -search(g, depth - 1, -beta, -alpha, ply + 1); g.undo();
    if (stop) return 0;
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

const LEVELS = {
  easy:   { depth: 1, ms: 400,  noise: 120, slip: 0.25 },
  medium: { depth: 2, ms: 900,  noise: 25,  slip: 0 },
  hard:   { depth: 4, ms: 1600, noise: 0,   slip: 0 },
};

function bestMove(fen, level) {
  const L = LEVELS[level] || LEVELS.medium;
  const g = new Chess(fen);
  const ms = order(g.moves({ verbose: true }));
  if (!ms.length) return null;
  if (Math.random() < L.slip) {   // Easy, now and then: any move that doesn't simply give a piece away
    const ok = ms.filter(m => { g.move(m); const bad = g.moves({ verbose: true }).some(r => r.captured && r.to === m.to && VAL[m.piece] > VAL[r.piece]); g.undo(); return !bad; });
    const pick = (ok.length ? ok : ms)[Math.floor(Math.random() * (ok.length || ms.length))];
    return { from: pick.from, to: pick.to, promotion: pick.promotion };
  }
  nodes = 0; stop = false; deadline = Date.now() + L.ms;
  let best = ms[0], scored = ms.map(m => ({ m, v: 0 }));
  // Look one move further each round, while there's time; keep the last full round
  for (let d = 1; d <= L.depth; d++) {
    const round = [];
    for (const { m } of scored) {
      g.move(m); const v = -search(g, d - 1, -MATE, MATE, 1); g.undo();
      if (stop) break;
      round.push({ m, v: v + (L.noise ? (Math.random() - 0.5) * L.noise : 0) });
    }
    if (stop && d > 1) break;
    round.sort((a, b) => b.v - a.v);
    scored = round.concat(scored.filter(s => !round.some(r => r.m === s.m)));
    best = scored[0].m;
    if (scored[0].v > MATE - 100) break;   // a mate found: play it
  }
  return { from: best.from, to: best.to, promotion: best.promotion };
}

self.onmessage = e => {
  const { id, fen, level } = e.data || {};
  let move = null;
  try { move = bestMove(fen, level); } catch (err) {}
  self.postMessage({ id, move });
};
