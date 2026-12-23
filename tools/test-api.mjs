import { readFileSync, readdirSync } from 'node:fs';
/**
 * End-to-end tests of api/quiz.js, api/tanya-enhance.js and api/delete-account.js with pretend
 * Sefaria, Claude and Firebase (no internet or API keys needed). Checks
 * sign-in, the quote check, verbatim Tanya text, saving results so they're
 * shared, admin-only regenerate, and the daily limits.
 * Run:  cd tools && npm run test:api
 */
import { mock } from 'node:test';
import { createServer } from 'node:http';

// ── Pretend Firebase: an in-memory Firestore and "token-<uid>" sign-in ──────
const store = new Map();
const deletedAuth = [];
const docRef = (col, id) => ({
  async get() { const k = col + '/' + id; return { exists: store.has(k), data: () => store.get(k) }; },
  async set(v) { store.set(col + '/' + id, v); },
  async create(v) { const k = col + '/' + id; if (store.has(k)) throw new Error('ALREADY_EXISTS'); store.set(k, v); },
  async delete() { store.delete(col + '/' + id); },
  async update(v) { const k = col + '/' + id; store.set(k, { ...(store.get(k) || {}), ...v }); },
});
let autoId = 0;
// A collection, as much of it as the routes use: doc, select, where ==, count, get
const query = (col, filters = [], order = null, max = Infinity) => {
  const docs = () => [...store].filter(([k, v]) => k.startsWith(col + '/') && filters.every(([f, val]) => v?.[f] === val))
    .map(([k, v]) => ({ id: k.slice(col.length + 1), data: () => v, get: f => v?.[f] }))
    .sort((a, b) => order ? (order[1] === 'desc' ? -1 : 1) * String(a.get(order[0])).localeCompare(String(b.get(order[0]))) : 0)
    .slice(0, max);
  return {
    doc: id => docRef(col, id),
    add: async v => { const r = docRef(col, 'auto' + (++autoId)); await r.set(v); return r; },
    orderBy: (f, dir = 'asc') => query(col, filters, [f, dir], max),
    limit: n => query(col, filters, order, n),
    select: () => query(col, filters, order, max),
    where: (f, op, val) => query(col, [...filters, [f, val]], order, max),
    count: () => ({ get: async () => ({ data: () => ({ count: docs().length }) }) }),
    get: async () => { const d = docs(); return { docs: d, size: d.length }; },
  };
};
mock.module('../api/_lib/firebase.js', { namedExports: {
  signupDates: async () => ['2026-10-20T10:00:00Z'],
  getDb: () => ({
    collection: col => query(col),
    runTransaction: fn => fn({ get: r => r.get(), set: (r, v) => r.set(v) }),
  }),
  verifyUser: async req => (req.headers.authorization || '').match(/^Bearer token-(\w+)$/)?.[1] || null,
  verifyUserToken: async req => { const u = (req.headers.authorization || '').match(/^Bearer token-(\w+)$/)?.[1]; return u ? { uid: u, email: u + '@example.com' } : null; },
  isAdmin: who => who?.uid === 'admin',
  deleteAuthUser: async uid => { deletedAuth.push(uid); },
}});

// ── Written Tanya guides: none at first; a test below adds one ───────────────
const written = {};
mock.module('../api/_lib/tanya-written-data.js', { namedExports: { WRITTEN: written } });

// ── Pretend Vercel background work: collect it so tests can wait for it ──────
const background = [];
mock.module('@vercel/functions', { namedExports: { waitUntil: p => background.push(p) } });
const finishBackground = () => Promise.allSettled(background.splice(0));

// ── Pretend Claude: answers with 5 questions, one with a made-up quote ──────
let claudeCalls = 0;
let fakeChLine = { line: 'Yaakov, now 147, asks Yosef to bury him in Canaan, and Yosef swears. Then Yaakov falls ill, and Yosef brings his two sons to him.' };
const fakeQuiz = { questions: [
  { question: 'What did G-d plant?', options: ['A garden in Eden', 'A vineyard', 'A forest', 'Wheat'], correctIndex: 0, explanation: 'The verse says He planted a garden.', quote: 'planted a garden in Eden' },
  { question: 'Where did the river go out from?', options: ['Eden', 'Egypt', 'Sinai', 'Canaan'], correctIndex: 0, explanation: 'It went out of Eden.', quote: 'a river went out of Eden' },
  { question: 'What was man formed from?', options: ['Dust of the ground', 'Clay from a river', 'Sand of the sea', 'Ash from a fire'], correctIndex: 0, explanation: 'Dust.', quote: 'dust of the ground' },
  { question: 'What did Rashi say?', options: ['Something invented', 'b', 'c', 'd'], correctIndex: 0, explanation: 'x', quote: 'this sentence is not in the passage at all' },
  { question: 'Who was put in the garden?', options: ['The man', 'An angel', 'Noach', 'Moshe'], correctIndex: 0, explanation: 'He put the man there.', quote: 'there He put the man' },
]};
const claude = createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    claudeCalls++;
    claude.lastRequest = JSON.parse(body);
    const sys = claude.lastRequest.system;
    const answer = JSON.stringify(sys.includes('one-line guide that opens') ? fakeChLine : sys.includes('PIECES') ? (tanyaAnswers.shift() || fakeSplits) : sys.includes('LINING UP') ? fakeParas : fakeQuiz);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
      content: [{ type: 'text', text: answer }],
      stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 },
    }));
  });
}).listen(0);
process.env.ANTHROPIC_BASE_URL = 'http://localhost:' + claude.address().port;
process.env.ANTHROPIC_API_KEY = 'test-key';

const tanyaAnswers = [];   // queued answers for particular tests (then fakeSplits)
// Pretend Claude for the Rambam's paragraphs: one start that's in the Hebrew, one that isn't
const fakeParas = { halachot: [{ index: 1, starts: ['כיצד', 'מילים שאינן כאן'] }],
  about: 'Oaths, and a short halacha.', heads: [{ index: 1, heading: 'Oaths' }, { index: 9, heading: 'no such halacha' }],
  notes: [{ index: 1, text: 'The rule, in plain words.', term: 'Sh\'vuat hesset: a lighter oath.' }, { index: 7, text: 'not a real halacha', term: '' }],
  takeaways: ['One rule to keep.', '', 'Another rule.', 'A third.', 'A fourth.', 'A fifth is one too many.'] };
