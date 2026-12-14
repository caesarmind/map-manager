// Pull Angular component style strings (styles:["..."]) out of a JS chunk
const fs = require('fs');
const s = fs.readFileSync(process.argv[2], 'utf8');
const filter = new RegExp(process.argv[3] || '.');
const out = [];
let idx = 0;
while ((idx = s.indexOf('styles:[', idx)) >= 0) {
  let i = idx + 8, strs = [];
  while (i < s.length) {
    while (/[\s,]/.test(s[i])) i++;
    if (s[i] === ']') break;
    if (s[i] !== '"' && s[i] !== "'" && s[i] !== '`') break;
    const q = s[i]; let j = i + 1, str = '';
    while (j < s.length && s[j] !== q) { if (s[j] === '\\') { str += s[j] + s[j + 1]; j += 2; } else { str += s[j]; j++; } }
    try { strs.push(q === '`' ? str : JSON.parse('"' + str.replace(/"/g, '\\"') + '"')); } catch (e) { strs.push(str); }
    i = j + 1;
  }
  const css = strs.join('\n');
  if (filter.test(css)) out.push(css);
  idx = i;
}
fs.writeFileSync(process.argv[4], out.join('\n\n/* ---- */\n\n'));
console.log(out.length, 'blocks,', out.join('').length, 'chars');
