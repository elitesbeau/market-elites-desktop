// Reproducer (2026-12-30): the admin New Signal expiration dropdown (#apExp)
// stops 12 Fridays out (~Mar 19 2027), so an April 2027 covered call can't be
// posted. PASS = every weekly expiration of 2027 is selectable, ascending, no
// duplicates, holiday-adjusted, and each stored value survives the app's own
// parser de() as the exact same date. That last part matters: de() reads a
// year-less "Jul 16" as the NEAREST year, i.e. 2026 = already expired.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function extractAll(name) {
  const out = [];
  for (let from = 0; ;) {
    const start = html.indexOf('function ' + name + '(', from);
    if (start === -1) return out;
    let depth = 0, j = html.indexOf('{', start);
    for (; j < html.length; j++) {
      if (html[j] === '{') depth++;
      else if (html[j] === '}' && --depth === 0) break;
    }
    out.push(html.slice(start, j + 1));
    from = j + 1;
  }
}
function pinned(y, m, d) {
  return class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(y, m, d, 10, 0, 0); }
    static now() { return new FixedDate().getTime(); }
  };
}
let failures = 0;
function check(label, ok, detail) {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + label + (detail ? ' - ' + detail : ''));
  if (!ok) failures++;
}
const helper = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1])
  .find(s => /window\.thetaAdjustExpiry\s*=(?!=)/.test(s) && s.length < 20000);
const iso = d => d && d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

function run(src, D, selected) {
  const win = {};
  new Function('window', 'Date', helper)(win, D);
  const el = { tagName: 'SELECT', value: selected || '', innerHTML: '' };
  new Function('document', 'Date', 'window', src + ';_populateExpDropdown();')({ getElementById: () => el }, D, win);
  const de = new Function('Date', extractAll('de')[0] + ';return de;')(D);
  const values = [...el.innerHTML.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]).filter(Boolean);
  return { win, html: el.innerHTML, values, dates: values.map(v => iso(de(v))) };
}

const copies = extractAll('_populateExpDropdown');
check('both copies found', copies.length === 2, String(copies.length));
copies.forEach((src, i) => {
  const n = 'copy #' + (i + 1) + ' ';
  const D = pinned(2026, 11, 30);
  const r = run(src, D);
  const want = [];
  for (const f = new Date(2027, 0, 8); f.getFullYear() === 2027; f.setDate(f.getDate() + 7)) want.push(iso(r.win.thetaAdjustExpiry(f)));
  const missing = want.filter(w => !r.dates.includes(w));
  check(n + 'all 2027 expirations', !missing.length, r.values.length + ' options, last ' + r.values[r.values.length - 1] + ', missing ' + missing.length + (missing.length ? ' (first ' + missing[0] + ')' : ''));
  check(n + 'nearest first', r.dates[0] === '2026-12-31', r.dates[0]);
  check(n + 'April 2027', ['2027-04-02', '2027-04-09', '2027-04-16', '2027-04-23', '2027-04-30'].every(x => r.dates.includes(x)));
  check(n + 'holidays moved', r.dates.includes('2027-03-25') && !r.dates.includes('2027-03-26') && r.dates.includes('2027-06-17') && !r.dates.includes('2027-06-18'));
  check(n + 'ascending, unique', r.dates.every((d, k) => !k || d > r.dates[k - 1]));
  check(n + 'none already expired', r.dates.every(d => d >= '2026-12-30'));
  const keep = r.values[15];
  const again = run(src, D, keep).html;
  check(n + 'rebuild keeps selection', !!keep && again.includes('value="' + keep + '" selected') && again.split(' selected').length === 2, keep);
  const later = run(src, pinned(2027, 8, 15)).dates;
  check(n + 'keeps rolling ~12 months', later[later.length - 1] >= '2028-09-01', 'from 2027-09-15 -> ' + later[later.length - 1]);
});
process.exit(failures ? 1 : 0);
