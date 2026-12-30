// Reproducer (2026-12-30): posting an AG covered call showed it twice for the
// poster. Firebase fires the local "value" listener as soon as push() is
// called, so N()'s listener has already put the post in t.adminPosts by the
// time B() resumes and unshifts the same post again (same id, two cards).
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const start = html.indexOf('async function B(e){if(!await h())');
let depth = 0, end = html.indexOf('{', start);
for (; end < html.length; end++) {
  if (html[end] === '{') depth++;
  else if (html[end] === '}' && --depth === 0) break;
}
if (start === -1) { console.log('FAIL: B() not found'); process.exit(1); }
const src = html.slice(start, end + 1);

let failures = 0;
function check(label, ok, detail) {
  console.log((ok ? 'PASS' : 'FAIL') + ': ' + label + (detail ? ' - ' + detail : ''));
  if (!ok) failures++;
}
async function run({ online = true, echo = 'before', reject = false }) {
  const t = { adminPosts: [{ id: 'old', ticker: 'HL' }] };
  let pushes = 0, saved = null, writes = null;
  const listener = v => { t.adminPosts = [{ ...v, id: 'KEY' }, { id: 'old', ticker: 'HL' }]; };
  const firebase = { database: () => ({ ref: () => ({ push: async v => {
    pushes++; writes = v;
    if (reject) throw new Error('denied');
    if (echo === 'before') listener(v);
    return { key: 'KEY' };
  } }) }) };
  const save = () => { saved = JSON.parse(JSON.stringify(t.adminPosts)); };
  const B = new Function('t', 'h', 'firebase', 'save', 'showToast', 'console', src + ';return B;')(
    t, async () => online, firebase, save, () => {}, { error() {}, warn() {}, log() {} });
  const post = { ticker: 'AG', type: 'cc', strike: 17, exp: 'Apr 16, 2027', kind: 'signal', delta: undefined };
  await B(post);
  return { t, pushes, saved, writes, post };
}
(async () => {
  const ids = r => r.t.adminPosts.map(p => p.id || p.ticker).join(',');
  let r = await run({ echo: 'before' });
  check('listener fires first: one card', ids(r) === 'KEY,old', ids(r));
  check('saved copy also has one', !!r.saved && r.saved.length === 2);
  check('one cloud write, id set on post', r.pushes === 1 && r.post.id === 'KEY' && !('delta' in r.writes));
  r = await run({ echo: 'none' });
  check('listener has not fired: still added', ids(r) === 'KEY,old', ids(r));
  r = await run({ online: false });
  check('Firebase unavailable: added locally', ids(r) === 'AG,old' && r.pushes === 0, ids(r));
  r = await run({ reject: true });
  check('rejected write: not added', ids(r) === 'old', ids(r));
  process.exit(failures ? 1 : 0);
})();
