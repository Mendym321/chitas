// Builds data/haftaros.json: each parsha's own haftorah, as Chabad reads it, from Hebcal's
// leyning data (@hebcal/leyning). Hebcal lists a Chabad haftorah only where Chabad differs from
// the Sephardi (and marks "same as Ashkenazi" where Chabad follows the Ashkenazi), so: its
// Chabad haftorah, else the Sephardi, else the one haftorah.
// The app needs this for a special Shabbos (Chanukah, Rosh Chodesh, the four parshiyos…), when
// the custom is to read the parsha's own haftorah too, and Hebcal's live service gives only the
// one read in shul. Run (from tools/):  npm i --no-save @hebcal/leyning && node make-haftaros.mjs
import { getLeyningForParsha } from '@hebcal/leyning';
import { parshiot } from '@hebcal/core';
import { writeFile } from 'node:fs/promises';

const DOUBLED = ['Vayakhel-Pekudei', 'Tazria-Metzora', 'Achrei Mot-Kedoshim', 'Behar-Bechukotai', 'Chukat-Balak', 'Matot-Masei', 'Nitzavim-Vayeilech'];
const out = { _about: 'Each parsha\'s own haftorah as Chabad reads it (Hebcal\'s Chabad, else Sephardi, else the one haftorah). Made by tools/make-haftaros.mjs; keys are Hebcal\'s parsha names.' };
for (const name of [...parshiot, ...DOUBLED]) {
  const l = getLeyningForParsha(name.includes('-') ? name.split('-') : name);
  const parts = [].concat(l.chabad || l.seph || l.haft || []);
  if (parts.length) out[name] = parts.map(x => x.k + ' ' + x.b + '-' + x.e);
}
await writeFile(new URL('../data/haftaros.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(Object.keys(out).length - 1, 'parshiyos');