// Pretend Claude for Tanya: a good split (typed without vowels, with a heading),
// a made-up start, a recap and a summary
const fakeSplits = { chapterIntro: 'should be dropped mid-chapter', recap: 'So far: every Jew has two souls.', summary: 'The Alter Rebbe continues explaining the two souls.', segments: [
  { index: 1, title: 'Two souls', bridge: 'Two souls', splits: [{ he: 'נפש אחת היא', en: 'One soul comes', title: '', bridge: 'The first soul' }, { he: 'מילים שלא קיימות', en: 'The second soul', title: 'never shown', bridge: 'never shown' }] },
  { index: 2, title: 'The second', bridge: '', splits: [] },
]};

// ── Pretend Sefaria ──────────────────────────────────────────────────────────
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (!u.includes('sefaria.org')) return realFetch(url, opts);
  if (u.includes('/api/calendars')) {
    // Tanya Yomi: chapter 1 from verse 2 every day except the 3rd day, which is chapter 2
    // …and today is always chapter 1 from verse 2 to its end (tomorrow starts chapter 2)
    const [, y, m, d] = u.match(/year=(\d+)&month=(\d+)&day=(\d+)/).map(Number);
    const iso = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    const now = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
    const tmrw = new Date(now + 'T12:00:00Z'); tmrw.setUTCDate(tmrw.getUTCDate() + 1);
    const day = d;
    const url = iso === now ? 'Tanya,_Part_I;_Likkutei_Amarim.1.2' : iso === tmrw.toISOString().slice(0, 10) ? 'Tanya,_Part_I;_Likkutei_Amarim.2.1' : day % 3 === 0 ? 'Tanya,_Part_I;_Likkutei_Amarim.2.1' : 'Tanya,_Part_I;_Likkutei_Amarim.1.' + (day % 3 === 1 ? 2 : 3);
    return new Response(JSON.stringify({ calendar_items: [{ title: { en: 'Tanya Yomi' }, url }] }), { headers: { 'content-type': 'application/json' } });
  }
  if (u.includes('Mishneh%20Torah%2C%20Test')) return new Response(JSON.stringify(u.includes('/api/v3/') ? { versions: [{ language: 'en', text: [
    'A rule about oaths.<br>What is implied? A case.<br>And a last word.<sup class="footnote-marker">1</sup><i class="footnote">a <i>translator\'s</i> note</i>',
    'A short halacha.'] }] } : { he: ['כְּלָל בִּשְׁבוּעוֹת. כֵּיצַד? מַעֲשֶׂה. סוֹף דָּבָר.', 'הֲלָכָה קְצָרָה.'] }), { headers: { 'content-type': 'application/json' } });
  if (u.includes('/api/texts/Tanya')) return new Response(JSON.stringify({
    he: ['ראשון', 'וְהִנֵּה בְּכָל נֶפֶשׁ יִשְׂרָאֵל יֵשׁ שְׁתֵּי נְפָשׁוֹת. נֶפֶשׁ אַחַת הִיא מִצַּד הַקְּלִיפָּה. ונפש השנית היא חלק אלוק ממעל ממש.', '<small>הגהה<br>הערה</small>'],
    text: ['First', 'Every Jew has two souls.<sup class="footnote-marker">1</sup><i class="footnote"> See ch. <i>2</i>.</i> One soul comes from the kelipah. The second soul is truly a part of G-d above.', '<small>NOTE: a gloss</small>'],
  }), { headers: { 'content-type': 'application/json' } });
  const text = u.includes('Rashi')
    ? ['<b>a garden</b> Rashi explains<sup class="footnote-marker">1</sup><i class="footnote">a note</i> the garden.']
    : ['And the Lord God formed man of dust of the ground.', 'And the Lord God planted a garden in Eden from the east, and there He put the man whom He had formed.', 'And a river went out of Eden to water the garden.'];
  return new Response(JSON.stringify({ versions: [{ language: 'en', text }] }), { headers: { 'content-type': 'application/json' } });
};

const { default: handler } = await import('../api/quiz.js');
const { default: tanyaHandler } = await import('../api/tanya-enhance.js');
const { tanyaPortion } = await import('../api/_lib/tanya-portion.js');
const fakeRes = () => { const r = { headers: {}, setHeader(k, v) { r.headers[k.toLowerCase()] = v; }, status(s) { r.code = s; return r; }, json(j) { r.body = j; return r; } }; return r; };
// Saving days ahead for offline (index.html _saveAhead): the request carries this header
const AHEAD = { 'x-chitas-ahead': '1' };
async function call(body, token = 'token-u1', method = 'POST') {
  const res = fakeRes();
  await handler({ method, body, headers: token ? { authorization: 'Bearer ' + token } : {} }, res);
  return { status: res.code, json: res.body };
}
async function tanya(query, token = 'token-u1') {
  const res = fakeRes();
  await tanyaHandler({ method: 'GET', query, headers: token ? { authorization: 'Bearer ' + token } : {} }, res);
  return { status: res.code, json: res.body };
}

let failed = 0;
function check(name, actual, expected) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) console.log('  ✓', name);
  else { failed++; console.log('  ✗', name, '\n      expected:', expected, '\n      got:     ', actual); }
}

console.log('Quiz API:');
const BODY = { section: 'chumash', level: 'quick', refs: ['Genesis 2:4-2:19'] };
check('not signed in → 401', (await call(BODY, null)).status, 401);
check('bad ref → 400 (and no AI call)', [(await call({ ...BODY, refs: ['hello'] })).status, claudeCalls], [400, 0]);

const first = await call(BODY);
check('signed in → 200', first.status, 200);
check('the question with a made-up quote was dropped; quick review = 4', first.json.questions.length, 4);
check('no dropped question slipped through', first.json.questions.some(q => q.q === 'What did Rashi say?'), false);
check('every "answer" points at the right option', first.json.questions.map(q => q.options[q.answer]),
  ['A garden in Eden', 'Eden', 'Dust of the ground', 'The man']);
