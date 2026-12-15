// Quizzes written ahead by the guide batch (docs/guides-batch.md, tools/batch.mjs),
// kept in data/quizzes/ as one small file per passage + level. api/quiz.js serves
// one of these before it looks for a saved AI quiz or asks the AI for a new one,
// so a day written ahead costs nothing to run.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { withHebrewNames } from './quiz-core.js';

// The file's name: from the quiz key ("chumash|Genesis 45:28-46:27|quick")
export const writtenQuizId = key => createHash('sha256').update(String(key)).digest('hex').slice(0, 24);
export const WRITTEN_QUIZ_DIR = new URL('../../data/quizzes/', import.meta.url);

// The questions written for this key, or null
export function writtenQuiz(key) {
  try {
    const x = JSON.parse(readFileSync(new URL(writtenQuizId(key) + '.json', WRITTEN_QUIZ_DIR), 'utf8'));
    return x?.key === key && Array.isArray(x.questions) && x.questions.length ? withHebrewNames(x.questions) : null;
  } catch { return null; }
}
