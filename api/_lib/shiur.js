// api/_lib/shiur.js
// PROTOTYPE: finds one day's audio shiur in Chabad.org's public podcast feed.
// Usage: /api/shiur?section=tanya&date=2026-12-09
//   (vercel.json sends /api/shiur to /api/sefaria-calendar?kind=shiur, which
//   runs this: the free plan allows 12 functions and the project has them all)
//   → { title, speaker, duration, url }   (url = the mp3 on Chabad.org's own server)
//
// Why this exists: Chabad.org's feed has no CORS header, so a web page may not
// read it directly. This function reads it on the server and passes on just
// the one entry the app needs. The audio itself is never copied here: the
// phone plays it straight from Chabad.org.
//
// Not for release without Chabad.org's written permission (their Terms §4–5).

// Each feed is one speaker's daily class. Only these addresses are ever fetched.
const FEEDS = {
  tanya:   { speaker: 'Rabbi Yehoshua B. Gordon', url: 'https://www.chabad.org/tools/rss/itunes/dailylessonrss_cdo/lesson/tanya/variant/21054' },
  chumash: { speaker: 'Rabbi Yehoshua B. Gordon', url: 'https://www.chabad.org/tools/rss/itunes/dailylessonrss_cdo/lesson/chumash/variant/21297' },
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Text between <tag> and </tag>, without a CDATA wrapper
const pick = (xml, tag) => {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m ? m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim() : '';
};
const unescape = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export default async function shiur(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET');

  const feed = FEEDS[req.query.section];
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(req.query.date || ''));
  if (!feed || !d) { res.status(400).json({ error: 'Bad section or date' }); return; }

  // The feed dates each class like "Wed, 9 Dec 2026 12:00:00 EST"
  const want = `${Number(d[3])} ${MONTHS[Number(d[2]) - 1]} ${d[1]}`;

  try {
    const r = await fetch(feed.url, { headers: { 'User-Agent': 'chitas-daily/1.0' } });
    if (!r.ok) { res.status(502).json({ error: 'Feed returned ' + r.status }); return; }
    const xml = await r.text();

    // Every <item>…</item> is one day's class; find the one for this date
    const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
    const item = items.find(it => pick(it, 'pubDate').includes(`, ${want} `));
    // Shabbos and Yom Tov have no class: say so, and let the page cache that answer too
    if (!item) {
      res.setHeader('Cache-Control', 's-maxage=3600');
      res.status(404).json({ error: 'No shiur for this day' });
      return;
    }

    const enc = item.match(/<enclosure[^>]*url="([^"]+)"/);
    const url = enc ? unescape(enc[1]) : '';
    if (!url.startsWith('https://')) { res.status(502).json({ error: 'No audio link' }); return; }

    // A day's class doesn't change once it's out: let Vercel keep the answer for a day
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=3600');
    res.status(200).json({
      title: unescape(pick(item, 'title')),
      speaker: feed.speaker,
      duration: pick(item, 'itunes:duration'),
      url,
    });
  } catch (e) {
    res.status(502).json({ error: "Couldn't reach Chabad.org" });
  }
}
