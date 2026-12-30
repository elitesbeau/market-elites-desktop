// Fix (2026-12-30): posting a signal showed it twice for the poster.
//
// firebase push() fires the local "value" listener (N) before B() resumes, so
// t.adminPosts already holds the post under its new key; B() then unshifted it
// again. The cloud always had one record. B() now skips the unshift when an
// entry with that id is already there. Offline and rejection paths unchanged.
//
// Idempotent marker: __post_once_v1__. indexOf + substring only (no
// String.replace), aborts without writing unless the anchor occurs exactly once.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, 'index.html');
const s = fs.readFileSync(file, 'utf8');

const MARKER = '__post_once_v1__';
if (s.includes(MARKER)) {
  console.log('already patched, nothing to do');
  process.exit(0);
}

const head = 'e.id=ref.key,t.adminPosts||(t.adminPosts=[]),';
const oldPush = 't.adminPosts.unshift(e)';
const tail = ',save(),showToast("Posted!","success")';
const anchor = head + oldPush + tail;
const newPush = '/* ' + MARKER + ' */t.adminPosts.some(p=>p.id===e.id)||' + oldPush;

const at = s.indexOf(anchor);
if (at === -1 || s.indexOf(anchor, at + 1) !== -1) {
  console.error('expected exactly 1 occurrence of the B() anchor, found ' + (at === -1 ? 0 : 'more than 1') + ' - aborting, nothing written');
  process.exit(1);
}

fs.writeFileSync(file, s.substring(0, at) + head + newPush + tail + s.substring(at + anchor.length));
console.log('done - 1 patch applied');
