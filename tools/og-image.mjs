// Draws the picture a shared chitas.vercel.app/get link shows in WhatsApp,
// iMessage and the rest (its "link preview"): icons/og-share.png, 1200 × 630.
// The real app on a phone (from the App Store screenshot), the headline, and
// the app as the App Store shows it. Run it again after changing anything:
//   node tools/og-image.mjs
// Drawn with satori (layout → SVG) and resvg (SVG → PNG), in the app's fonts,
// like the Review share cards in api/_lib/share-card.js.
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { readFile, writeFile } from 'node:fs/promises';

const W = 1200, H = 630;
const BG = '#F3ECDD', INK = '#1F1B16';
const HEADLINE = 'Chitas and Rambam, ready every day';
// A small line above the headline while the app is new ('' for none)
const KICKER = 'New on the App Store';
const SCREENSHOT = 'docs/store/iphone-6.3/1-today.png';   // 1206 × 2622
// Where the phone's screen sits in that screenshot (its left and top edge, its width)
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

// The app icon: the four rings on their tile
const RINGS = ['#E0A030', '#3F6FC0', '#8B54B0', '#5E8A3C'];
const icon = 'data:image/svg+xml;base64,' + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="230" fill="#FBF7EF"/><g fill="none" stroke-width="70" stroke-linecap="round" transform="translate(512 512)">' +
  RINGS.map((c, i) => `<circle r="${400 - i * 92}" stroke="${c}"/>`).join('') + '</g></svg>').toString('base64');

// Apple's "Download on the App Store" badge (developer.apple.com/app-store/marketing/guidelines)
const badge = 'data:image/svg+xml;base64,' + (await file('icons/app-store-badge.svg')).toString('base64');

// The two buttons' height, and a globe for the website's
const BTN = 64;
const globe = 'data:image/svg+xml;base64,' + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="' + INK + '" stroke-width="1.6"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.6 3.9 5.8 3.9 9.5s-1.3 6.9-3.9 9.5c-2.6-2.6-3.9-5.8-3.9-9.5S9.4 5.1 12 2.5z"/></svg>').toString('base64');

// The phone: a dark frame rising from the bottom edge, the screenshot's screen
// inside it (the whole screenshot, moved so only its screen shows)
const shot = 'data:image/png;base64,' + (await file(SCREENSHOT)).toString('base64');
const PHONE_W = 430, BEZEL = 14, SCREEN_W = PHONE_W - 2 * BEZEL, k = SCREEN_W / SCREEN.w;
const phone = h({ position: 'absolute', right: 90, bottom: 0, width: PHONE_W, height: 560, padding: `${BEZEL}px ${BEZEL}px 0`, background: '#1A1714', borderRadius: '58px 58px 0 0', boxShadow: '0 10px 40px rgba(0,0,0,.18)' },
  h({ width: SCREEN_W, height: 560 - BEZEL, overflow: 'hidden', borderRadius: '44px 44px 0 0' },
    img(shot, 1206 * k, 2622 * k, { flexShrink: 0, marginLeft: -SCREEN.x * k, marginTop: -SCREEN.y * k })));

const card = h({ width: W, height: H, background: BG, padding: '0 0 0 80px', alignItems: 'center' },
  h({ flexDirection: 'column', width: 560 },
    KICKER ? h({ alignItems: 'center', gap: 10, marginBottom: 18 },
      h({ width: 12, height: 12, borderRadius: 6, background: '#E0A030' }),
      t({ fontFamily: 'DM', fontSize: 24, color: '#9A6A10', letterSpacing: 2, textTransform: 'uppercase' }, KICKER)) : null,
    t({ fontFamily: 'B', fontSize: 68, color: INK, lineHeight: 1.02, letterSpacing: -2 }, HEADLINE),
    // The app: its icon and its name in the App Store
    h({ alignItems: 'center', gap: 18, marginTop: 40 },
      img(icon, 64, 64, { borderRadius: 14, boxShadow: '0 2px 8px rgba(0,0,0,.10)' }),
      t({ fontFamily: 'B', fontSize: 32, color: INK }, 'Chitas: Daily Learning')),
    // Where to get it: Apple's own badge (as Apple supplies it, not redrawn or
    // changed, with a quarter of its height clear around it), and beside it the
    // website, for everyone else, drawn to the same size and shape
    h({ gap: 18, marginTop: 26 },
      img(badge, BTN * 119.66407 / 40, BTN),
      h({ height: BTN, alignItems: 'center', gap: 12, padding: '0 22px 0 16px', borderRadius: BTN * .17, border: '2px solid ' + INK },
        img(globe, 34, 34),
        h({ flexDirection: 'column' },
          t({ fontFamily: 'DM', fontSize: 15, color: INK, lineHeight: 1.1 }, 'Or open it on the'),
          t({ fontFamily: 'DM', fontSize: 27, color: INK, lineHeight: 1.05 }, 'Web'))))),
  phone);

const svg = await satori(card, { width: W, height: H, fonts });
const png = new Resvg(svg).render().asPng();
await writeFile(new URL('../icons/og-share.png', import.meta.url), png);
console.log('icons/og-share.png', png.length, 'bytes');
