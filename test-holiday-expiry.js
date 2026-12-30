// Reproducer (2026-12-02): admin expiration dropdown offers "Jan 1" for the week
// of 12/28 — but Fri Jan 1 2027 is a market holiday, so that week's contracts
// expire Thu Dec 31. Same for Christmas (Fri 12/25/2026 -> Thu 12/24), and
// Juneteenth 2027 (Sat 6/19, observed Fri 6/18 -> June monthly is Thu 6/17).
//
// Extracts each expiration-list builder from the deployed index.html and runs
// it with "today" pinned. PASS = holiday Fridays are replaced by the prior
// trading day, and ordinary Fridays are untouched.
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function extractAll(name) {
  const out = [];
  let from = 0;
  for (;;) {
    const start = html.indexOf('function ' + name + '(', from);
    if (start === -1) break;
    let depth = 0, end = -1;
    for (let j = html.indexOf('{', start); j < html.length; j++) {
      if (html[j] === '{') depth++;
      else if (html[j] === '}') { depth--; if (depth === 0) { end = j + 1; break; } }
    }
    out.push(html.slice(start, end));
    from = end;
  }
  return out;
}

// Any helper the fix adds must be shared via window — pull it out of the page so
// extracted functions can see it. Runs every <script> that defines window.theta*Expiry*.
function pageWindow(DateCls) {
  const win = {};
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1])
    // "defines" = assigns it; call sites in other small scripts also mention the name but need a DOM
    .filter(s => /window\.theta\w*(Expir|Holiday)\w*\s*=(?!=)/i.test(s) && s.length < 20000);
  scripts.forEach(s => new Function('window', 'Date', s)(win, DateCls));
  return win;
}

function pinned(y, m, d) {
  const RealDate = Date;
  return class FixedDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(y, m, d, 10, 0, 0); }
    static now() { return new FixedDate().getTime(); }
  };
}

function stub(store) {
  return new Proxy(function () {}, {
    get(_, k) {
      if (k === 'innerHTML') return store.html || '';
      if (k === 'value') return store.value || '';
      if (k === 'options') return { length: 0 };
      if (k === 'tagName') return 'SELECT';
      return stub(store);
    },
    set(_, k, v) { if (k === 'innerHTML') store.html = v; if (k === 'value') store.value = v; return true; },
    apply() { return stub(store); },
  });
}

const optionValues = s => [...s.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]).filter(Boolean);
let failures = 0;
function check(label, values, mustHave, mustNot) {
  const missing = mustHave.filter(v => !values.includes(v));
  const bad = mustNot.filter(v => values.includes(v));
  const ok = values.length > 0 && !missing.length && !bad.length;
  console.log((ok ? 'PASS' : 'FAIL') + `: ${label} — ${values.length} opts` +
    (missing.length ? ` | missing ${missing.join(', ')}` : '') + (bad.length ? ` | has holiday ${bad.join(', ')}` : ''));
  if (!ok) failures++;
}

const D = pinned(2026, 11, 2); // Wed 2026-12-02
const win = pageWindow(D);

// 0) Direct unit check of the shared helper
{
  const iso = x => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  const fn = win.thetaAdjustExpiry;
  const cases = [
    ['2027-01-01', '2026-12-31', "New Year's"],
    ['2026-12-25', '2026-12-24', 'Christmas'],
    ['2027-03-26', '2027-03-25', 'Good Friday'],
    ['2027-06-18', '2027-06-17', 'Juneteenth observed (Sat 6/19)'],
    ['2026-07-03', '2026-07-02', 'July 4 observed (Sat 7/4)'],
    ['2027-12-31', '2027-12-31', 'Jan 1 2028 is Saturday: Dec 31 stays open'],
    ['2026-12-04', '2026-12-04', 'ordinary Friday'],
  ];
  if (typeof fn !== 'function') { console.log('FAIL: window.thetaAdjustExpiry not defined'); failures++; }
  else cases.forEach(([inp, want, why]) => {
    const [y, m, d] = inp.split('-').map(Number);
    const src = new D(y, m - 1, d, 15, 30, 0);
    const got = fn(src);
    const ok = iso(got) === want && got !== src && got.getHours() === 15 && got.getMinutes() === 30 && iso(src) === inp;
    console.log((ok ? 'PASS' : 'FAIL') + `: thetaAdjustExpiry ${inp} -> ${iso(got)} (want ${want}, ${why})`);
    if (!ok) failures++;
  });
}

// 1) Admin "add position" expiration dropdown (#apExp, "Mon D, YYYY" values)
extractAll('_populateExpDropdown').forEach((src, i) => {
  const store = {};
  const doc = { getElementById: () => stub(store) };
  new Function('document', 'Date', 'window', src + '; return _populateExpDropdown;')(doc, D, win)();
  check(`admin add-position _populateExpDropdown #${i + 1}`, optionValues(store.html),
    ['Dec 4, 2026', 'Dec 11, 2026', 'Dec 18, 2026', 'Dec 24, 2026', 'Dec 31, 2026', 'Jan 8, 2027'], ['Dec 25, 2026', 'Jan 1, 2027']);
});

// 2) Admin roll dialog (M/D/YYYY values, weeklies + monthlies to 24 months)
extractAll('_handleAdminRoll').forEach((src, i) => {
  const store = {};
  const doc = { getElementById: () => stub(store), querySelector: () => stub(store) };
  const fn = new Function('document', 'Date', 'window', src + '; return _handleAdminRoll;')(doc, D, win);
  try { fn({ ticker: 'HL', strike: 40, id: 'x' }); } catch (_) {}
  check(`admin roll _handleAdminRoll #${i + 1}`, optionValues(store.html || ''),
    ['12/4/2026', '12/24/2026', '12/31/2026', '1/8/2027', '6/17/2027', '7/16/2027'],
    ['12/25/2026', '1/1/2027', '6/18/2027']);
});

// 3) Position roll dropdown (ISO values)
extractAll('getExpDateOptions').forEach((src, i) => {
  const fn = new Function('Date', 'window', src + '; return getExpDateOptions;')(D, win);
  check(`position roll getExpDateOptions #${i + 1}`, optionValues(fn()),
    ['2026-12-04', '2026-12-24', '2026-12-31', '2027-01-08', '2027-06-17'],
    ['2026-12-25', '2027-01-01', '2027-06-18']);
});

// 4) Generic date prompt (_showDatePrompt, 8 weeklies)
extractAll('_showDatePrompt').forEach((src, i) => {
  const store = {};
  const modal = stub(store);
  const $ = () => modal;
  try { new Function('$', 'document', 'Date', 'window', src + '; return _showDatePrompt;')($, { getElementById: $ }, D, win)('x', () => {}); } catch (_) {}
  check(`date prompt _showDatePrompt #${i + 1}`, optionValues(store.html || ''),
    ['12/24/2026', '12/31/2026'], ['12/25/2026', '1/1/2027']);
});

// 5) Transaction-form default expiry (Xt -> next Friday) when today is Mon 12/28
const D28 = pinned(2026, 11, 28);
const win28 = pageWindow(D28);
extractAll('Xt').filter(s => /getDay/.test(s)).forEach((src, i) => {
  const v = new Function('Date', 'window', src + '; return Xt;')(D28, win28)();
  const ok = v === '2026-12-31';
  console.log((ok ? 'PASS' : 'FAIL') + `: tx default expiry Xt #${i + 1} — got ${v}, want 2026-12-31`);
  if (!ok) failures++;
});

process.exit(failures ? 1 : 0);
