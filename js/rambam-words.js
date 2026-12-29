// A Rambam guide's word note, on its word (see _rbPlaceWords in index.html):
// finds the note's exact words in a halacha's text as it's shown, and gives the
// text back with those words in a dotted-line <span> that opens the meaning.
// Tags and the translator's note numbers (buttons) are skipped, the Hebrew's
// vowels ignored, a Hebrew word may carry its prefix letters (לבית for בית); an
// English phrase must be whole words. Not found: null. `open` (optional): another
// opening <span …> for the words (the Tanya's quotes use it for their sources). Used by the app and by
// tools/batch.mjs check (which makes sure every written note's words are there).
function _rbMark(html, phrase, he, id, open) {
  if (!html || !phrase) return null;
  const NIK = /[\u0591-\u05BD\u05BF-\u05C7]/;
  const norm = c => {
    if (he) {
      if (c >= '\uFB1D' && c <= '\uFB4F') c = c.normalize('NFKD')[0];
      if (NIK.test(c)) return '';
      if (c === '\u05BE') return ' ';
    }
    if (/\s/.test(c)) return ' ';
    return c.replace(/[\u2018\u2019\u02BC`]/g, "'").toLowerCase();
  };
  let vis = '', drop = false;
  const map = [];
  const gap = at => { if (vis && !vis.endsWith(' ')) { vis += ' '; map.push(at); } };
  for (let i = 0; i < html.length; i++) {
    const c = html[i];
    if (c === '<') {
      // a translator's note number is a button: skipped whole
      if (html.startsWith('<button', i)) { const e = html.indexOf('</button>', i); i = e < 0 ? html.length : e + 8; }
      // (Likkutei Torah: a printed page number is skipped whole, and the drop-cap first word is a word of its own)
      else if (html.startsWith('<span class="lt-pg"', i)) { const e = html.indexOf('</span>', i); gap(i); i = e < 0 ? html.length : e + 6; }
      else {
        const e = html.indexOf('>', i);
        if (drop && html.startsWith('</span>', i)) { drop = false; gap(i); }
        if (html.startsWith('<span class="lt-drop"', i)) drop = true;
        i = e < 0 ? html.length : e;
      }
      continue;
    }
    if (c === '&') { const e = html.indexOf(';', i); if (e > i && e - i < 10) { vis += '\u00B7'; map.push(i); i = e; continue; } }
    const n = norm(c);
    if (!n || (n === ' ' && (!vis || vis.endsWith(' ')))) continue;
    vis += n; map.push(i);
  }
  const q = [...phrase].map(norm).join('').replace(/ +/g, ' ').trim();
  if (q.length < 2) return null;
  const LET = he ? /[\u05D0-\u05EA]/ : /[a-z0-9]/;
  for (let k = vis.indexOf(q); k !== -1; k = vis.indexOf(q, k + 1)) {
    const after = vis[k + q.length];
    if (after && LET.test(after)) continue;
    let w = k;
    while (w > 0 && LET.test(vis[w - 1])) w--;
    if (he ? !/^[והבכלמש]{0,3}$/.test(vis.slice(w, k)) : w !== k) continue;
    let s = map[w], e = map[k + q.length - 1] + 1;
    if (html[e - 1] === '&') e = html.indexOf(';', e) + 1;   // (ending on an escaped mark, &#39;: after the whole of it)
    if (he) while (e < html.length && NIK.test(html[e])) e++;   // the last letter's vowels too
    // each stretch of text between tags gets the line (a phrase can cross <b> and the translator's additions)
    open = open || '<span class="rb-w" data-w="' + id + '" role="button" tabindex="0" onclick="_rbWord(event,' + id + ')">';
    const mid = html.slice(s, e).split(/(<[^>]+>)/).map(x => !x || x[0] === '<' ? x : open + x + '</span>').join('');
    return html.slice(0, s) + mid + html.slice(e);
  }
  return null;
}
