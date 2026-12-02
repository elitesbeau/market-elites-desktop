// patch-holiday-expiry.js — __holiday_expiry_v1__
// Option expirations land on Friday unless that Friday is an NYSE full-close
// holiday, in which case they move to the prior trading day (Fri 1/1/2027 ->
// Thu 12/31/2026). Adds one shared helper, window.thetaAdjustExpiry, at the top
// of <head>, and routes every expiration-list generator's OUTPUT date through it.
// Loop cursors are untouched so +7 stepping stays on Fridays. Picker/default
// dates only — nothing that reads or writes stored positions is changed.
//
// Usage: node patch-holiday-expiry.js   (idempotent; asserts every anchor count)
// Uses indexOf+substring only — never String.replace with '$' in a replacement.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'index.html');
const MARK = '__holiday_expiry_v1__';
let html = fs.readFileSync(FILE, 'utf8');

if (html.indexOf(MARK) !== -1) {
  console.log('already applied (' + MARK + ' present) — no changes');
  process.exit(0);
}

const EOL = html.indexOf('\r\n') !== -1 ? '\r\n' : '\n';

// Guarded call: a missing helper (or no window at all, e.g. a Node harness) never breaks the page.
const G = x => '(typeof window!="undefined"&&window.thetaAdjustExpiry?window.thetaAdjustExpiry(' + x + '):' + x + ')';
const C = '/*' + MARK + '*/';

function count(s) {
  let n = 0, i = 0;
  for (;;) { i = html.indexOf(s, i); if (i === -1) return n; n++; i += s.length; }
}

function replaceAll(label, from, to, expected) {
  const n = count(from);
  if (n !== expected) throw new Error(`anchor "${label}": found ${n}, expected ${expected}`);
  let out = '', i = 0;
  for (;;) {
    const j = html.indexOf(from, i);
    if (j === -1) { out += html.substring(i); break; }
    out += html.substring(i, j) + to;
    i = j + from.length;
  }
  html = out;
  console.log(`patched ${label} x${n}`);
}

// ---- 1. Shared helper, first script in <head> ----
const HELPER = [
  '<script>',
  '/* ' + MARK + ' thetaAdjustExpiry(d): option expiry for a nominal Friday d. Returns a NEW Date stepped back',
  '   a day at a time while it is a weekend or an NYSE full-close holiday (rule-based, local time, time of day kept). */',
  '(function(){',
  'var cache={};',
  'function key(y,m,d){return y*10000+m*100+d}',
  'function nth(y,m,dow,n){var x=new Date(y,m,1);return 1+(dow-x.getDay()+7)%7+(n-1)*7}',
  'function lastMon(y,m){var x=new Date(y,m+1,0);return x.getDate()-(x.getDay()+6)%7}',
  'function holidays(y){',
  '  if(cache[y])return cache[y];',
  '  var h={};',
  '  function add(m,d){var x=new Date(y,m,d);h[key(x.getFullYear(),x.getMonth(),x.getDate())]=1}',
  '  function fixed(m,d,newYear){var w=new Date(y,m,d).getDay();',
  '    if(w===6){if(!newYear)add(m,d-1)}', // Sat -> Fri, except New Year's: NYSE stays open Dec 31
  '    else if(w===0)add(m,d+1);',
  '    else add(m,d)}',
  '  fixed(0,1,true);',
  '  add(0,nth(y,0,1,3));', // MLK
  '  add(1,nth(y,1,1,3));', // Presidents
  '  var a=y%19,b=Math.floor(y/100),c=y%100,dd=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),',
  '      hh=(19*a+b-dd-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-hh-k)%7,mm=Math.floor((a+11*hh+22*l)/451),',
  '      em=Math.floor((hh+l-7*mm+114)/31)-1,ed=(hh+l-7*mm+114)%31+1;',
  '  add(em,ed-2);', // Good Friday
  '  add(4,lastMon(y,4));', // Memorial
  '  if(y>=2022)fixed(5,19);', // Juneteenth
  '  fixed(6,4);',
  '  add(8,nth(y,8,1,1));', // Labor
  '  add(10,nth(y,10,4,4));', // Thanksgiving
  '  fixed(11,25);',
  '  return cache[y]=h}',
  'function closed(x){var w=x.getDay();return w===0||w===6||!!holidays(x.getFullYear())[key(x.getFullYear(),x.getMonth(),x.getDate())]}',
  'window.thetaAdjustExpiry=function(d){var r=new Date(d.getTime());for(var n=0;n<10&&closed(r);n++)r.setDate(r.getDate()-1);return r};',
  '})();',
  '</script>',
].join(EOL);

