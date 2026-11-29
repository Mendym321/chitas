// Cutting a Tanya paragraph (Hebrew + English) into small pairs WITHOUT changing a word:
// a written guide says where each new piece starts (its first few words), and the
// ORIGINAL text is cut there. A start that can't be found is ignored.
// The app's copy of api/_lib/tanya-split.js (applySplits), for the pieces the app reads
// straight from Sefaria (the Tanya's title page, approbations and foreword).
// tools/test-tanya-split.mjs checks both copies give the same pieces.
(function () {
  const FN_OPEN = '', FN_CLOSE = '';   // footnote markers kept in the English (index.html)
  const MARK = /[֑-ֽֿ-ׇ]/;      // vowels + cantillation (not maqaf)
  const SPACE = /[\s־‐-―-]/;         // maqaf and dashes count as a space
  const DROP = /[^\p{L}\p{N}]/u;                    // anything else that isn't a letter or number
  function skeleton(text) {
    let s = '';
    const map = [];
    for (let i = 0; i < text.length; i++) {
      let ch = text[i];
      if (ch >= 'יִ' && ch <= 'ﭏ') ch = ch.normalize('NFKD')[0];
      if (ch === FN_OPEN) { const j = text.indexOf(FN_CLOSE, i); if (j !== -1) { i = j; continue; } }
      if (MARK.test(ch)) continue;
      if (SPACE.test(ch)) { if (s && s[s.length - 1] !== ' ') { s += ' '; map.push(i); } continue; }
      if (DROP.test(ch)) continue;
      s += ch.toLowerCase(); map.push(i);
    }
    return { s, map };
  }
  function findStart(text, sk, phrase, from) {
    const p = skeleton(String(phrase || '')).s.trim();
    if (p.length < 2) return -1;
    let k = sk.s.indexOf(p);
    while (k !== -1) {
      let at = sk.map[k];
      if ((k === 0 || sk.s[k - 1] === ' ') && at > from) {
        while (at > 0 && /[“"'‘(\[״]/.test(text[at - 1])) at--;
        return at;
      }
      k = sk.s.indexOf(p, k + 1);
    }
    return -1;
  }
  function applySplits(he, en, splits) {
    he = String(he || ''); en = String(en || '');
    if (!he || !en || !Array.isArray(splits)) return [{ he, en }];
    const heSk = skeleton(he), enSk = skeleton(en);
    const cuts = [{ h: 0, e: 0, heading: '' }];
    for (const sp of splits) {
      const last = cuts[cuts.length - 1];
      const h = findStart(he, heSk, sp && sp.he, last.h);
      const e = findStart(en, enSk, sp && sp.en, last.e);
      if (h > 0 && e > 0) cuts.push({ h, e, heading: String((sp && sp.heading) || '').trim(), title: String((sp && sp.title) || '').trim() });
    }
    return cuts.map((c, i) => {
      const next = cuts[i + 1];
      const piece = { he: he.slice(c.h, next ? next.h : undefined).trim(), en: en.slice(c.e, next ? next.e : undefined).trim() };
      if (c.heading) piece.heading = c.heading;
      if (c.title) piece.title = c.title;
      return piece;
    });
  }
  (typeof window !== 'undefined' ? window : globalThis).tanyaApplySplits = applySplits;
})();
