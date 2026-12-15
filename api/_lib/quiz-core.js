// Quiz rules that don't need the internet — so they can be tested
// (tools/test-quiz-core.mjs). Used by api/quiz.js.

export const LEVELS = {
  quick: { count: 4, min: 3, label: 'Quick review' },
  deep:  { count: 6, min: 4, label: 'Deep dive' },
};

const CHUMASH_REF = /^(Genesis|Exodus|Leviticus|Numbers|Deuteronomy) \d{1,3}:\d{1,3}-\d{1,3}:\d{1,3}$/;
const RAMBAM_REF  = /^Mishneh Torah, [A-Za-z' ,\-]{2,60} \d{1,3}$/;
export const TANYA_SLUG = /^Tanya,[A-Za-z_;,.'\- ]{2,80}\.\d{1,3}$/;

// Check what the app asked for. Returns { section, level, refs, key } or { error }.
// `key` identifies the exact passage + level, so everyone shares one cached quiz.
export function validateQuizRequest(body) {
  const b = body || {};
  const level = b.level;
  if (!LEVELS[level]) return { error: 'level must be "quick" or "deep"' };
  if (b.section === 'chumash') {
    const refs = b.refs;
    if (!Array.isArray(refs) || refs.length < 1 || refs.length > 2 || !refs.every(r => CHUMASH_REF.test(r)))
      return { error: 'bad Chumash ref' };
    return { section: 'chumash', level, refs, key: 'chumash|' + refs.join('|') + '|' + level };
  }
  if (b.section === 'rambam') {
    const refs = b.refs;
    if (!Array.isArray(refs) || refs.length < 1 || refs.length > 3 || !refs.every(r => RAMBAM_REF.test(r)))
      return { error: 'bad Rambam ref' };
    return { section: 'rambam', level, refs, key: 'rambam|' + refs.join('|') + '|' + level };
  }
  if (b.section === 'tanya') {
    const t = b.tanya || {};
    const start = Number(t.startVerse), end = t.endVerse == null ? null : Number(t.endVerse);
    if (!TANYA_SLUG.test(t.chapterSlug || '') || !Number.isInteger(start) || start < 1 || start > 200 ||
        (end !== null && (!Number.isInteger(end) || end < start || end > 200)))
      return { error: 'bad Tanya portion' };
    const tanya = { chapterSlug: t.chapterSlug, startVerse: start, endVerse: end };
    return { section: 'tanya', level, tanya, key: 'tanya|' + t.chapterSlug + '|' + start + '-' + (end ?? 'end') + '|' + level };
  }
  return { error: 'unknown section' };
}

// Lowercase, straight quotes, letters/numbers only — so a quote still matches
// the text when only punctuation or spacing differs
export function normalizeForMatch(s) {
  return String(s || '').toLowerCase()
    .replace(/[‘’`]/g, "'").replace(/[“”]/g, '"')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// The right answer is the longest by a clear margin (a quarter longer than
// every wrong one, and a dozen characters at least): length alone would give
// it away, so the question isn't used.
export function lengthGivesAway(options, correct) {
  const len = options.map(o => String(o || '').trim().length);
  const longestWrong = Math.max(...len.filter((_, i) => i !== correct));
  return len[correct] > longestWrong * 1.25 && len[correct] - longestWrong >= 12;
}

// The names and words people doing Chitas say: Yosef, not Joseph; mitzvos, not
// commandments; Shechinah, not "the Divine Presence". The English text from
// Sefaria uses the English names, so the AI (and a person writing ahead) tends to
// copy them. This puts the question, options and explanation in the names the
// rest of the app uses. The quote is left exactly as the text has it, because it
// is a quote. Longer phrases come first ("children of Israel" before "Israel").
const NAMES = [
  ['children of Israel', 'Bnei Yisrael'], ['Children of Israel', 'Bnei Yisrael'], ['Israelites', 'Bnei Yisrael'],
  ['land of Israel', 'Eretz Yisrael'], ['Land of Israel', 'Eretz Yisrael'], ['King David', 'Dovid HaMelech'], ['King Solomon', 'Shlomo HaMelech'],
  ['Joseph', 'Yosef'], ['Jacob', 'Yaakov'], ['Judah', 'Yehudah'], ['Benjamin', 'Binyamin'], ['Israel', 'Yisrael'],
  ['Reuben', 'Reuven'], ['Simeon', 'Shimon'], ['Zebulun', 'Zevulun'], ['Issachar', 'Yissachar'], ['Manasseh', 'Menashe'],
  ['Abraham', 'Avraham'], ['Isaac', 'Yitzchak'], ['Rebekah', 'Rivkah'], ['Rebecca', 'Rivkah'], ['Esau', 'Eisav'], ['Laban', 'Lavan'],
  ['Moses', 'Moshe'], ['Aaron', 'Aharon'], ['Miriam', 'Miriam'], ['Jochebed', 'Yocheved'], ['Joshua', 'Yehoshua'],
  ['Samuel', 'Shmuel'], ['Saul', 'Shaul'], ['David', 'Dovid'], ['Solomon', 'Shlomo'], ['Samson', 'Shimshon'], ['Gideon', 'Gidon'],
  ['Elijah', 'Eliyahu'], ['Elisha', 'Elisha'], ['Isaiah', 'Yeshayahu'], ['Jeremiah', 'Yirmiyahu'], ['Ezekiel', 'Yechezkel'],
  ['Mordecai', 'Mordechai'], ['Nehemiah', 'Nechemiah'], ['Jonathan', 'Yonasan'], ['Hebron', 'Chevron'], ['Hamor', 'Chamor'],
  ['Jerusalem', 'Yerushalayim'], ['Psalms', 'Tehillim'], ['Ecclesiastes', 'Koheles'], ['Passover', 'Pesach'], ['Sabbath', 'Shabbos'],
  ['God', 'Hashem'],
  // Words: the old-fashioned translation English, in the words a Yid uses
  ['the Holy One, blessed be He', 'Hakadosh Baruch Hu'], ['the Holy One', 'Hakadosh Baruch Hu'], ['the World to Come', 'Olam Haba'],
  ['the Garden of Eden', 'Gan Eden'], ['the Messiah', 'Moshiach'], ['Holy One, blessed be He', 'Hakadosh Baruch Hu'], ['Holy One', 'Hakadosh Baruch Hu'], ['Divine Presence', 'Shechinah'],
  ['World to Come', 'Olam Haba'], ['world to come', 'Olam Haba'], ['Garden of Eden', 'Gan Eden'], ['Messiah', 'Moshiach'],
  ['Holy Temple', 'Beis Hamikdash'], ['Holy Ark', 'Aron Kodesh'],
  ['animal soul', 'nefesh habehamis'], ['divine soul', 'nefesh Elokis'], ['Divine soul', 'nefesh Elokis'], ['G-dly soul', 'nefesh Elokis'],
  ['commandments', 'mitzvos'], ['commandment', 'mitzvah'], ['precepts', 'mitzvos'], ['precept', 'mitzvah'],
  ['charity', 'tzedakah'], ['repentance', 'teshuvah'], ['effulgence', 'radiance'], ['phylacteries', 'tefillin'],
].flatMap(([a, b]) => /^[a-z]/.test(a) ? [[a, b], [a[0].toUpperCase() + a.slice(1), b[0].toUpperCase() + b.slice(1)]] : [[a, b]])
 .filter(([a, b]) => a !== b);
const NAME_RE = new RegExp('\\b(' + NAMES.map(([a]) => a).join('|') + ')\\b', 'g');
const NAME_TO = Object.fromEntries(NAMES);
export const hebrewNames = s => String(s ?? '').replace(NAME_RE, m => NAME_TO[m]).replace(/\bMoshe'(?!s)/g, "Moshe's");
// A saved quiz ({ q, options, answer, explanation, quote }), with the names put right
export const withHebrewNames = questions => (questions || []).map(x => ({ ...x, q: hebrewNames(x.q), options: (x.options || []).map(hebrewNames), explanation: hebrewNames(x.explanation) }));

// Keep only questions that are well-formed AND whose supporting quote really
// appears in the passage (so every answer is grounded in today's text).
// Options are shuffled here, so the right answer isn't always "A".
export function checkQuestions(raw, sourceText, level, random = Math.random) {
  const src = normalizeForMatch(sourceText);
  const seen = new Set();
  const good = [];
  for (const q of raw || []) {
    const question = hebrewNames(q?.question).trim();
    const options = (q?.options || []).map(o => hebrewNames(o).trim());
    const correct = q?.correctIndex;
    const quote = String(q?.quote || '').trim();
    const explanation = hebrewNames(q?.explanation).trim();
    if (!question || !explanation || options.length !== 4 || options.some(o => !o)) continue;
    if (new Set(options.map(normalizeForMatch)).size !== 4) continue;          // duplicate options
    if (!Number.isInteger(correct) || correct < 0 || correct > 3) continue;
    if (lengthGivesAway(options, correct)) continue;                            // the longest is the answer: a giveaway
    const nq = normalizeForMatch(quote);
    if (nq.split(' ').length < 3 || !src.includes(nq)) continue;              // not really in the text
    if (seen.has(normalizeForMatch(question))) continue;
    seen.add(normalizeForMatch(question));

    const order = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    good.push({ q: question, options: order.map(i => options[i]), answer: order.indexOf(correct), explanation, quote });
  }
  return good.slice(0, LEVELS[level].count);
}
