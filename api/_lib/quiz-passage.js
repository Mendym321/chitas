// The passage a quiz is about, fetched from Sefaria exactly as the quiz sees it.
// Used by api/quiz.js, and by tools/batch.mjs to write quizzes ahead on the same text.
import { englishSegments, tanyaSegments } from './sefaria.js';

export const MAX_CHARS = 40000;   // keep the passage a sensible size; a long 3-chapter Rambam day runs to ~30,000 (Dec 2026: 16,000 cut some days in half)

// The Chumash and Rashi the app's reader shows (index.html, CHUMASH_TRANSLATIONS),
// so the quiz asks about the words people just read. Sefaria's own default English
// is a modern translation ("Judah", "Joseph") that the reader never shows.
export const CHUMASH_VERSION = 'Metsudah Chumash, Metsudah Publications, 2009';
export const RASHI_VERSION = 'Rashi Chumash, Metsudah Publications, 2009';

export async function fetchPassage(req) {
  if (req.section === 'tanya') {
    const t = req.tanya;
    return { label: 'Tanya', text: (await tanyaSegments(t.chapterSlug, t.startVerse, t.endVerse)).join('\n') };
  }
  if (req.section === 'rambam') {
    const parts = await Promise.all(req.refs.map(async r => r + '\n' + (await englishSegments(r)).map((h, i) => `(${i + 1}) ${h}`).join('\n')));
    return { label: 'Rambam (Mishneh Torah)', text: parts.join('\n\n') };
  }
  // Chumash: each verse followed by Rashi on it, when Sefaria has it
  const parts = await Promise.all(req.refs.map(async ref => {
    const [verses, rashi] = await Promise.all([
      englishSegments(ref, CHUMASH_VERSION),
      englishSegments('Rashi on ' + ref, RASHI_VERSION).catch(() => []),
    ]);
    return ref + '\n' + verses.join('\n') + (rashi.length ? '\n\nRashi on ' + ref + ':\n' + rashi.join('\n') : '');
  }));
  return { label: 'Chumash with Rashi', text: parts.join('\n\n') };
}
