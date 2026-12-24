/**
 * Tests for ../firestore.rules against the real Firestore emulator.
 * Run:  cd tools && npm run test:rules   (needs Java)
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, getDocs, collection, deleteDoc, updateDoc, deleteField, FieldPath, serverTimestamp, writeBatch, arrayUnion, arrayRemove, query, where } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-chitas',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8085 },
});

// Starting data, written with rules switched off (like the Firebase console)
await env.withSecurityRulesDisabled(async ctx => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'users/alice'), { name: 'Alice', streak: 3 });
  await setDoc(doc(db, 'users/admin1'), { name: 'Admin', isAdmin: true });
  await setDoc(doc(db, 'lsDict/גוט'), { translation: 'good' });
  await setDoc(doc(db, 'hayomYom/1-1'), { text: '...' });
  await setDoc(doc(db, 'quiz_cache/abc'), { questions: [] });
});

const alice = env.authenticatedContext('alice').firestore();
const bob = env.authenticatedContext('bob').firestore();
const admin = env.authenticatedContext('admin1').firestore();
const guest = env.unauthenticatedContext().firestore();

let failed = 0;
async function check(name, promise) {
  try { await promise; console.log('  ✓', name); }
  catch (e) { failed++; console.log('  ✗', name, '\n     ', e.message.split('\n')[0]); }
}

console.log('Your own progress:');
await check('you can read your own progress', assertSucceeds(getDoc(doc(alice, 'users/alice'))));
await check('you can save your progress', assertSucceeds(setDoc(doc(alice, 'users/alice'), { streak: 4 }, { merge: true })));
await check('a new account can create its document', assertSucceeds(setDoc(doc(bob, 'users/bob'), { name: 'Bob', streak: 0 })));
await check('Reset progress (replace the whole document) works', assertSucceeds(setDoc(doc(alice, 'users/alice'), { name: 'Alice', streak: 0 })));
await check('an admin can reset and keep isAdmin', assertSucceeds(setDoc(doc(admin, 'users/admin1'), { name: 'Admin', streak: 0, isAdmin: true })));

console.log('Your place in the reader (the app\'s savePlaces):');
{
  const key = 'scroll_extra_likkuteiTorah:Torah Ohr, Lech Lecha 2_2026-10-24';   // spaces, a comma and a colon in a key
  await check('you can save a place, one field inside places', assertSucceeds(updateDoc(doc(alice, 'users/alice'), new FieldPath('places', 'scroll_chumash_2026-10-28'), { y: 900, a: 'He replied', t: 1 }, new FieldPath('places', key), { y: 0, t: 2 })));
  await check('you can save a reading choice, one field inside prefs', assertSucceeds(updateDoc(doc(alice, 'users/alice'), new FieldPath('prefs', 'chitas_lang_tehillim'), { v: 'both', t: 5 })));
  await check('someone else can\'t write your choices', assertFails(updateDoc(doc(bob, 'users/alice'), new FieldPath('prefs', 'chitas_lang_tehillim'), { v: 'en', t: 6 })));
  await check('and remove an old one', assertSucceeds(updateDoc(doc(alice, 'users/alice'), new FieldPath('places', key), deleteField())));
  await check('your progress is untouched by it', (async () => {
    const d = (await getDoc(doc(alice, 'users/alice'))).data();
    if (d.name !== 'Alice' || d.streak !== 0 || d.places?.['scroll_chumash_2026-10-28']?.y !== 900 || key in d.places) throw new Error(JSON.stringify(d));
  })());
  await check('a progress save leaves your places alone', (async () => {
    await setDoc(doc(alice, 'users/alice'), { streak: 5 }, { merge: true });
    const d = (await getDoc(doc(alice, 'users/alice'))).data();
    if (d.places?.['scroll_chumash_2026-10-28']?.y !== 900) throw new Error(JSON.stringify(d));
  })());
  await check('someone else can\'t write your places', assertFails(updateDoc(doc(bob, 'users/alice'), new FieldPath('places', 'x_2026-10-28'), { y: 1 })));
  await check('can\'t make yourself admin through it', assertFails(updateDoc(doc(alice, 'users/alice'), new FieldPath('places', 'x_2026-10-28'), { y: 1 }, 'isAdmin', true)));
}

console.log('Your history can only grow (the 30 Nov wipe):');
{
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), 'users/carol'), { name: 'Carol',
      days: { '2026-11-20': { chumash: true }, '2026-11-21': { tanya: true } },
      reviews: { '2026-11-24': { chumash: { 1: 2 } } }, pastDone: { '2026-11-01': { chumash: true } } });
  });
  const carol = env.authenticatedContext('carol').firestore();
  const ref = doc(carol, 'users/carol');
  await check('the old bug is refused: an empty days with a Review', assertFails(setDoc(ref, { days: {}, reviews: { '2026-11-30': { tanya: { 1: 1 } } } }, { merge: true })));
  await check('replacing days with fewer dates is refused', assertFails(setDoc(ref, { days: { '2026-11-20': { chumash: true } } })));
  await check('removing one date is refused', assertFails(updateDoc(ref, new FieldPath('days', '2026-11-21'), deleteField())));
  await check('wiping Reviews is refused', assertFails(setDoc(ref, { reviews: {} }, { merge: true })));
  await check('wiping the older history (pastDone) is refused', assertFails(setDoc(ref, { pastDone: {} }, { merge: true })));
  await check('dropping the days field entirely is refused', assertFails(updateDoc(ref, 'days', deleteField())));
  await check('a fake reset (resetAt from the phone\'s clock) is refused', assertFails(setDoc(ref, { name: 'Carol', resetAt: new Date() })));
  await check('marking a section still works', assertSucceeds(setDoc(ref, { days: { '2026-11-30': { rambam: true } } }, { merge: true })));
  await check('unmarking a section still works', assertSucceeds(setDoc(ref, { days: { '2026-11-30': { rambam: false } } }, { merge: true })));
  await check('a Review still saves', assertSucceeds(setDoc(ref, { reviews: { '2026-11-30': { tanya: { 1: 1 } } } }, { merge: true })));
  await check('a settings save still works', assertSucceeds(setDoc(ref, { streak: 2, tanyaParts: {} }, { merge: true })));
  await check('history is all still there', (async () => {
    const d = (await getDoc(ref)).data();
    if (Object.keys(d.days).length !== 3 || !d.reviews['2026-11-24'] || !d.pastDone['2026-11-01']) throw new Error(JSON.stringify(d));
  })());
  await check('Reset progress (with resetAt) can still erase it', assertSucceeds(setDoc(ref, { name: 'Carol', days: {}, reviews: {}, resetAt: serverTimestamp() })));
  await check('and after a reset, history grows again', assertSucceeds(setDoc(ref, { days: { '2026-12-01': { chumash: true } } }, { merge: true })));
}

console.log('Other people\'s data:');
await check('someone else can\'t read your progress', assertFails(getDoc(doc(bob, 'users/alice'))));
await check('someone else can\'t change your progress', assertFails(setDoc(doc(bob, 'users/alice'), { streak: 999 }, { merge: true })));
await check('signed out: can\'t read anyone\'s progress', assertFails(getDoc(doc(guest, 'users/alice'))));
await check('nobody can list all users', assertFails(getDocs(collection(alice, 'users'))));
await check('you can\'t delete your document from the app', assertFails(deleteDoc(doc(alice, 'users/alice'))));

console.log('Making yourself an admin:');
await check('can\'t add isAdmin to your own document', assertFails(setDoc(doc(alice, 'users/alice'), { isAdmin: true }, { merge: true })));
await check('can\'t create a new account that is already admin', assertFails(setDoc(doc(env.authenticatedContext('eve').firestore(), 'users/eve'), { isAdmin: true })));
await check('can\'t give yourself a role', assertFails(setDoc(doc(alice, 'users/alice'), { role: 'admin' }, { merge: true })));

console.log('Shared learning content:');
await check('anyone (even signed out) can read the dictionary', assertSucceeds(getDocs(collection(guest, 'lsDict'))));
await check('anyone can read Hayom Yom', assertSucceeds(getDoc(doc(guest, 'hayomYom/1-1'))));
await check('a normal user can\'t edit the dictionary', assertFails(setDoc(doc(alice, 'lsDict/גוט'), { translation: 'bad' })));
await check('an admin can edit the dictionary', assertSucceeds(setDoc(doc(admin, 'lsDict/גוט'), { translation: 'good', notes: '' })));
await check('nobody can change Hayom Yom from the app', assertFails(setDoc(doc(admin, 'hayomYom/1-1'), { text: 'x' })));

console.log('Server-only data:');
await check('the app can\'t read saved quizzes directly', assertFails(getDoc(doc(alice, 'quiz_cache/abc'))));
await check('the app can\'t write the quiz limits', assertFails(setDoc(doc(alice, 'quiz_usage/alice'), { count: 0 })));

console.log('Nittel Nacht chess with a friend:');
{
  const id = 'abcdefghjkmnpq23';
  const g1 = doc(guest, 'chessGames/' + id), g2 = doc(env.unauthenticatedContext().firestore(), 'chessGames/' + id);
  const fresh = () => ({ v: 1, moves: [], hc: 'w', host: { n: 'Mendy' }, guest: null, end: '', draw: '', next: '', created: serverTimestamp(), t: serverTimestamp() });
  await check('anyone (even signed out) can start a game', assertSucceeds(setDoc(g1, fresh())));
  await check('anyone with the link can open it', assertSucceeds(getDoc(g2)));
  await check('games can\'t be listed', assertFails(getDocs(collection(guest, 'chessGames'))));
  await check('a short, guessable id is refused', assertFails(setDoc(doc(guest, 'chessGames/abc'), fresh())));
  await check('a game can\'t start with moves in it', assertFails(setDoc(doc(guest, 'chessGames/zzzzzzzzzzzzzzzz'), { ...fresh(), moves: ['e2e4'] })));
  await check('an extra field is refused', assertFails(setDoc(doc(guest, 'chessGames/yyyyyyyyyyyyyyyy'), { ...fresh(), x: 1 })));
  await check('your friend joins', assertSucceeds(updateDoc(g2, { guest: { n: 'Levi' }, t: serverTimestamp() })));
  await check('a third person can\'t take their place', assertFails(updateDoc(g1, { guest: { n: 'Eve' }, t: serverTimestamp() })));
  await check('a move', assertSucceeds(updateDoc(g1, { moves: ['e2e4'], t: serverTimestamp() })));
  await check('the answer', assertSucceeds(updateDoc(g2, { moves: ['e2e4', 'e7e5'], draw: '', t: serverTimestamp() })));
  await check('two moves at once are refused', assertFails(updateDoc(g1, { moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], t: serverTimestamp() })));
  await check('rewriting a past move is refused', assertFails(updateDoc(g1, { moves: ['d2d4', 'e7e5', 'g1f3'], t: serverTimestamp() })));
  await check('taking moves back is refused', assertFails(updateDoc(g1, { moves: ['e2e4'], t: serverTimestamp() })));
  await check('changing sides is refused', assertFails(updateDoc(g1, { hc: 'b', t: serverTimestamp() })));
  await check('a draw offered', assertSucceeds(updateDoc(g1, { draw: 'w', t: serverTimestamp() })));
  await check('resigning', assertSucceeds(updateDoc(g2, { end: 'rb', t: serverTimestamp() })));
  await check('a game that ended stays ended', assertFails(updateDoc(g1, { end: '', t: serverTimestamp() })));
  await check('a rematch is linked', assertSucceeds(updateDoc(g1, { next: 'qqqqqqqqqqqqqqqq', t: serverTimestamp() })));
  await check('nobody can delete a game', assertFails(deleteDoc(g1)));
}

console.log('Learning with (friends):');
{
  const fs = uid => env.authenticatedContext(uid).firestore();
  const A = fs('ann'), B = fs('ben'), C = fs('cal'), G = env.unauthenticatedContext().firestore();
  const card = (n, w = []) => ({ n, d: '2026-12-22', p: { chumash: true, tehillim: false, tanya: false, rambam: false }, full: ['2026-12-21'], with: w, t: serverTimestamp() });
  const code = 'abcdefghjkmnpqrs';
  await check('you can make your own card', assertSucceeds(setDoc(doc(A, 'lw/ann'), card('Ann'))));
  await check('only the card\'s fields', assertFails(setDoc(doc(A, 'lw/ann'), { ...card('Ann'), days: {} })));
  await check('not someone else\'s card', assertFails(setDoc(doc(B, 'lw/ann'), card('Ben'))));
  await check('nobody else can read your card yet', assertFails(getDoc(doc(B, 'lw/ann'))));
  await check('you can make an invite', assertSucceeds(setDoc(doc(A, 'lwInvites/' + code), { from: 'ann', n: 'Ann', to: null, t: serverTimestamp() })));
  await check('not in someone else\'s name', assertFails(setDoc(doc(B, 'lwInvites/zzzzzzzzzzzzzzzz'), { from: 'ann', n: 'Ann', to: null, t: serverTimestamp() })));
  await check('anyone with the link can open the invite, signed out too', assertSucceeds(getDoc(doc(G, 'lwInvites/' + code))));
  await check('invites can\'t be listed', assertFails(getDocs(collection(B, 'lwInvites'))));
  await check('joining without using the invite is refused', assertFails(updateDoc(doc(B, 'lw/ann'), { with: arrayUnion('ben'), j: code })));
  {
    const b = writeBatch(B);
    b.update(doc(B, 'lwInvites/' + code), { to: 'ben' });
    b.update(doc(B, 'lw/ann'), { with: arrayUnion('ben'), j: code });
    b.set(doc(B, 'lw/ben'), card('Ben', ['ann']));
    await check('accepting an invite: used, added to Ann\'s card, Ben\'s card made', assertSucceeds(b.commit()));
  }
  await check('now Ben can read Ann\'s card', assertSucceeds(getDoc(doc(B, 'lw/ann'))));
  await check('and Ann can read Ben\'s', assertSucceeds(getDoc(doc(A, 'lw/ben'))));
  await check('Ben can find the cards that list him (to put back a friend he lost)', assertSucceeds(getDocs(query(collection(B, 'lw'), where('with', 'array-contains', 'ben')))));
  await check('…but not look through everyone\'s cards', assertFails(getDocs(collection(B, 'lw'))));
  await check('…or the cards that list someone else', assertFails(getDocs(query(collection(C, 'lw'), where('with', 'array-contains', 'ben')))));
  await check('Cal still can\'t read either', assertFails(getDoc(doc(C, 'lw/ann'))));
  {
    const b = writeBatch(C);
    b.update(doc(C, 'lwInvites/' + code), { to: 'cal' });
    b.update(doc(C, 'lw/ann'), { with: arrayUnion('cal'), j: code });
    await check('an invite works only once', assertFails(b.commit()));
  }
  await check('Ben can\'t add Cal to Ann\'s card', assertFails(updateDoc(doc(B, 'lw/ann'), { with: arrayUnion('cal') })));
  await check('Ben can\'t change Ann\'s progress', assertFails(updateDoc(doc(B, 'lw/ann'), { p: { chumash: true, tehillim: true, tanya: true, rambam: true } })));
  const cheer = (from, to, k) => ({ from, to, n: 'X', k, d: '2026-12-22', t: serverTimestamp() });
  await check('Ben can send Ann an emoji', assertSucceeds(setDoc(doc(B, 'lwCheers/ben_ann_2026-12-22_fire'), cheer('ben', 'ann', 'fire'))));
  await check('…but the same one twice a day is refused', assertFails(setDoc(doc(B, 'lwCheers/ben_ann_2026-12-22_fire'), cheer('ben', 'ann', 'fire'))));
  await check('a reminder, once', assertSucceeds(setDoc(doc(B, 'lwCheers/ben_ann_2026-12-22_nudge'), cheer('ben', 'ann', 'nudge'))));
  await check('only set kinds (no typed messages)', assertFails(setDoc(doc(B, 'lwCheers/ben_ann_2026-12-22_hello'), cheer('ben', 'ann', 'hello'))));
  await check('Cal (not a friend) can\'t send Ann anything', assertFails(setDoc(doc(C, 'lwCheers/cal_ann_2026-12-22_fire'), cheer('cal', 'ann', 'fire'))));
  await check('can\'t send in someone else\'s name', assertFails(setDoc(doc(C, 'lwCheers/ben_ann_2026-12-22_clap'), cheer('ben', 'ann', 'clap'))));
  await check('Ann sees her cheers', assertSucceeds(getDocs(query(collection(A, 'lwCheers'), where('to', '==', 'ann')))));
  await check('nobody else can see them', assertFails(getDocs(query(collection(C, 'lwCheers'), where('to', '==', 'ann')))));
  await check('Ann clears a cheer once seen', assertSucceeds(deleteDoc(doc(A, 'lwCheers/ben_ann_2026-12-22_fire'))));
  await check('Ben takes himself off Ann\'s card when he stops', assertSucceeds(updateDoc(doc(B, 'lw/ann'), { with: arrayRemove('ben') })));
  await check('then he can\'t read it', assertFails(getDoc(doc(B, 'lw/ann'))));
  await check('or send her anything', assertFails(setDoc(doc(B, 'lwCheers/ben_ann_2026-12-22_heart'), cheer('ben', 'ann', 'heart'))));
  await check('at most 5 friends', assertFails(setDoc(doc(A, 'lw/ann'), card('Ann', ['a', 'b', 'c', 'd', 'e', 'f']))));
}

await env.cleanup();
console.log(failed ? `\n${failed} FAILED` : '\nAll security-rules tests passed');
process.exit(failed ? 1 : 0);
