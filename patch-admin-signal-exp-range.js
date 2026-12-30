// Fix (2026-12-30): the admin New Signal expiration dropdown (#apExp) only
// offered the next 12 Fridays, so an April 2027 covered call couldn't be posted.
//
// _populateExpDropdown (defined twice) now lists the next 53 weekly expirations
// (through Dec 31 2027 as of today, and it keeps rolling). Label and value both
// become "Apr 16, 2027": de() resolves a year-less date to the NEAREST year, so
// a bare "Jul 16" would have been stored as an already-expired 2026 date.
// Picker only - nothing that reads or writes stored positions is changed.
//
// Idempotent (__signal_exp_range_v1__). Aborts without writing on anchor mismatch.
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, 'index.html');
const MARKER = '__signal_exp_range_v1__';
let s = fs.readFileSync(file, 'utf8');
if (s.includes(MARKER)) { console.log('already patched, nothing to do'); process.exit(0); }

const edits = [
  [/(var o='<option value="">Select<\\\/option>';\r?\n  )for\(var i=0;i<12;i\+\+\)\{/g,
    (_, a) => a + '/* ' + MARKER + ' a full year of weeklies; the year is part of the value so de() never has to guess it */for(var i=0;i<53;i++){'],
  [/var l=m\[_hx\.getMonth\(\)\]\+" "\+_hx\.getDate\(\);/g,
    () => 'var l=m[_hx.getMonth()]+" "+_hx.getDate()+", "+_hx.getFullYear();'],
];
for (const [re, fn] of edits) {
  const n = (s.match(re) || []).length;
  if (n !== 2) { console.error('expected 2 matches, found ' + n + ' for ' + re + ' - nothing written'); process.exit(1); }
  s = s.replace(re, fn);
}
fs.writeFileSync(file, s);
console.log('patched both copies of _populateExpDropdown');
