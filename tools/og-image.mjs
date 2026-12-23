// Draws the pictures a shared chitas.vercel.app/get link shows in WhatsApp,
// iMessage and the rest (its "link preview"), 1200 × 630 each.
//
// There are several, and the app's Share button picks one at random: each
// lives at its own address (/get/1, /get/2, ...), because chat apps remember a
// link's picture by its address. All of them open the same download page.
//   icons/og-share-N.png  /get/N (N = 1, 2, ... in the order of CARDS below);
//                         the plain /get link shows og-share-1.png
// (icons/og-share.png is the older single picture, kept for links already sent)
// To change a headline or add a picture, edit CARDS and run:
//   node tools/og-image.mjs
// then make sure get/N/index.html exists for every N (copy get/1/index.html
// and change the number in it), and SHARE_PICTURES in index.html matches.
//
// Drawn with satori (layout → SVG) and resvg (SVG → PNG), in the app's fonts,
// like the Review share cards in api/_lib/share-card.js.
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { readFile, writeFile } from 'node:fs/promises';

// Each picture: its layout ('phone' = the real app on a phone, 'tiles' = the
// four sections' tiles, as Today shows them), its headline (*a word* in
// stars is drawn in the app's gold), and for 'phone'
// which App Store screenshot fills the phone.
const CARDS = [
  { layout: 'phone', headline: 'Chitas, reimagined', shot: '1-today' },
  { layout: 'tiles', headline: 'Never lose track of your Chitas' },
  { layout: 'phone', headline: 'Start *learning* Chitas', shot: '6-review' },
  { layout: 'tiles', headline: 'Chitas that actually sticks' },
];
// A small line above the headline while the app is new ('' for none)
const KICKER = 'New on the App Store';

const W = 1200, H = 630;
const BG = '#F3ECDD', INK = '#1F1B16';
const C = { chumash: '#E0A030', tehillim: '#3F6FC0', tanya: '#8B54B0', rambam: '#5E8A3C' };
// Where the phone's screen sits in the App Store screenshots (1206 × 2622):
// its left and top edge, and its width
const SCREEN = { x: 146, y: 548, w: 918 };

const file = p => readFile(new URL('../' + p, import.meta.url));
const font = (f, name, weight) => file('fonts/' + f).then(data => ({ name, data, weight, style: 'normal' }));
const fonts = await Promise.all([
  font('BricolageGrotesque-ExtraBold.ttf', 'B', 800),
  font('DMSans-SemiBold.ttf', 'DM', 600),
]);

// A small piece of layout: h(style, ...children)
const h = (style, ...children) => ({ type: 'div', props: { style: { display: 'flex', boxSizing: 'border-box', ...style }, children } });
const t = (style, text) => ({ type: 'div', props: { style, children: text } });
const img = (src, w, ht, style = {}) => ({ type: 'img', props: { src, width: w, height: ht, style } });
const svg = s => 'data:image/svg+xml;base64,' + Buffer.from(s).toString('base64');

// The app icon: the four rings on their tile
const icon = svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="230" fill="#FBF7EF"/><g fill="none" stroke-width="70" stroke-linecap="round" transform="translate(512 512)">' +
  Object.values(C).map((c, i) => `<circle r="${400 - i * 92}" stroke="${c}"/>`).join('') + '</g></svg>');

// The four sections' own glyphs, taken from the app (SVG_ICONS in index.html)
const app = (await file('index.html')).toString();
const glyph = name => svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" color="#FFFFFF">' +
  app.match(new RegExp('\\n  ' + name + ":\\s+'([^']+)'"))[1] + '</svg>');
