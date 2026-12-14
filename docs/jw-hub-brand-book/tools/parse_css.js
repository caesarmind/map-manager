// JW Hub-ის სტილების (styles-*.css) გაბრტყელება წესების სიად: [{media, sel, decl}]
// გამოყენება: node parse_css.js styles.css rules.json
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const out = [];
let i = 0;
const n = src.length;

function skipComment() {
  if (src.startsWith('/*', i)) { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; return true; }
  return false;
}
// კითხულობს chars-იდან რომელიმე სიმბოლომდე (ფრჩხილებისა და ბრჭყალების გათვალისწინებით)
function readUntil(chars) {
  let s = '', depth = 0, q = null;
  while (i < n) {
    const c = src[i];
    if (q) { s += c; if (c === q && src[i - 1] !== '\\') q = null; i++; continue; }
    if (c === '"' || c === "'") { q = c; s += c; i++; continue; }
    if (skipComment()) continue;
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (depth === 0 && chars.includes(c)) return s;
    s += c; i++;
  }
  return s;
}
function parseBlock(media) {
  while (i < n) {
    while (i < n && /\s/.test(src[i])) i++;
    if (skipComment()) continue;
    if (src[i] === '}') { i++; return; }
    if (i >= n) return;
    const head = readUntil('{;}').trim();
    if (src[i] === ';') { i++; continue; }
    if (src[i] === '}') { i++; return; }
    i++; // '{'
    if (/^@(media|supports|layer|container)/.test(head)) {
      parseBlock(media ? media + ' && ' + head : head);
    } else if (head.startsWith('@') && /keyframes/.test(head)) {
      parseBlock(head);
    } else {
      const body = readUntil('}'); i++;
      out.push({ media, sel: head, decl: body.trim() });
    }
  }
}
parseBlock('');
fs.writeFileSync(process.argv[3], JSON.stringify(out));
console.log(out.length, 'rules ->', process.argv[3]);
