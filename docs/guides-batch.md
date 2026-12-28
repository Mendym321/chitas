# The daily guide batch

Every day a scheduled Claude session fills in the guides, quizzes and our own
translations (Hayom Yom, Sefer HaMitzvos) for the next 14 days, checks every word
of them against the real text, has a second, independent Claude check them again,
and puts them live when every check passes (section 5). On a normal day that is one new day at the end of the window; after a
missed run it catches up. The two weeks are a buffer: the app only pays for
its own AI (the API) if two weeks of runs fail in a row. This page
is its playbook: follow it exactly. The style rules here were worked out with
the owner over many rounds (November 2026); don't drift from them.

**What it writes** (data files only, never app code):

| Text | File | What |
|---|---|---|
| Tanya | `api/_lib/tanya-written-data.js` | intro or recap, summary, small pieces, a few **bridges** and short **titles** |
| Rambam | `data/guides/rambam-ai.json` | a line on the chapter, headings, a few **notes** (reasons, hidden steps, words), the Hebrew **splits**, rare worked **examples** |
| Chumash | `data/guides/chumash.json` | one line a day |
| Reminders | `data/guides/reminders.json` | a short **teaser** for each Chumash aliyah, Rambam chapter and Tanya portion written |
| Quizzes | `data/quizzes/*.json` | the Review's questions for each section, quick and deep (saved by `batch.mjs quiz-save`) |
| Hayom Yom | `data/hayom-yom.json` | our own English for the day, rewritten and checked (section 4⅞) |
| Sefer HaMitzvos | `data/sefer-hamitzvos.json` | our own English (and the tidied Hebrew) for each of the day's mitzvos (section 4⅞) |
| Run log | `docs/batch-log.md` | one line per run: how long it took and how much it wrote (section 8) |