check('Claude got the verses AND Rashi (footnotes stripped)', [claude.lastRequest.messages[0].content.includes('planted a garden'), claude.lastRequest.messages[0].content.includes('Rashi explains the garden')], [true, true]);
check('uses Opus 5.5 with structured output', [claude.lastRequest.model, claude.lastRequest.output_config?.format?.type], ['claude-opus-5-5', 'json_schema']);

const second = await call(BODY, 'token-u2');
check('second person, same passage → saved quiz, no new AI call', [second.status, second.json.cached, claudeCalls], [200, true, 1]);

// Daily limit: 20 new quizzes per person
for (let i = 1; i <= 19; i++) await call({ ...BODY, refs: ['Genesis 2:' + (i + 4) + '-2:19'] });
check('21st new quiz in a day → 429', (await call({ ...BODY, refs: ['Genesis 3:1-3:21'] })).status, 429);
check('…but saved quizzes still work', (await call(BODY)).status, 200);
const callsBefore = claudeCalls;
const shared = await call({ ...BODY, shared: true }, null);
check('a shared review, no account: the saved questions', [shared.status, shared.json.questions?.length, shared.json.shared], [200, 4, true]);
const notSaved = await call({ ...BODY, refs: ['Genesis 4:1-4:26'], shared: true }, null);
check('a shared review never makes a quiz: not saved → 404, no AI call', [notSaved.status, claudeCalls - callsBefore], [404, 0]);
// A quiz written ahead by the guide batch (data/quizzes/): served first, with no AI call and no daily limit
{
  const { writeFileSync, rmSync } = await import('node:fs');
  const { writtenQuizId, WRITTEN_QUIZ_DIR } = await import('../api/_lib/quiz-written.js');
  const W = { ...BODY, refs: ['Genesis 5:1-5:32'] }, key = 'chumash|Genesis 5:1-5:32|quick';
  const qs = [1, 2, 3, 4].map(i => ({ q: 'Written question ' + i, options: ['a', 'b', 'c', 'd'], answer: 1, explanation: 'x', quote: 'y' }));
  const file = new URL(writtenQuizId(key) + '.json', WRITTEN_QUIZ_DIR);
  writeFileSync(file, JSON.stringify({ key, questions: qs }));
  try {
    const before = claudeCalls;
    const got = await call(W);   // u1 is past the day's limit by now
    check('a quiz written ahead: served, even past the daily limit, no AI call', [got.status, got.json.questions?.[0]?.q, claudeCalls - before], [200, 'Written question 1', 0]);
    const sh = await call({ ...W, shared: true }, null);
    check('…and to a friend\'s shared review, with no account', [sh.status, sh.json.questions?.length], [200, 4]);
    check('…but only for its own key', (await call({ ...W, level: 'deep', shared: true }, null)).status, 404);
    const link = await call({ makeShare: { s: 'chumash', l: 'quick', p: { refs: W.refs }, r: 4, n: 4, d: '2026-12-11' } }, null);
    const opened = await call({ shareId: link.json.id }, null);
    check('…and to a short link made from it', [link.status, opened.status, opened.json.questions?.[0]?.q], [200, 200, 'Written question 1']);
  } finally { rmSync(file, { force: true }); }
}
check('a shared review with a bad passage → 400', (await call({ ...BODY, refs: ['nope'], shared: true }, null)).status, 400);
const mk = await call({ makeShare: { s: 'chumash', l: 'quick', p: { refs: ['Genesis 2:4-2:19'] }, r: 3, n: 4, d: '2026-11-24', t: 'Made-up words' } }, null);
check('a short link: an 8-letter code, the same for the same result', [mk.status, /^[0-9A-Za-z]{8}$/.test(mk.json.id || ''),
  (await call({ makeShare: { s: 'chumash', l: 'quick', p: { refs: ['Genesis 2:4-2:19'] }, r: 3, n: 4, d: '2026-11-24' } }, null)).json.id === mk.json.id], [200, true, true]);