const check = color => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" stroke="${color}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`);

// Apple's "Download on the App Store" badge (developer.apple.com/app-store/marketing/guidelines)
const badge = svg((await file('icons/app-store-badge.svg')).toString());
const globe = svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="' + INK + '" stroke-width="1.6"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.6 3.9 5.8 3.9 9.5s-1.3 6.9-3.9 9.5c-2.6-2.6-3.9-5.8-3.9-9.5S9.4 5.1 12 2.5z"/></svg>');

// The left side, the same on every picture: what's new, the headline, the app
// as the App Store shows it, and where to get it
const BTN = 66;
const words = headline => h({ flexDirection: 'column', width: 540, flexShrink: 0 },
  KICKER ? h({ alignItems: 'center', gap: 10, marginBottom: 18 },
    h({ width: 12, height: 12, borderRadius: 6, background: C.chumash }),
    t({ fontFamily: 'DM', fontSize: 24, color: '#9A6A10', letterSpacing: 2, textTransform: 'uppercase' }, KICKER)) : null,
  // The headline word by word, so a *starred* word can be gold
  h({ flexWrap: 'wrap', fontFamily: 'B', fontSize: 70, lineHeight: 1.02, letterSpacing: -2.2 },
    ...headline.split(' ').map((w, i, all) => t({ color: /^\*.*\*[,.]?$/.test(w) ? '#C98A1E' : INK, marginRight: i < all.length - 1 ? 18 : 0 }, w.replace(/\*/g, '')))),
  h({ alignItems: 'center', gap: 18, marginTop: 36 },
    img(icon, 64, 64, { borderRadius: 14, boxShadow: '0 2px 8px rgba(0,0,0,.10)' }),
    t({ fontFamily: 'B', fontSize: 32, color: INK }, 'Chitas: Daily Learning')),
  // Apple's own badge (as Apple supplies it, not redrawn or changed), and
  // beside it the website, for everyone else, drawn to the same height
  h({ gap: 18, marginTop: 24 },
    img(badge, BTN * 119.66407 / 40, BTN),
    h({ height: BTN, alignItems: 'center', gap: 12, padding: '0 24px 0 18px', borderRadius: BTN * .17, border: '2px solid ' + INK },
      img(globe, 34, 34),
      t({ fontFamily: 'DM', fontSize: 28, color: INK }, 'On the web'))));

// The real app: a dark frame rising from the bottom edge, a screenshot's
// screen inside it (the whole screenshot, moved so only its screen shows)
const phone = async name => {
  const shot = 'data:image/png;base64,' + (await file(`docs/store/iphone-6.3/${name}.png`)).toString('base64');
  const PW = 430, PH = 560, BZ = 14, SW = PW - 2 * BZ, k = SW / SCREEN.w;
  return h({ position: 'absolute', right: 80, bottom: 0, width: PW, height: PH, padding: `${BZ}px ${BZ}px 0`, background: '#1A1714', borderRadius: '58px 58px 0 0', boxShadow: '0 10px 40px rgba(0,0,0,.18)' },
    h({ width: SW, height: PH - BZ, overflow: 'hidden', borderRadius: '44px 44px 0 0' },
      img(shot, 1206 * k, 2622 * k, { flexShrink: 0, marginLeft: -SCREEN.x * k, marginTop: -SCREEN.y * k })));
};

// The four tiles, two ticked, as Today shows them
const TILE = 216;
const tile = (name, sub, color, g, done) =>
  h({ position: 'relative', width: TILE, height: TILE * .82, borderRadius: 30, background: color, padding: 24, flexDirection: 'column', justifyContent: 'space-between', overflow: 'hidden' },
    h({ position: 'absolute', right: -30, top: 12, opacity: .2 }, img(glyph(g), 124, 124)),
    done ? h({ width: 48, height: 48, borderRadius: 24, background: 'rgba(255,255,255,.95)', alignItems: 'center', justifyContent: 'center' }, img(check(color), 28, 28))
         : h({ width: 48, height: 48, borderRadius: 24, border: '4px solid rgba(255,255,255,.85)' }),
    h({ flexDirection: 'column' },
      t({ fontFamily: 'B', fontSize: 33, color: '#fff', lineHeight: 1 }, name),
      t({ fontFamily: 'DM', fontSize: 19, color: 'rgba(255,255,255,.85)', marginTop: 6 }, sub)));
const tiles = h({ position: 'absolute', right: 60, top: (H - TILE * .82 * 2 - 18) / 2, flexDirection: 'column', gap: 18 },
  h({ gap: 18 }, tile('Chumash', 'With Rashi', C.chumash, 'torah', true), tile('Tehillim', "Today's kapitlach", C.tehillim, 'kinor', true)),
  h({ gap: 18 }, tile('Tanya', "Today's portion", C.tanya, 'flame', false), tile('Rambam', '1 or 3 chapters', C.rambam, 'books', false)));

for (const [i, c] of CARDS.entries()) {
  const card = h({ position: 'relative', width: W, height: H, background: BG, padding: '0 0 0 76px', alignItems: 'center' },
    words(c.headline), c.layout === 'phone' ? await phone(c.shot) : tiles);
  const png = new Resvg(await satori(card, { width: W, height: H, fonts })).render().asPng();
  const name = `icons/og-share-${i + 1}.png`;
  await writeFile(new URL('../' + name, import.meta.url), png);
  console.log(name, png.length, 'bytes');
}
