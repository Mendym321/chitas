// The passage a quiz is about, fetched from Sefaria exactly as the quiz sees it.
// Used by api/quiz.js, and by tools/batch.mjs to write quizzes ahead on the same text.
import { englishSegments, tanyaSegments } from './sefaria.js';

export const MAX_CHARS = 16000;   // keep the passage a sensible size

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
      englishSegments(ref),
      englishSegments('Rashi on ' + ref).catch(() => []),
    ]);
    return ref + '\n' + verses.join('\n') + (rashi.length ? '\n\nRashi on ' + ref + ':\n' + rashi.join('\n') : '');
  }));
  return { label: 'Chumash with Rashi', text: parts.join('\n\n') };
}