const rd = await call({ shareId: mk.json.id }, null);
check('…opened: what it is about (named by the server, not the phone), and the saved questions', [rd.status, rd.json.share?.r, rd.json.share?.t, rd.json.questions?.length], [200, 3, 'Bereishis 2:4–2:19', 4]);
check('each time a friend opens it is counted (a number only)', store.get('share_links/' + mk.json.id)?.opens, 1);
check('a short link that doesn\'t exist → 404; a bad one → 400', [(await call({ shareId: 'ZZZZZZZZ' }, null)).status, (await call({ shareId: 'x' }, null)).status], [404, 400]);
check('a short link for a bad passage is refused', (await call({ makeShare: { s: 'chumash', l: 'quick', p: { refs: ['nope'] }, r: 1, n: 4, d: '2026-11-24' } }, null)).status, 400);
check('nothing personal is kept with a short link', Object.keys([...store].find(([k]) => k.startsWith('share_links/'))[1]).sort(), ['createdAt', 'd', 'k', 'l', 'n', 'opens', 'p', 'r', 's']);
const named = await call({ makeShare: { s: 'chumash', l: 'quick', p: { refs: ['Genesis 2:4-2:19'] }, r: 3, n: 4, d: '2026-11-24', nm: 'Mendy Cohen' } }, null);
const odd = await call({ makeShare: { s: 'chumash', l: 'quick', p: { refs: ['Genesis 2:4-2:19'] }, r: 2, n: 4, d: '2026-11-24', nm: '<b>http://x.co</b>' } }, null);
check('a first name, if shown: the first word only, letters only', [(await call({ shareId: named.json.id }, null)).json.share?.nm, (await call({ shareId: odd.json.id }, null)).json.share?.nm, named.json.id !== mk.json.id], ['Mendy', undefined, true]);
const { cleanName } = await import('../api/quiz.js');
check('names in any alphabet; nothing else', ['מנחם', "D'Arcy", 'Mary-Ann', '1234', 'a.b', ''].map(cleanName), ['מנחם', "D'Arcy", 'Mary-Ann', '', '', '']);
const get = async query => { const res = { headers: {}, status(c) { res.code = c; return res; }, setHeader(k, v) { res.headers[k] = v; }, send(b) { res.body = b; return res; }, json(j) { res.body = j; return res; } }; await handler({ method: 'GET', query, headers: { host: 'chitas.vercel.app' } }, res); return res; };
const pic = await get({ img: mk.json.id });
check('the link preview picture: a PNG drawn by the server, 1200 wide', [pic.code, pic.headers?.['Content-Type'], Buffer.isBuffer(pic.body) && pic.body.readUInt32BE(16)], [200, 'image/png', 1200]);
const pg = await get({ page: mk.json.id });
const pgN = await (async () => { const res = { headers: {}, status(c) { res.code = c; return res; }, setHeader(k, v) { res.headers[k] = v; }, send(b) { res.body = b; return res; } }; await handler({ method: 'GET', query: { page: named.json.id }, headers: { host: 'chitas.vercel.app' } }, res); return res; })();
check('the preview speaks as the sharer, name or not ("I got…"); the name is for the friend\'s page', [/I got 3 of 4 on the Chumash review\. Can you beat it\?/.test(pgN.body), pgN.body.includes('Mendy')], [true, false]);
const dayMk = await call({ makeShare: { day: true, d: '2026-11-25', st: 9, nm: 'Mendy' } }, null);
const dayRd = await call({ shareId: dayMk.json.id }, null);
check('a finished day: a short link, read back with the streak and name, no questions needed', [dayMk.status, dayRd.status, dayRd.json.share?.kind, dayRd.json.share?.st, dayRd.json.share?.nm], [200, 200, 'day', 9, 'Mendy']);
const dayPg = await (async () => { const res = { headers: {}, status(c) { res.code = c; return res; }, setHeader(k, v) { res.headers[k] = v; }, send(b) { res.body = b; return res; } }; await handler({ method: 'GET', query: { page: dayMk.json.id }, headers: { host: 'chitas.vercel.app' } }, res); return res; })();
const dayPic = await (async () => { const res = { headers: {}, status(c) { res.code = c; return res; }, setHeader(k, v) { res.headers[k] = v; }, send(b) { res.body = b; return res; } }; await handler({ method: 'GET', query: { img: dayMk.json.id }, headers: { host: 'chitas.vercel.app' } }, res); return res; })();
check('…its preview: "I learned all of today\'s Chitas · 9 days in a row", and the day card', [/I learned all of today&#39;s Chitas · 9 days in a row/.test(dayPg.body), dayPic.code, dayPic.headers['Content-Type']], [true, 200, 'image/png']);
check('a day with a bad streak is refused', (await call({ makeShare: { day: true, d: '2026-11-25', st: -3 } }, null)).status, 400);
check('the link page: preview tags, the picture, then on to the app', [pg.code, /og:image" content="https:\/\/chitas\.vercel\.app\/api\/quiz\?img=/.test(pg.body), /I got 3 of 4 on the Chumash review\. Can you beat it\?/.test(pg.body), pg.body.includes('/?r=' + mk.json.id), pg.body.includes('Made-up')], [200, true, true, true, false]);

// An invite to a game of chess: chitas.vercel.app/c/<id>
store.set('chessGames/abcdefghjkmnpq23', { hc: 'w', host: { n: 'Mendy <b>' }, guest: null, end: '', moves: [] });
const chPg = await get({ chess: 'abcdefghjkmnpq23' }), chPic = await get({ chessimg: 'abcdefghjkmnpq23' }), chBad = await get({ chess: '../x' });
check('a chess invite: "Mendy invited you…", no side named, the picture, then on to the game', [chPg.code, /Mendy invited you to a game of chess/.test(chPg.body), /Black|White/.test(chPg.body), chPg.body.includes('/api/quiz?chessimg=abcdefghjkmnpq23'), chPg.body.includes('/?chess=abcdefghjkmnpq23'), chPg.body.includes('<b>')], [200, true, false, true, true, false]);
check('…its picture is drawn', [chPic.code, chPic.headers?.['Content-Type'], Buffer.isBuffer(chPic.body) && chPic.body.readUInt32BE(16)], [200, 'image/png', 1200]);
check('…a bad or unknown game still gets a page, with no name', [chBad.code, /You&#39;re invited to a game of chess/.test(chBad.body), chBad.body.includes('?chess=')], [200, true, false]);
await (await import('node:fs/promises')).writeFile('/tmp/chess-card.png', chPic.body).catch(() => {});

console.log('Tanya enhance:');
// Today on the (pretend) schedule: chapter 1 from verse 2 to its end
const todayNY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const P = await tanyaPortion(todayNY);
check('portion coordinates match the app (ends before tomorrow\'s start / runs to chapter end)',
  [await tanyaPortion('2031-03-01'), await tanyaPortion('2031-03-02'), P],
  [{ chapterSlug: 'Tanya,_Part_I;_Likkutei_Amarim.1', startVerse: 2, endVerse: 2 }, { chapterSlug: 'Tanya,_Part_I;_Likkutei_Amarim.1', startVerse: 3, endVerse: null },
   { chapterSlug: 'Tanya,_Part_I;_Likkutei_Amarim.1', startVerse: 2, endVerse: null }]);
const T = { date: todayNY };
check('bad date → 400', (await tanya({ date: 'tomorrow' })).status, 400);
const calls0 = claudeCalls;
check('a date far from today is never prepared (no AI cost)', [(await tanya({ date: '2020-01-01' }, null)).status, claudeCalls - calls0], [403, 0]);

const { guideDocId } = await import('../api/_lib/tanya-guide.js');
const lockKey = 'tanya_locks/' + guideDocId(P.chapterSlug, P.startVerse, P.endVerse);
store.set(lockKey, { at: Date.now(), state: 'preparing' });
check('while someone else prepares it → 202, no second AI call', [(await tanya(T, null)).status, background.length, claudeCalls - calls0], [202, 0, 0]);
store.set(lockKey, { at: Date.now() - 600000, state: 'preparing' });   // a stale lock from a run that died is ignored

const tFirst = await tanya(T, null);
check('first person (signed out) → 202 at once, preparing in the background', [tFirst.status, tFirst.json.preparing, background.length], [202, true, 1]);
await finishBackground();
check('…one AI call, and the lock is released', [claudeCalls - calls0, store.has(lockKey)], [1, false]);
const t1 = await tanya(T, null);
check('asking again → the saved guide (no AI call), with the portion it is for', [t1.status, t1.json.source, t1.json.startVerse, claudeCalls - calls0], [200, 'cache', 2, 1]);
check('split at the real start only (vowels ignored); the made-up one is ignored', t1.json.blocks.map(b => b.en.replace(/\uE000\d+\uE001/g, '[n]')),
  ['Every Jew has two souls.[n]', 'One soul comes from the kelipah. The second soul is truly a part of G-d above.', 'a gloss']);
{
  // A guide made long ago is still served, for any date (no AI call)
  const far = '2020-01-01', fp = await tanyaPortion(far);
  store.set('tanya_enhanced/' + guideDocId(fp.chapterSlug, fp.startVerse, fp.endVerse), { blocks: [{ he: 'א', en: 'an old guide' }] });
  const old = await tanya({ date: far }, null);
  check('a guide made long ago is served for its old date (no AI call)', [old.status, old.json.source, old.json.blocks?.[0]?.en, claudeCalls - calls0], [200, 'cache', 'an old guide', 1]);
  store.delete('tanya_enhanced/' + guideDocId(fp.chapterSlug, fp.startVerse, fp.endVerse));
}
check('Hebrew is the exact original text', t1.json.blocks.slice(0, 2).map(b => b.he).join(' '),
  'וְהִנֵּה בְּכָל נֶפֶשׁ יִשְׂרָאֵל יֵשׁ שְׁתֵּי נְפָשׁוֹת. נֶפֶשׁ אַחַת הִיא מִצַּד הַקְּלִיפָּה. ונפש השנית היא חלק אלוק ממעל ממש.');
check('the Alter Rebbe\'s gloss (hagahah) is marked, without its label', [t1.json.blocks.map(b => b.isHagahah), t1.json.blocks[2].he], [[false, false, true], 'הערה']);
check('titles: on the segment; never for a cut that wasn\'t found, nor on the gloss', t1.json.blocks.map(b => b.title || ''), ['Two souls', '', '']);
check('bridges: on the segment and on the cut that was found; the guide says it has bridges', [t1.json.blocks.map(b => b.heading || ''), t1.json.flow], [['Two souls', 'The first soul', ''], 'bridges']);
check('translator\'s footnote kept as a note', t1.json.notes, ['See ch. 2.']);
check('mid-chapter: recap and summary, no chapter intro', [t1.json.recap, t1.json.summary, t1.json.intro], ['So far: every Jew has two souls.', 'The Alter Rebbe continues explaining the two souls.', '']);
check('the real cost of each guide is kept with it', t1.json.source === 'cache' && typeof store.get('tanya_enhanced/' + guideDocId(P.chapterSlug, P.startVerse, P.endVerse)).usage?.costUSD, 'number');
check('the AI read the text without footnote markers', claude.lastRequest.messages[0].content.includes('\uE000'), false);

// A failed run is not retried right away (a lasting problem can't keep costing money)
const tmrwDate = new Date(todayNY + 'T12:00:00Z'); tmrwDate.setUTCDate(tmrwDate.getUTCDate() + 1);
const tomorrowISO = tmrwDate.toISOString().slice(0, 10);
const realFetch2 = globalThis.fetch;
globalThis.fetch = async (u, o) => String(u).includes('/api/texts/') ? new Response('{}', { headers: { 'content-type': 'application/json' } }) : realFetch2(u, o);
const f1 = await tanya({ date: tomorrowISO }, null); await finishBackground();
const f2 = await tanya({ date: tomorrowISO }, null);
globalThis.fetch = realFetch2;
check('a failed run → the next ask says why (502), without trying again', [f1.status, f2.status, /failed/.test(f2.json.error), background.length], [202, 502, true, 0]);

// The AI numbered segments by the chapter (2, 3) instead of 1, 2 → still lined up
const byChapter = JSON.parse(JSON.stringify(fakeSplits)); byChapter.segments.forEach(x => { x.index += P.startVerse - 1; });
// …and a first answer with no cuts or headings → asked once more, the better one kept
tanyaAnswers.push({ ...fakeSplits, segments: [] }, byChapter);
const callsR = claudeCalls;
await tanya({ ...T, bust: '1' }, 'token-admin'); await finishBackground();
const r1 = await tanya(T, null);
check('poor first answer → asked once more; chapter-numbered segments still line up', [claudeCalls - callsR, r1.json.blocks.map(b => b.heading || '')], [2, ['Two souls', 'The first soul', '']]);

check('prepare again (bust) by a normal user → 403', (await tanya({ ...T, bust: '1' })).status, 403);
const callsB = claudeCalls;
const b1 = await tanya({ ...T, bust: '1' }, 'token-admin'); await finishBackground();
check('prepare again by an admin → prepared again', [b1.status, claudeCalls - callsB], [202, 1]);

// A guide written ahead (api/_lib/tanya-written-data.js) → used, no AI call
const { writtenKey } = await import('../api/_lib/tanya-written.js');
check('written guides are keyed by book, chapter and verses', [writtenKey('Tanya,_Part_IV;_Iggeret_HaKodesh.29', 1, 8), writtenKey(P.chapterSlug, P.startVerse, P.endVerse)],
  ['Iggeret HaKodesh 29|1|8', 'Likkutei Amarim 1|2|end']);
written[writtenKey(P.chapterSlug, P.startVerse, P.endVerse)] = { chapterIntro: '', recap: 'Written recap.', summary: 'Written summary.', segments: [
  { index: 1, heading: 'Two souls', splits: [{ he: 'נפש אחת היא', en: 'One soul comes', heading: 'The first soul' }, { he: 'ונפש השנית', en: 'The second soul', heading: '' }] },
  { index: 2, heading: '', splits: [] }] };
const callsW = claudeCalls;
// The AI guide saved before this one was written isn't served any more: it's made again from the written one
const w0 = await tanya(T, null); await finishBackground();
check('an AI guide saved before the written one → not served; made again from the written one', [w0.status, w0.json.source], [202, undefined]);
const w1 = await tanya(T, null);
check('a written guide → used as is, no AI call, costs nothing', [claudeCalls - callsW, w1.json.recap, w1.json.blocks.length, store.get('tanya_enhanced/' + guideDocId(P.chapterSlug, P.startVerse, P.endVerse)).usage.costUSD],
  [0, 'Written recap.', 4, 0]);
written[writtenKey(P.chapterSlug, P.startVerse, P.endVerse)].segments[0].splits[1].he = 'מילים שלא קיימות';
await tanya({ ...T, bust: '1' }, 'token-admin'); await finishBackground();
const w2 = await tanya(T, null);
check('a written guide with a cut that isn\'t in the text → the AI prepares it instead', [claudeCalls - callsW, w2.json.recap], [1, 'So far: every Jew has two souls.']);

// ── Saving days ahead for offline: never the AI ──────────────────────────────
{
  console.log('\nSaving days ahead for offline (header x-chitas-ahead):');
  const ahead = async date => { const res = fakeRes(); await tanyaHandler({ method: 'GET', query: { date }, headers: AHEAD }, res); return { status: res.code, json: res.body, headers: res.headers }; };
  const a = '2031-03-01', b = '2031-03-02', pa = await tanyaPortion(a), pb = await tanyaPortion(b);
  const c0 = claudeCalls, bg0 = background.length;
  const n1 = await ahead(a);
  check('Tanya, nothing made or written → 404, no AI call, nothing started, not kept', [n1.status, claudeCalls - c0, background.length - bg0, n1.headers['cache-control']], [404, 0, 0, 'no-store']);
  const near = await ahead(tomorrowISO);
  check('…even for tomorrow, when someone reading would start the AI', [near.status, claudeCalls - c0, background.length - bg0], [404, 0, 0]);
  written[writtenKey(pa.chapterSlug, pa.startVerse, pa.endVerse)] = { chapterIntro: '', recap: 'Written ahead.', summary: 'S.', segments: [
    { index: 1, heading: '', splits: [{ he: 'נפש אחת היא', en: 'One soul comes', heading: '' }] }] };
  const w = await ahead(a);
  check('Tanya written ahead → made now from the written guide and given (200), no AI call', [w.status, w.json.recap, w.json.blocks?.length, claudeCalls - c0, background.length - bg0], [200, 'Written ahead.', 2, 0, 0]);
  check('…and saved, so reading that day costs nothing either', (await tanya({ date: a }, null)).json.source, 'cache');
  written[writtenKey(pb.chapterSlug, pb.startVerse, pb.endVerse)] = { chapterIntro: '', recap: 'r', summary: 's', segments: [
    { index: 1, heading: '', splits: [{ he: 'מילים שלא קיימות', en: 'not here', heading: '' }] }] };
  const bad = await ahead(b);
  check('Tanya written guide that doesn\'t fit the text → 404, no AI call, no failure kept', [bad.status, claudeCalls - c0, store.has('tanya_locks/' + guideDocId(pb.chapterSlug, pb.startVerse, pb.endVerse))], [404, 0, false]);
  delete written[writtenKey(pa.chapterSlug, pa.startVerse, pa.endVerse)];
  delete written[writtenKey(pb.chapterSlug, pb.startVerse, pb.endVerse)];

  const run = async (kind, ref, headers = AHEAD) => { const res = fakeRes(); await tanyaHandler({ method: 'GET', query: { kind, ref, parsha: 'Vayechi' }, headers }, res); return { status: res.code, json: res.body }; };
  check('Rambam split, never made → 404, no AI call', [(await run('rambam-paras', 'Mishneh Torah, Ahead Laws 1')).status, claudeCalls - c0], [404, 0]);
  check('Chumash line, never made → 404, no AI call', [(await run('chumash-guide', 'Genesis 1:1-2:3')).status, claudeCalls - c0], [404, 0]);
  check('…the limits of the day are not used up by it', [store.has('rambam_paras_usage/all'), store.has('chumash_guides_usage/all')], [false, false]);
}

// ── The Rambam's Hebrew split to match the English paragraphs ────────────────
{
  console.log('\nRambam paragraphs (api/rambam-paras.js):');
  // (served by the tanya-enhance function, through the rewrite in vercel.json)
  const run = async ref => { const res = fakeRes(); await tanyaHandler({ method: 'GET', query: { kind: 'rambam-paras', ref }, headers: {} }, res); return { status: res.code, json: res.body }; };
  const vj = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  check('/api/rambam-paras is rewritten to the tanya-enhance function (12 functions at most)', [vj.rewrites.some(r => r.source === '/api/rambam-paras' && r.destination === '/api/tanya-enhance?kind=rambam-paras'), readdirSync(new URL('../api', import.meta.url)).filter(f => f.endsWith('.js')).length <= 12], [true, true]);
  const c0 = claudeCalls;
  check('not one Mishneh Torah chapter → 400, no AI call', [(await run('Mishneh Torah, Test Laws 1-3')).status, (await run('hello')).status, claudeCalls - c0], [400, 400, 0]);
  const p1 = await run('Mishneh Torah, Test Laws 1');
  check('first time: one AI call; the Hebrew cut at the start that was found, the unfound paragraph kept with the one before',
    [p1.status, claudeCalls - c0, p1.json.halachot], [200, 1, { 1: { he: ['כְּלָל בִּשְׁבוּעוֹת.', 'כֵּיצַד? מַעֲשֶׂה. סוֹף דָּבָר.'], en: [1, 2] } }]);
  check('…and the chapter\'s guide from the same call, keeping only real halachos', p1.json.guide,
    { about: 'Oaths, and a short halacha.', heads: [[1, 'Oaths']], notes: { 1: { text: 'The rule, in plain words.', term: 'Sh\'vuat hesset: a lighter oath.' } },
      takeaways: ['One rule to keep.', 'Another rule.', 'A third.', 'A fourth.'] });
  const asked = claude.lastRequest.messages[0].content;
  check('the AI saw every halacha (for the guide), without the footnote', [asked.includes('[halacha 1]'), asked.includes('[halacha 2]'), asked.includes('translator'), asked.includes('EN 3: And a last word.')], [true, true, false, true]);
  const p2 = await run('Mishneh Torah, Test Laws 1');
  check('asked again → saved, no AI call', [p2.status, claudeCalls - c0, JSON.stringify(p2.json.halachot) === JSON.stringify(p1.json.halachot)], [200, 1, true]);
  store.set('rambam_paras_usage/all', { date: new Date().toISOString().slice(0, 10), count: 120 });
  check("today's limit of new chapters reached → 429, no AI call", [(await run('Mishneh Torah, Test Laws 2')).status, claudeCalls - c0, (await run('Mishneh Torah, Test Laws 1')).status], [429, 1, 200]);
  store.delete('rambam_paras_usage/all');
  const { parasDocId } = await import('../api/_lib/rambam-paras.js');
  store.set('rambam_paras/' + Buffer.from('Mishneh Torah, Test Laws 3|v1').toString('base64url'), { ref: 'Mishneh Torah, Test Laws 3', halachot: { 1: { he: ['a', 'b'], en: [1, 1] } } });
  const c1 = claudeCalls, old = await run('Mishneh Torah, Test Laws 3');
  check('a chapter split before the guide was added → made again with its guide (one AI call)', [old.status, claudeCalls - c1, !!old.json.guide], [200, 1, true]);
  store.set('rambam_paras/' + Buffer.from('Mishneh Torah, Test Laws 4|v1').toString('base64url'), { ref: 'Mishneh Torah, Test Laws 4', halachot: { 1: { he: ['a', 'b'], en: [1, 1] } } });
  store.set('rambam_paras_usage/all', { date: new Date().toISOString().slice(0, 10), count: 120 });
  const c2 = claudeCalls, lim = await run('Mishneh Torah, Test Laws 4');
  check("…but when no new one can be made now (today's limit), the earlier split", [lim.status, claudeCalls - c2, Object.keys(lim.json.halachot)], [200, 0, ['1']]);
  store.delete('rambam_paras_usage/all');
  const ah = await (async () => { const res = fakeRes(); await tanyaHandler({ method: 'GET', query: { kind: 'rambam-paras', ref: 'Mishneh Torah, Test Laws 1' }, headers: AHEAD }, res); return res; })();
  check('saving days ahead: a split already made → given (200)', [ah.code, JSON.stringify(ah.body.halachot) === JSON.stringify(p1.json.halachot)], [200, true]);
  const c3 = claudeCalls, wr = await run('Mishneh Torah, Testimony 5');
  check('a chapter the daily batch wrote (data/guides/rambam-ai.json) → 200, nothing in it, no AI call', [wr.status, wr.json.written, Object.keys(wr.json.halachot).length, wr.json.guide, claudeCalls - c3], [200, true, 0, null, 0]);
  check('…and data/guides/rambam-ai.json goes with the function on Vercel', /rambam-ai\.json/.test(vj.functions?.['api/tanya-enhance.js']?.includeFiles || ''), true);
  const { cutHalacha } = await import('../api/_lib/rambam-paras.js');
  check('no start found → no cut at all', cutHalacha('אבג דהו', 3, ['', 'לא כאן']), null);

  console.log('\nChumash line made on the spot (api/_lib/chumash-guide.js):');
  const runCh = async (ref, parsha = 'Vayechi') => { const res = fakeRes(); await tanyaHandler({ method: 'GET', query: { kind: 'chumash-guide', ref, parsha }, headers: {} }, res); return { status: res.code, json: res.body }; };
  check('/api/chumash-guide is rewritten to the tanya-enhance function', vj.rewrites.some(r => r.source === '/api/chumash-guide' && r.destination === '/api/tanya-enhance?kind=chumash-guide'), true);
  const k0 = claudeCalls;
  check('not one aliyah, or no parsha → 400, no AI call', [(await runCh('hello')).status, (await runCh('Genesis 47:28')).status, (await runCh('Genesis 47:28-48:9', '<b>')).status, claudeCalls - k0], [400, 400, 400, 0]);
  const ch1 = await runCh('Genesis 47:28-48:9');
  check('first ask → one AI call, the line, the verses sent', [ch1.status, claudeCalls - k0, ch1.json.line, /planted a garden/.test(claude.lastRequest.messages[0].content), /Parsha Vayechi/.test(claude.lastRequest.messages[0].content)], [200, 1, fakeChLine.line, true, true]);
  const ch2 = await runCh('Genesis 47:28-48:9');
  check('asked again → saved, no AI call', [ch2.status, ch2.json.line, claudeCalls - k0], [200, fakeChLine.line, 1]);
  const chA = fakeRes(); await tanyaHandler({ method: 'GET', query: { kind: 'chumash-guide', ref: 'Genesis 47:28-48:9', parsha: 'Vayechi' }, headers: AHEAD }, chA);
  check('saving days ahead: a line already made → given (200), no AI call', [chA.code, chA.body.line, claudeCalls - k0], [200, fakeChLine.line, 1]);
  const { guideDocId: chDocId } = await import('../api/_lib/chumash-guide.js');
  store.set('chumash_guides_locks/' + chDocId('Genesis 48:10-48:16'), { at: Date.now() });
  check('while someone else makes it → 202, no AI call', [(await runCh('Genesis 48:10-48:16')).status, claudeCalls - k0], [202, 1]);
  store.delete('chumash_guides_locks/' + chDocId('Genesis 48:10-48:16'));
  store.set('chumash_guides_usage/all', { date: new Date().toISOString().slice(0, 10), count: 60 });
  check("today's limit reached → 429, no AI call; a saved line still comes", [(await runCh('Genesis 48:17-48:22')).status, claudeCalls - k0, (await runCh('Genesis 47:28-48:9')).status], [429, 1, 200]);
  store.delete('chumash_guides_usage/all');
  fakeChLine = { line: 'Too short.' };
  const bad = await runCh('Genesis 48:17-48:22');
  check('an answer that is not a real line → not saved, 502', [bad.status, store.has('chumash_guides/' + chDocId('Genesis 48:17-48:22'))], [502, false]);
}

claude.close();
console.log('Delete account API:');
{
  const { default: del } = await import('../api/delete-account.js');
  const run = async (token, method = 'POST') => { const res = fakeRes(); await del({ method, headers: token ? { authorization: 'Bearer ' + token } : {} }, res); return res; };
  store.set('users/u9', { name: 'Someone' }); store.set('quiz_usage/u9', { n: 2 }); store.set('tanya_usage/u9', { n: 1 }); store.set('users/u8', { name: 'Someone else' });
  check('not signed in → 401, nothing deleted', [(await run(null)).code, store.has('users/u9')], [401, true]);
  check('GET → 405', (await run('token-u9', 'GET')).code, 405);
  const r = await run('token-u9');
  check('deletes their data and their sign-in, only theirs', [r.code, store.has('users/u9'), store.has('quiz_usage/u9'), store.has('tanya_usage/u9'), deletedAuth, store.has('users/u8')], [200, false, false, false, ['u9'], true]);
}

console.log('Admin stats API:');
{
  const { default: stats } = await import('../api/admin-stats.js');
  const run = async token => { const res = fakeRes(); await stats({ method: 'GET', query: { today: '2026-10-23', fresh: '1' }, headers: token ? { authorization: 'Bearer ' + token } : {} }, res); return res; };
  store.set('users/u7', { name: 'Private Name', city: 'Somewhere', tehillimPeople: [{ label: 'Bubby' }], lastDate: '2026-10-23', done: { chumash: true }, pastDone: {}, streak: 1 });
  check('not signed in → 401', (await run(null)).code, 401);
  check('signed in, not an admin → 403, no numbers', [(await run('token-u7')).code, (await run('token-u7')).body?.accounts], [403, undefined]);
  const r = await run('token-admin');
  check('the admin gets counts', [r.code, r.body.active.today >= 1, r.body.accounts.signIns], [200, true, 1]);
  check('…and the sharing numbers (counts only)', Object.keys(r.body.shares || {}), ['reviews', 'days', 'opened', 'opens']);
  check('…and nothing personal', ['Private Name', 'Somewhere', 'Bubby', 'u7'].filter(w => JSON.stringify(r.body).includes(w)), []);
}

console.log('Feedback API:');
{
  const { default: fb } = await import('../api/feedback.js');
  const { default: adminFb } = await import('../api/admin-feedback.js');
  const sentEmails = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => { if (String(url).startsWith('https://api.resend.com/')) { sentEmails.push({ headers: opts.headers, body: JSON.parse(opts.body) }); return { ok: true }; } return realFetch(url, opts); };
  const post = async (body, token, ip = '1.2.3.4') => { const res = fakeRes(); await fb({ method: 'POST', body, headers: { 'x-forwarded-for': ip, ...(token ? { authorization: 'Bearer ' + token } : {}) } }, res); return res; };
  const saved = () => [...store].filter(([k]) => k.startsWith('feedback/')).map(([, v]) => v);

  delete process.env.RESEND_API_KEY;
  check('too short → 400, nothing saved', [(await post({ message: 'a' })).code, saved().length], [400, 0]);
  check('a bad email → 400', (await post({ message: 'Hello there', email: 'not-an-email' })).code, 400);
  const r1 = await post({ message: 'The app is lovely', app: 'v19', device: 'iPhone' });
  check('signed out, no Resend key → saved, no email tried', [r1.code, saved().length, sentEmails.length, 'emailed' in saved()[0]], [200, 1, 0, false]);
  process.env.RESEND_API_KEY = 're_test';
  const r2 = await post({ message: 'Rashi on verse 6 is cut off', kind: 'mistake', email: 'me@example.com',
    context: { reading: 'Chumash · Lech Lecha · Shishi', day: '2026-10-23', where: 'ויאמר אליו' } }, 'token-u5');
  const mail = sentEmails[0]?.body;
  check('a mistake report: saved with what was being read, and emailed', [r2.code, saved().find(f => f.kind === 'mistake')?.context.reading, saved().find(f => f.kind === 'mistake')?.emailed,
    mail?.to, mail?.reply_to, mail?.subject.startsWith('Mistake report: Chumash'), mail?.text.includes('2026-10-23'), sentEmails[0]?.headers.authorization],
    [200, 'Chumash · Lech Lecha · Shishi', 'sent', ['chitas.daily@gmail.com'], 'me@example.com', true, true, 'Bearer re_test']);
  check('no user id is kept with it', saved().some(f => JSON.stringify(f).includes('u5')), false);
  let last; for (let i = 0; i < 10; i++) last = await post({ message: 'again and again ' + i }, null, '9.9.9.9');
  check('11th in a day from the same place → 429', [last.code, (await post({ message: 'one more' }, null, '9.9.9.9')).code], [200, 429]);
  const adminRun = async token => { const res = fakeRes(); await adminFb({ method: 'GET', headers: token ? { authorization: 'Bearer ' + token } : {} }, res); return res; };
  const a = await adminRun('token-admin');
  check('admin page: newest first, only for admins', [(await adminRun('token-u5')).code, a.code, a.body.items.length, a.body.items[0].createdAt >= a.body.items.at(-1).createdAt], [403, 200, 12, true]);
  globalThis.fetch = realFetch; delete process.env.RESEND_API_KEY;

  // Errors from people's phones (/api/error-report, rewritten to ?kind=error)
  const report = async (body, ip = '5.5.5.5') => { const res = fakeRes(); await fb({ method: 'POST', query: { kind: 'error' }, body, headers: { 'x-forwarded-for': ip } }, res); return res; };
  const errs = () => [...store].filter(([k]) => k.startsWith('error_reports/')).map(([, v]) => v);
  const e1 = await report({ message: 'TypeError: x is undefined for me@example.com at /api/q?uid=abc123', where: 'index.html:4120', version: 'published 2026-11-23', platform: 'ios' });
  await report({ message: 'TypeError: x is undefined for me@example.com at /api/q?uid=abc123', where: 'index.html:4120', version: 'published 2026-11-23', platform: 'web' });
  check('an error report: saved once and counted, by kind of phone', [e1.code, errs().length, errs()[0].count, errs()[0].on], [200, 1, 2, { ios: 1, web: 1 }]);
  check('…with nothing personal: no email, no query string', [errs()[0].message.includes('example.com'), errs()[0].message.includes('uid')], [false, false]);
  check('an empty report → 400', (await report({ message: '' })).code, 400);
  let lastE; for (let i = 0; i < 30; i++) lastE = await report({ message: 'flood ' + i }, '7.7.7.7');
  check('31st in a day from one place → 429', [lastE.code, (await report({ message: 'one more' }, '7.7.7.7')).code], [200, 429]);
  check('the admin page lists them', (await adminRun('token-admin')).body.errors.length > 0, true);
}

console.log(failed ? `\n${failed} FAILED` : '\nAll API tests passed');
process.exit(failed ? 1 : 0);
