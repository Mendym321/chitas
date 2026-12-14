/**
 * Old iPhones (before iOS 16.4) can't read a regular expression with a
 * look-behind "(?<=…)" / "(?<!…)" or a named group "(?<name>…)". One such
 * pattern anywhere in a script and that whole script doesn't run, so the app
 * never starts there. This checks the pages and the app's scripts for them.
 * Run:  cd tools && npm test
 */
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const files = ['index.html', 'admin.html', 'support.html', 'privacy.html',
  ...readdirSync(new URL('js/', root)).filter(f => f.endsWith('.js')).map(f => 'js/' + f)];
const bad = /\(\?<(?:[=!]|[A-Za-z_$])/;
let failed = 0;
for (const f of files) {
  let text;
  try { text = readFileSync(new URL(f, root), 'utf8'); } catch { continue; }
  text.split('\n').forEach((line, i) => {
    if (bad.test(line) && !/^\s*(\/\/|\*)/.test(line)) { failed++; console.log(`  ✗ ${f}:${i + 1} uses (?<…), which old iPhones can't read:\n      ${line.trim()}`); }
  });
}
if (!failed) console.log(`  ✓ no look-behind or named groups in ${files.length} files`);
process.exit(failed ? 1 : 0);