replaceAll('helper after <head>', '<head>' + EOL, '<head>' + EOL + HELPER + EOL, 1);

// ---- 2. _populateExpDropdown (#apExp, "Mon D") — both copies ----
replaceAll('_populateExpDropdown label',
  'var l=m[d.getMonth()]+" "+d.getDate();',
  C + 'var _hx=' + G('d') + ';var l=m[_hx.getMonth()]+" "+_hx.getDate();', 2);

// ---- 3. _handleAdminRoll weeklies — both copies ----
replaceAll('_handleAdminRoll weekly (label)',
  "fr.push({l:ms[d.getMonth()]+' '+d.getDate()+', '+d.getFullYear(),",
  C + "fr.push((function(x){return{l:ms[x.getMonth()]+' '+x.getDate()+', '+x.getFullYear(),", 2);
replaceAll('_handleAdminRoll weekly (value)',
  "v:(d.getMonth()+1)+'/'+d.getDate()+'/'+d.getFullYear()}),",
  "v:(x.getMonth()+1)+'/'+x.getDate()+'/'+x.getFullYear()}})(" + G('d') + ')),', 2);

// ---- 4. _handleAdminRoll __roll_exp_range_v1__ monthlies — both copies ----
replaceAll('_handleAdminRoll monthly',
  "if(tf>lw)fr.push({l:ms[tf.getMonth()]+' '+tf.getDate()+', '+tf.getFullYear(),v:(tf.getMonth()+1)+'/'+tf.getDate()+'/'+tf.getFullYear()})",
  "if(tf>lw){" + C + "var _ta=" + G('tf') + ";fr.push({l:ms[_ta.getMonth()]+' '+_ta.getDate()+', '+_ta.getFullYear(),v:(_ta.getMonth()+1)+'/'+_ta.getDate()+'/'+_ta.getFullYear()})}", 2);

// ---- 5. getExpDateOptions (minified): _add formats every weekly + monthly ----
replaceAll('getExpDateOptions _add',
  'const _add=function(x){',
  'const _add=function(x){' + C + 'x=' + G('x') + ';', 1);

// ---- 6. _showDatePrompt (8 weeklies) ----
replaceAll('_showDatePrompt',
  'fridays.push(new Date(d));',
  C + 'fridays.push(new Date(' + G('d') + '.getTime()));', 1);

// ---- 7. PEX estimated chain exps — both copies ----
replaceAll('PEX estimated exps',
  'exps.push(fri.toISOString().slice(0,10))',
  C + 'exps.push(' + G('fri') + '.toISOString().slice(0,10))', 2);

// ---- 8. Calc estimated chain (minified, expLabels:d.map) ----
replaceAll('calc estimated chain',
  'd.push(t.toISOString().slice(0,10))}return{price:n,name:i',
  C + 'd.push(' + G('t') + '.toISOString().slice(0,10))}return{price:n,name:i', 1);

// ---- 9. Ge() next monthly ----
replaceAll('Ge() next monthly',
  'return e.setDate(1+t+14),e.toISOString().slice(0,10)}',
  'return e.setDate(1+t+14),' + C + G('e') + '.toISOString().slice(0,10)}', 1);

// ---- 10. Xt() tx default expiry ----
replaceAll('Xt() next Friday',
  'return e.setDate(e.getDate()+t),e.toISOString().slice(0,10)}function updateTxTotal',
  'return e.setDate(e.getDate()+t),' + C + G('e') + '.toISOString().slice(0,10)}function updateTxTotal', 1);

fs.writeFileSync(FILE, html);
console.log('done — ' + count(MARK) + ' markers');