Anything not written in time is covered by the server's AI (the same style,
paid per use), so a missed batch never breaks a day. (Hayom Yom keeps its older
English, and Sefer HaMitzvos shows Rabbi Nataf's, until ours is written.) The point of this batch is
that the server's AI almost never has to run.

**Order of work** when there's a lot to write (a catch-up): go day by day from
the nearest day, and finish everything for a day (guides, teasers, quizzes,
Hayom Yom, Sefer HaMitzvos) before the next. If the run gets long, stop after a whole day, check, and put
live what's done: the next run carries on.

---

## 1. Set up

First note the time the run starts (`date -u +%FT%TZ`): it goes in the run log (section 8).

```
cd tools && npm ci && cd .. && npm ci
export NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt
cd tools && node batch.mjs plan --days 14
node batch.mjs quizzes --days 14
```

`plan` lists the next 14 days, from tomorrow: each day's Tanya portion, Rambam
chapters (3 a day and 1 a day) and Chumash aliyah, with ✓ for written and ✗
for to write, and a TO WRITE list at the end. Write everything on that list.
`quizzes` lists each day's quizzes with ✓ / ✗ the same way: write every ✗ (section 4¾).
(Days the app reads with its own built-in reader, the Tanya's opening pages and
the Rambam's introduction and mitzvos, aren't listed: leave them.)

## 2. Tanya: bridges and titles

`node batch.mjs tanya "Likkutei Amarim 5|1|7"` prints the portion: each
segment's Hebrew (without vowels) and English.

Add an entry to `WRITTEN` in `api/_lib/tanya-written-data.js`, keyed exactly as
`plan` shows it, after the last entry:

```js
'Likkutei Amarim 1|1|12': {
  flow: 'bridges',
  intro: '…',      // when the portion starts the chapter (verse 1); otherwise recap: '…'
  summary: '…',
  segs: [          // one entry per segment, in order: [bridge, [[Hebrew start, English start, bridge?, title?], …], title?]
    ['', [['ואפילו כל העולם', 'and even if the whole world'], ['היה בעיניך', 'in your own eyes regard']], 'The oath before birth'],
    ['Two problems with the oath, then. …', [['כי הנה מצינו', 'We find in the Gemara', 'Before he can answer, …', 'Five kinds of people']]],
  ],
},
```

**Pieces (the cuts).** Cut each segment into small pieces a beginner takes in
one breath: about 5 to 15 English words, never over about 20 where the text has
a matching break. Cut at sentence ends, semicolons, colons, dashes, and before
a new step ("therefore", "for", "however", "as is written", a quoted verse),
wherever both languages have a matching break. Each cut is the first 3 to 6
words of the new piece, copied exactly from the text, in Hebrew and in the
English that translates it (vowels and punctuation don't matter). A segment
marked GLOSS gets no bridge. `check` warns about a piece of 23 to 28 English
words and fails (stops the batch) on one over 28: a long run of "as well as…
so that…" phrases still has commas and clause starts both languages share.

**The voice (Nov 2026, the owner's direction).** Write what a helpful chavrusa
sitting next to the reader would say out loud: full, natural sentences, warm and
plain. Never telegraphic fragments ("So: chosen leaders… Now more rules."),
chains of semicolons, slogans or dramatic build-ups. Say "the Alter Rebbe" or
"he", "davening", "Hashem" or "G-d"; explain a term in a few words the first time
it matters. Short, but clear comes first.

**Intro / recap / summary.** One or two sentences, under 30 words each.
- intro (chapter start): where the last chapter left off and what this one takes up ("Chapter 1 asked who the beinoni is. Here he begins to answer, with the two souls in every Jew.").
- recap (mid-chapter): the thread so far, into today ("Yesterday he showed the beinoni has no sins at all. Today: what a real tzaddik is.").
- summary: where today landed, in plain words ("The Tanya ends with practical requests: daven together at one pace, finish the Talmud every year, and keep Shabbos inside too, without idle talk.").

**How a good bridge is written** (techniques the classic commentaries use well; their content is never ours to use):
- **Answer the question in the reader's head.** When a hidden step is really an answer to "why?" or "what does this have to do with that?", let the bridge read as that answer, sometimes with the question first: "Why fear and love, for deeds? Because…".
- **Use the Tanya's own images.** The Tanya often gives an analogy (the father's brain and the nails; a vessel); a bridge can point back to it to make an abstract line click. Never invent an analogy that adds a claim.
- **A word's everyday meaning first,** then, only if the text needs it, the deeper one.
- **After a hard side-stretch, say where things stand** in one sentence (the rare type (c) bridge), the way a teacher says "back to the text".

**Sources for a bridge.** `node batch.mjs tanya "<key>" --notes` shows each segment's footnotes (the translator's, many of them the Rebbe's) and the sources Sefaria links it to (the Gemara, Midrash, Zohar, verses). A bridge's explanation must come from the Tanya's own words, those footnotes, or a source the Tanya quotes, opened and read. End it with its source where it brings one: `{{src:Bereishis Rabbah 1:4|Bereshit Rabbah 1:4}}` (a Sefaria ref, which `check` opens; point it at the lines it means, `Likkutei Amarim 3:3`, not a whole chapter: it opens in the app's bubble) or `{{src:Translator's note|}}` (no link). **Not Lessons in Tanya** or other copyrighted commentaries, and never by getting around a site that blocks automated access.

**Titles show the shape; bridges fill gaps.** Two different jobs, never mixed.

**Titles:** 3 to 7 plain English words, sentence case, no final period, where
each new part begins (a new question, the answer, a new subject, a proof, a
practical rule). **A title says something**: what the reader will learn in this
stretch, as the point itself or the question it answers, understood before
reading it ("Every Jew has two souls", "Who leads the davening?", "Instead of
fasting, give charity"). Never a bare label ("Two problems", "Good traits too"). Usually 3 to 5 a portion, the first on the opening piece. **A
change of topic gets a title, not a bridge.** A title goes on the segment
(third slot) or on a cut (fourth slot; `''` in the bridge slot if none).

**Bridges: only where a chavrusa would speak up.** Exactly these moments:
- **A hidden step:** the text assumes a link the reader wouldn't see ("Fasting was the traditional way to atone for sins. Since few can manage it now, he offers another way.").
- **Something you must know** to follow the next line: a term, a person, a source, a practice ("'Remember' and 'Observe' are the two words the Torah uses for Shabbos, in the two tellings of the Ten Commandments."; "Rabbah was one of the great sages of the Talmud.").
- **After a hard stretch,** rarely: one sentence on where the argument has landed, only when the last pieces were dense ("So the oath raises two questions: the Mishnah says the opposite, and seeing yourself as wicked would only make you sad or careless.").

**Never:** at the start (the intro or recap covers it); to announce a new
topic (a title does that); to repeat or preview the next line; during a plain
appeal, a story or a list of instructions; two bridges with only a piece or two
between. Many portions need 1 to 3; some none. Usually **one sentence**, at
most two, **under 30 words**. Strictly inside the text: no ideas, sources,
opinions or lessons it doesn't contain. A bridge goes just before the piece it
leads into: on the segment (first slot) or on a cut (third slot). **Where it
goes:** a hidden step or a "so far" goes just before the piece it leads into;
**something you must know goes right after the piece where that word, name,
verse or source appears**, at the next sentence end, never before the reader
has seen it ("This verse…" must follow the verse), so attach it to the piece
after the one with the word. Where a bridge
and a title meet, the app shows the bridge, then the title. `check` warns on a
bridge over 30 words, more than 5 bridges, no titles, or a title under 3 or over 7 words.
Glosses get none.

What was tried and dropped, so don't do it: tags like "THE QUESTION" in
capitals; short "notes" that point at words or define terms.

## 3. Rambam: line, headings, notes, splits

`node batch.mjs rambam "Hiring 11" --comm` prints each halacha: the Hebrew
(without vowels) and the English paragraphs, numbered, says which halachos need
splits, and under each one what the commentaries printed with the Rambam say:
**Steinsaltz** (a plain explanation of each phrase and its reason, written for a
reader like ours), **Maggid Mishneh** and **Kesef Mishneh** (where the Rambam's
ruling comes from, and why), **Lechem Mishneh**, and the **Raavad**'s glosses.

**Read the commentaries before writing a note.** They are where a note's reason
comes from: the Rambam's own words, or what a commentator says, never your own
explanation. Write it in your own short English (don't copy their wording) and
cite the one comment that says it, by the ref `--comm` prints beside it:
`"src": "Steinsaltz", "ref": "Steinsaltz on Mishneh Torah, Hiring 11:6:2"` (or two in a row, `…11:6:2-3`),
or `"src": "Maggid Mishneh", "ref": "Maggid Mishneh on Mishneh Torah, Hiring 11:6:1"`. The source opens in
the app's bubble, so it should show just that comment, not the whole halacha's; `check` warns otherwise.
Steinsaltz first; Maggid Mishneh or Kesef Mishneh for where a ruling comes from
or why; leave the Raavad's disagreements out unless they help a beginner follow.

Add an entry to `data/guides/rambam-ai.json`, keyed by the chapter's name as
`plan` shows it:

```json
"Creditor and Debtor 20": {
 "about": "Who collects first when several people are owed money.",
 "heads": [[1, "The earlier loan collects first"], [3, "Notes from the same day"], [4, "Not enough for all: how they share"]],
 "notes": {
  "2.2": { "text": "A loan puts no lien on movables: they change hands without a record, so nothing is bound to a lender until he collects.", "term": "" },
  "4.3": { "text": "", "term": "Maneh: 100 zuz.", "at": [{ "en": "maneh", "he": "מנה" }] }
 },
 "splits": { "2": ["אין דין קדימה במטלטלין", "קדם אחד משאר אדם"] },
 "takeaways": ["The earlier loan collects first.", "With movables, whoever collects first keeps it.", "Not enough for all? They share equally."],
 "examples": { "4": { "title": "600 zuz among debts of 100, 200 and 300",
   "cols": ["", "Owed 100", "Owed 200", "Owed 300"],
   "rows": [["300 split three ways", "100", "100", "100"], ["200 split two ways", "", "100", "100"], ["The last 100", "", "", "100"], ["Each receives", "100", "200", "300"]],
   "foot": "Split equally until the smallest debt is paid; that creditor steps out, and the rest continue." } }
}
```

**The reader first.** Someone learning the Rambam on a phone needs three things: to
know where they are, help at the few places they'd get stuck, and nothing else.
The text is the main thing; the guide stays out of the way until it's needed.
The model is a good printed edition (the Rambam L'Am style): precise, calm,
short, and silent where the text is clear. Not the chatty chavrusa voice of the
Tanya guides: the Rambam is law, and a reference-book tone suits it.

- **about**: what the chapter is about, shown in the "This chapter" box. Like the takeaways, it must be **got at a glance**: one plain line, **12 words or fewer**, everyday words, no list of topics, no jargon ("When you must swear in a money dispute, and when you don't.").
- **heads**: where a new topic begins, roughly every 2 to 4 halachos, the first at halacha 1. **A heading says something**: what the reader will learn in this stretch, as the rule itself or the question it answers, in plain words understood before reading it, 3 to 7 words ("Whoever holds it is presumed the owner", "When the Torah requires an oath", "No oath if the claimant isn't sure"). Never a bare label or keyword ("Utensils", "Minors", "A pledge") and no unexplained terms ("Netulah").
- **notes**: a note is for the reader's **pain point**: the place they'd get stuck, a piece of background they're missing, or what it means in practice. **Question first** (the owner's rule, 27 Dec 2026):
  1. Read the halacha as a learner would, part by part, and write down the questions a learner would really ask there ("Isn't the later date a lie?", "What does 'retroactively' mean here?", "Why does it matter that he was already sentenced?"). Only the real ones: not a question the Rambam answers in the same sentence, not one nobody would ask.
  2. Then look for the answer in the commentaries (`--comm`: Steinsaltz, Kesef Mishneh, Maggid Mishneh, Lechem Mishneh), or in another place in the Rambam they point to (Steinsaltz's "ראה הלכות…" often leads there). **No answer you can point to, no note.** The commentaries are where answers come from, never the list of what to write about: don't turn a comment into a note because it's there.
  3. Write the note: `"q"`, the question, in the reader's words (under 10 words, shown as the label of the pop-up); `"text"`, the answer, **under 30 words**, plain, its first words answering the question, then why that matters here (the 19:3 note "A document dated later is still valid" was true but never said why it mattered, so readers thought "so what?"); and `"on"`, the exact words it explains, in the English as the reader shows it and in the Hebrew (as with `at` below): the reader shows them with a dotted line, and a tap opens the question and answer. Pick the shortest phrase that clearly is the spot (2 to 10 words).

  ```json
  "3.1": { "q": "Isn't the later date a lie?",
           "text": "Writing a later date is allowed: it only hurts the lender, who can collect from sold land only from that date. So being in Bavel then proves no lie.",
           "term": "", "on": { "en": "the legal document is acceptable and the witnesses are acceptable", "he": "השטר כשר והעדים כשרים" },
           "src": "Hilchos Malveh 23:2", "ref": "Mishneh Torah, Creditor and Debtor 23:2" }
  ```

  **Never**: the halacha again in other words; a reason the Rambam gives himself; a side fact that answers no question. `check` warns when most of a note's words are already in the halacha ("it may only repeat the text"): rewrite it or drop it. **As many as the text needs**, one per stretch of text (a halacha, or one of its parts): a long, hard halacha may need three, an easy chapter none. Plain statements, no "you", no opinions or rulings for today.

  **Nothing made up.** Every note must stand on something you can point to: the Rambam's own words (in this halacha, elsewhere in the chapter, or elsewhere in the Rambam), the plain meaning of the Hebrew, or a source you have opened and read that says it (then cite it). A reason that only *sounds* right, your own explanation of why, does not go in, however plausible: if you can't point to where it's written, leave the note out. A wrong note costs more trust than a missing one.

  **Read once, understood.** One idea per sentence, everyday words, no formal phrases ("rests on the presumption that"), never circular ("no definite claim, only his doubt"). If it needs a second read, rewrite it.

  **A word** the translation leaves unexplained gets a `term` ("K'nas: a fixed penalty beyond the actual loss, never paid on one's own admission."), **the first time it appears**, even if the Rambam explains it later (the reader is stuck now). A term may stand alone (`"text": ""`).
  **Put it on its word** with `at`: the exact words it explains, as they stand in that halacha, in the English (Touger, as the reader shows it: without his notes and [brackets]) and in the Hebrew (vowels don't matter; leave off a prefix letter: `"בית הפרס"` finds לבית הפרס). The reader then shows them with a dotted line, and a tap opens the meaning, instead of the term in the grey box: `"at": [{ "en": "s'gan", "he": "סגן" }]`. Pick the place the reader meets it (the first time, in that part of the halacha); the English may call it something else ("a bill of divorce" for *get*, "nullified" for *bitul*): use the English words. A term that explains two words gives each its own: `"at": [{ "en": "s'gan", "he": "סגן", "term": "S'gan: the kohen gadol's deputy." }, { "en": "the priest anointed to lead the army at war", "he": "משוח מלחמה", "term": "Anointed for war: the kohen who speaks to the army before battle." }]`. Words you can't find (an idea the text never names, like *miggo* in most halachos) get no `at`, and the term stays in the box. `check` makes sure every word is there.

  **Sources**: when a note brings a reason from beyond the Rambam's own words (the Gemara, or another place in the Rambam), give its source: `"src": "Bava Metzia 3a"` (the label shown, at the note's end) and `"ref": "Bava Metzia 3a:18"` (the Sefaria ref it opens: the line that says it, not the whole page; it opens in the app's bubble, which shows 12 lines, and `check` warns above that). **Only a source you have checked**: open it and find the words that say what the note says. A wrong source does more harm than none. No source for a word's meaning or a step that follows from the text itself. `check` makes sure every ref opens on Sefaria. (The server's AI, for chapters not written ahead, gives no sources: they can't be checked.)

  **Where**: the note's key says which stretch of text it's on (`"4.2"`: halacha 4, part 2; `"4"`: the whole halacha), and `on` puts it on its words. Words `check` can't find are an error; if the English and Hebrew can't both be matched, leave `on` out and the note shows in a box after its part.

  **Old notes** (written before 27 Dec 2026) have no `q`; `check` warns about each. Every run, after writing its new day, **upgrades the earliest two upcoming days that still warn**: each old note rewritten question first with `q` and `on`, or dropped if it only repeats the text or answers no real question. From 8 Jan 2027 (`QUESTION_FIRST_FROM` in `batch.mjs`) a note without `q` is an error.
- **takeaways**: 3 or 4 rules the reader walks away with, shown in a box at the chapter's end. Each must be **got at a glance**: if it takes a second read or a moment's thought, it fails. One idea each, **12 words or fewer**, everyday words, no Hebrew terms or legal jargon, "you" is fine ("Admit part of a claim, and you must swear about the rest."; "No oath if the claimer himself isn't sure."). The chapter's main rules, not a summary of every halacha.
- **examples** (rare, maybe once a week): only where the Rambam counts something out (dividing money, counting days or measures), a small table that shows the steps. The last row is the result (shown bold, as a total), so a table of shares ends with an "In all" row. An order or a sequence (who inherits first, the steps of a procedure) takes `"list": true`: no total row, read left to right. Keep it to a few rows.
- **splits**: for every halacha with more than one English paragraph, the Hebrew start of English paragraphs 2, 3, … (as many as paragraphs minus one): the first 3 to 6 Hebrew words where the Hebrew that paragraph translates begins, copied exactly from the Hebrew (no vowels needed), in order. If a paragraph has no clear start in the Hebrew (the translator's own addition, or a sentence carried over), give "" for it. The splits also number the parts (4₁, 4₂), so make them where the topic really turns, as a printed edition does.

## 4. Chumash

Add a line to `data/guides/chumash.json` for each key `plan` lists
("Vayigash 3"), in the existing style: one or two sentences, about 25 to 35
words, telling what happens in that day's aliyah, plainly, with the Hebrew
names the app uses (Yosef, Yaakov, Binyamin). Look at the neighbouring lines
and match them.

## 4½. Reminder teasers

The phone's reminder for one section shows where you are on top ("Chumash · Vayechi, Rishon") and
a teaser below. A reminder for several sections shows a line for each ("Miketz · Yosef rules over
Egypt.", "Tanya · …", "Rambam · …"). Add one to `data/guides/reminders.json` for everything written this batch:
`chumash` by "Parsha N", `rambam` by chapter (as `plan` shows it; the reminder uses the day's first
chapter), `tanya` by the same key as `WRITTEN`.

- **4 to 9 words**, one short sentence: the hook of the day, so the reminder makes you want to open it.
- Chumash: what happens ("Yaakov's dream of the ladder."). Rambam: the rule or question, in everyday
  words ("When can a court punish without witnesses?"). Tanya: the idea in plain words ("Your soul has
  ten powers, like the sefiros above.").
- About the day's whole portion, not one halacha or one moment pulled out of it.
- Rambam: when a new Hilchos starts that day, say so first ("Hilchos Nachalos begins: who inherits
  first."), by its Hebrew name, as the app shows it.
- Plain, the way a person says it: no teasing questions, no "from X to Y", no copywriter tricks.
- Understood in one read: no Hebrew term without its meaning, no jargon. Never repeats the top line.
- Calm: no "!", no emojis, no "Don't miss", no guilt. Strictly from the text, like everything else.

## 4¾. Quizzes

Each section's Review (Chumash, Rambam on each track, Tanya) has two levels:
**Quick review** (4 questions on the main points) and **Deep dive** (6 that test
understanding). `quizzes` lists each one by its key, exactly as the app asks for it.

`node batch.mjs quiz "<key>"` prints the passage, exactly as the quiz server reads
it (for Chumash, the verses then Rashi). Write the questions into a scratch file
(outside the repo, e.g. `/tmp/q.json`), a list of:

```json
[{ "question": "…", "options": ["…", "…", "…", "…"], "correctIndex": 0, "explanation": "…", "quote": "…" }]
```

Write one or two more than the level keeps, then
`node batch.mjs quiz-save "<key>" /tmp/q.json` checks them and saves the quiz. It
names any question it drops; fix and save again until it saves.

The rules (the same the server's AI is given, in `api/quiz.js`):
- Answerable from the passage alone, never from outside knowledge.
- **quote**: 5 to 25 words in a row copied exactly from the passage that show the answer is right (`quiz-save` checks it's really there).
- Exactly 4 options, one right. Wrong options tempt someone who skimmed but are clearly wrong to someone who read carefully. No "all/none of the above".
- The 4 options alike in length, grammar and detail; the right one never the longest or most carefully worded (sometimes the shortest).
- **explanation**: 1 or 2 warm, plain sentences that teach why the answer is right, pointing back to the text.
- Spread across the whole passage, in the order it's learned. Write respectfully, as the passage does ("G-d" if it writes that).
- **Names and words a Chabad learner says**, never the translation's English: Yosef, Yaakov, Yehudah, Binyamin, Reuven, Shimon, Menashe, Moshe, Dovid, Eliyahu, Hashem; mitzvos, tzedakah, teshuvah, Shechinah, Olam Haba, Gan Eden, Moshiach, nefesh Elokis, nefesh habehamis. Only the quote keeps the text's own words. (`quiz-save` and the server also swap the common ones automatically, `hebrewNames` in `api/_lib/quiz-core.js`, but write them right in the first place.)
- **Plain English.** Never copy the translation's stiff words ("effulgence", "apprehend", "whelp", "dumfounded"); say what it means simply.
- **Worth asking.** The point of the story, the reason behind it, the idea or the law, and for Chumash what Rashi adds. No trivia, and no question whose answer just repeats the question's wording. The test: if someone who never learned the portion could guess it from common sense, rewrite it.
- **Real wrong options:** things a reader could mix up (another detail from the same passage, a near-miss of the idea), never silly ones ("take all the brothers as slaves").
- **Quality over speed.** Read the whole passage (and Rashi) before writing a day's quizzes, write 6 for a quick review and keep the best 4. A tired, rushed quiz is worse than none: if a long run gets sloppy, stop and leave the rest for the next run (the app's AI covers it).
- Quick: the turning points of what happened and why, what the law is and its reason, the central idea; for Chumash at least one on Rashi; simple wording.
- Deep: why something is so; for Chumash, what Rashi is bothered by and how he answers; for Tanya, the reasoning and the analogies; for Rambam, how similar cases differ and why. Wrong options close but wrong.

## 4⅞. Hayom Yom and Sefer HaMitzvos: our own English

These are translations people rely on to learn, written by AI, so (the owner, Dec 2026) they must be
**accurate first**, and also **plain and easy to follow**: a stiff, word-for-word translation doesn't do the job
either. `plan` lists each day's Hayom Yom and Sefer HaMitzvos, ✓ written or ✗ to write.

**Never copy a published translation.** Kehot's (Chabad.org's) Hayom Yom and Sefer HaMitzvos, and Rav Kafich's,
are copyrighted. Translate from the original yourself. Rabbi Nataf's English (CC0, on Sefaria) may be read to compare
meaning, never copied or followed word for word.

### Hayom Yom (`data/hayom-yom.json`)

`node batch.mjs hayom "Tevet_26"` prints the day's original (Yiddish or Hebrew, the `he` field) and its old English.
Rewrite the `en` field:
- **Check every sentence against the original.** Nothing left out, nothing added. Anything added to help the reader
  goes in [square brackets], short ("[the Rebbe Rashab]"). A term the reader needs may be explained in a few words
  where it first appears ("at a yechidus, a private meeting with the Rebbe").
- **True to the text's form and wording, while still understandable** (the owner, 24 Dec 2026). A statement stays a
  statement: never turn it into a question and answer ("Why is it the custom…? …" for "As for the custom…, the reason
  is…"). Keep the original's order of sentences and ideas; don't add a framing line the original doesn't have. Follow
  the original's own words where plain English allows; smooth only what would be stiff or unclear.
- **Add nothing unless you're sure it's right** (the owner, 24 Dec 2026). A bracketed name, explanation or reason goes
  in only when it is certain (e.g. the speaker named by the text itself, a standard meaning of a term). If unsure, leave
  it out and list it in the PR for the owner. Check who is speaking in nested stories: the voice is the Frierdiker
  Rebbe's, so "אאמו"ר" / "דער טאטע" = the Rebbe Rashab, "אאזמו"ר" = the Rebbe Maharash (2 Shvat was once wrong).
- **Plain, smooth English**, the way it would be said, not word for word: "people versed in Torah", never "those who
  know books" (yodei sefer). Short sentences where the original allows.
- The words a Chabad learner says: Hashem, davening, Chassidus, mitzvos, the Rebbe, the Alter Rebbe, the Tzemach Tzedek;
  verses and Sages' sayings translated, with the source in brackets when the original gives one.
- The same paragraphs as the original (a blank line between them).
- No notes about the text ("[This is a correction…]"), no "translator", no footnotes. Don't explain Nittel as
  "Christmas Eve" (the owner: inappropriate); leave it as Nittel.
- **Never change `he`** (`check` compares it with main and fails if it changed).
- Mark the day `"checked": true`. Write the file the way it is stored, compact on one line:
  `node -e "const f='../data/hayom-yom.json',d=JSON.parse(require('fs').readFileSync(f));/* edit d */require('fs').writeFileSync(f,JSON.stringify(d))"`.

### Sefer HaMitzvos (`data/sefer-hamitzvos.json`)

`node batch.mjs shm "N10"` prints a mitzvah's Hebrew (Ibn Tibbon, Warsaw 1883, from Sefaria), sentence by sentence,
and Nataf's English to compare with. Add an entry, keyed by the mitzvah's id, after the last one:

```json
"P209": {
 "name": "To honor Torah scholars",
 "verse": "“Rise before the aged and honor the face of the elder” (Vayikra 19:32)",
 "digest": "We must honor Torah scholars and stand up for them. A student owes his own teacher even more: …",
 "where": "Parshas Kedoshim · Rambam, Laws of Torah Study, chapters 5–6",
 "en": ["We are commanded to honor the wise, …", "This mitzvah applies to everyone …"],
 "he": ["…the Hebrew of paragraph 1…", "…the Hebrew of paragraph 2…"],
 "changes": ["The old printing has “chapter 1” (בא׳ ממציעא). The laws are in chapter 4 of Bava Metzia (daf 58b)."]
}
```

- **name**: the mitzvah in a few plain words ("Not to hurt others with words").
- **verse**: the verse it comes from, in English, with the book's Hebrew name ("Vayikra 25:17").
- **digest**: our own short summary, **under about 45 words**: what the mitzvah is, plainly, with an example and its
  reason or conditions where the text gives them. Short, not a long explanation (the owner: the real reader wants an
  accurate, plain translation and a short summary, not a long spiel).
- **where**: "Parshas X · Rambam, Laws of Y, chapter N" (where the Torah says it, and where the Rambam gives its laws).
- **en**: the whole text in smooth English ("We are commanded to…", "We are forbidden to…"), every sentence of the
  Hebrew, in a few paragraphs cut at sentence ends. Explain jargon in plain words (a kohen "becomes impure" means he
  attends the burial). Sources the Rambam names stay in the text, in parentheses ("(Bava Metzia 33a)"). No footnotes.
- **he**: the Warsaw Hebrew, split into the same paragraphs as `en`, with punctuation added and abbreviations written out
  where it helps (אע"פ → אף על פי) and **nothing else changed**. Leave out the source note Sefaria adds at the end,
  and the printer's glosses in parentheses marked with a star, "(*…)".
- **changes**: only if the Hebrew had to change beyond that (a misprint fixed, a later gloss left out): one plain line each.
  `node batch.mjs shm-hebrew "N10"` lists every difference from the Warsaw text; each must be covered here.
- Words like מן הדין ("worked out by reasoning", a kal vachomer) are easy to get wrong: read the whole passage first.
- Write the file the way it is stored: `JSON.stringify(d, null, 1) + '\n'`.

`check` makes sure each written mitzvah has every field, its `en` and `he` line up, its `where` has the right form, and its
Hebrew is the Warsaw text (except what `changes` explains).

## 5. Check, test, and put it live

```
node batch.mjs check --days 14     # must end "0 errors"
for t in test test:api test:place test:look; do npm run -s $t; done   # all must pass
```

(`test:app` has one test that fails in this workspace but passes on GitHub; GitHub's **tests** check on the pull
request runs every set and is the one that counts.)

`check` also runs every new or changed quiz for those days through the server's checks again,
against the passage as it reads today (`--all-quizzes` re-checks every one; Sefaria refuses long bursts, and `check`
waits and tries again a few times before it gives up). `check` tests every Tanya cut, every Rambam split, note and heading against the
real text. Fix every error it reports; warnings are worth a look (a piece too
long, a bridge too long). If an error can't be fixed, drop that entry: the
server's AI covers the day.

### 5½. The second check: an independent Claude reads it all again

`check` proves the pieces fit the text; it can't tell a wrong meaning. So before committing, give everything written
this run to **a second Claude that didn't write it** (a subagent: the Agent tool, general-purpose), section by section,
with only the source text and what we wrote, never your reasoning. Ask it to report, for each item:
- **error**: a wrong meaning, a sentence left out or added, a claim the text doesn't make, a wrong source, a quiz whose
  marked answer is wrong or whose wrong options could also be right;
- **unclear**: something a beginner would misread or have to read twice;
- **small**: wording.

For Rambam notes, also ask it, for each note, reading it cold as a learner who just read that halacha: (1) would a learner really stop here and ask this `q`? (2) does the Rambam already answer it in the text? (3) does the `text` answer the `q`, in plain words, in one read? (4) open the `ref`: does the source say this? A note that fails (1), (2) or (4) is an **error** (drop it or fix it); (3) is **unclear**. Also ask it where in the chapter a learner would get stuck and has **no** note: add one where a commentary answers it.

What to give it: Hayom Yom, the original and our English; Sefer HaMitzvos, the Warsaw Hebrew and our entry; Tanya, the
portion (`batch.mjs tanya`) and our intro, recap, summary, bridges and titles; Rambam, the chapter with its commentaries
(`batch.mjs rambam --comm`) and our entry; Chumash and the quizzes, the passage (`batch.mjs quiz`) and what we wrote.
Fix every **error** and **unclear** (when it's right: check against the text yourself), take the **small** ones you
agree with, then run `check` again. If it still finds an error in an item after one round of fixes, **drop that item**
(leave it unwritten: the next run, or the server's AI, covers it). List its findings and what you did in the pull request.

### 5¾. Put it live

Then, only if `check` shows 0 errors, the tests pass and the second check's errors are all fixed or dropped:
1. Commit (only the data files in the table above, including `data/quizzes/`) with a message like "Guide batch: 24 Dec, Tanya …, Rambam …, 8 quizzes", ending with the session's attribution lines.
2. Push the branch and open a pull request to `main`. The pull request's description is the owner's record, so make it readable:
   - first, a few plain lines: which days, what was written, the `check` result, the second check's findings and fixes, anything worth a look;
   - then the output of `node batch.mjs digest --from <first day written> --days <days written>`, which shows everything written in plain reading form (guides, titles and bridges, notes, reminder lines, and the quizzes with the right answers marked);
   - if the description would pass about 60,000 characters (a big catch-up), put the digest in comments on the pull request instead, one day per comment.
3. Add the owner (`Mendym321`) as the pull request's assignee. On the pull request, Vercel posts a **Preview** link: the app with this batch in it, to see the guides as a reader will.
4. **Merge it yourself** (the owner's decision, 22 Dec 2026), once GitHub's **tests** check on the pull request is green and it has no conflict:
   `gh api -X PUT repos/Mendym321/chitas/pulls/<n>/merge -f merge_method=merge`. Wait for the check with
   `subscribe_pr_activity`, not a sleep loop. Merging puts the batch live; a written day only shows on its own date
   (one week ahead for offline saving), so the owner can still read the pull request and stop a mistake in time.
5. Report the link, and say it's live.

**Don't merge, and say so at the top of the pull request**, if any of these holds: `check` has an error; a test fails
(on GitHub or here); the second check found an error you couldn't fix; anything was changed outside the data files named
above; the batch rewrites a day that has already passed. Then leave it open for the owner, and say exactly what failed.
If an earlier batch's pull request is still open, merge or fix that first (they touch the same files).

Never: change app code, settings or other files; skip the check or the second check; merge with anything failing;
rewrite guides already written for past days.

## 6. The reminder check (every run)

The phone schedules its own reminders, so a run can't send a real one. It checks
what they depend on instead:
- `npm run -s test` (in tools/) includes the reminder tests (`test-reminders.mjs`): they must pass.
- https://chitas.vercel.app/data/guides/reminders.json is live and has a teaser for tomorrow's
  Chumash aliyah, first Rambam chapter (3-chapter track) and Tanya portion (the keys `plan` shows).

Report a problem plainly if either fails; otherwise say nothing about it.

## 7. Spot checks against Chabad.org (weekly)

Chabad.org has Kehot's translations of Hayom Yom and Sefer HaMitzvos, a good yardstick for accuracy. It can't be opened
from the runs (it blocks automated access, and we never get around that), so the owner checks by hand:
- In the **Sunday** run, pick at random one Hayom Yom day and one Sefer HaMitzvos mitzvah written in the past week, and
  end the run's reply with them: the day or mitzvah, its date, and our English, asking the owner to paste Chabad.org's
  version (text or a screenshot) in that thread.
- When they do, compare meaning only, sentence by sentence (never copy their wording): did we get anything wrong, leave
  anything out, or make it harder to follow? Fix our entry if needed, and turn what's learned into a short rule under
  **Lessons** below, in a pull request for the owner.

### Lessons

- Explain jargon plainly, and give the halachic conditions in the summary (Sefer HaMitzvos, from N195 and P37, Dec 2026).
- Hayom Yom: keep the original's form (17 Teves had a statement made into a question; the owner flagged it, Dec 2026).
  Yiddish "האלט האבן" = to be fond of / love ("האב איך ניט האלט" = "I am not fond of them", not "I don't think much
  of them").
- Hayom Yom: smooth meaning over word-for-word ("people versed in Torah", not "those who know books"); no notes about the
  text itself (Dec 2026).
- Hayom Yom: a bracket that says what "it" or "this" means is an interpretation, so it needs the same care as any
  addition. 27 Teves "when it is not so" first got "[and we haven't made the material spiritual]"; the poor man's
  offering that follows shows it means we lack material things (spot check, 27 Dec 2026). Read the next sentence
  before deciding what a vague word refers to.
- Sefer HaMitzvos: our Hebrew (Ibn Tibbon, Warsaw) can differ from the version Chabad.org translates (N57 has no
  Makkos line, and "trees", not "fruit trees"). Translate our Hebrew; a difference like that is not an error.

## Chumash: no Rashi's questions (tried and dropped, Dec 2026)

A line before chosen Rashis, asking what in the verse Rashi answers (from Sifsei Chachamim), was tried for one
aliyah and taken out: it pulled the Chumash away from the app's aim, a clear daily Chitas. Deeper learning with
the mefarshim may come back later as something a reader turns on for themselves, never on by default.

## 8. The run log (every run): keep an eye on usage

Each run uses the owner's Claude plan, and a run that grows too long can use it up (an earlier weekly task was turned
off for that, Nov 2026). A run can't see its own token use or the plan's balance, so it records what it can measure.
Just before committing, add one line at the end of the table in `docs/batch-log.md`:

| Run date | Days written | Items | Second checks | Minutes | Result |

- **Days written**: e.g. "5 Jan" or "5–7 Jan"; **Items**: guides, quizzes, Hayom Yom days and mitzvos written, e.g.
  "Tanya 1, Rambam 4, Chumash 1, quizzes 8, Hayom Yom 1, mitzvos 3"; **Second checks**: how many subagents it started;
  **Minutes**: from the start time noted in section 1 to now; **Result**: "merged", or "left open: <why>".
- Compare with the last 7 lines. If this run took more than **twice their average**, or more than **120 minutes**,
  say so at the top of the run's reply to the owner, with the likely reason (a catch-up, Sefaria refusing, a long chapter).
- If a run is past about 120 minutes and still has whole days left, stop after the current day (section "Order of
  work"): the next run carries on.

The owner sees the plan's real usage in their Claude settings (Usage); this log is for spotting a run that grows.
