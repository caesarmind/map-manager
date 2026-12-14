const parse = require('./xbfhdr.js');
const x = parse(process.argv[2]);
const b = x.b; let p = x.nodeStart;
const n = b.readUInt32LE(p); p += 4;
const secs = []; for (let i=0;i<n;i++){ secs.push({node:b.readUInt32LE(p), pos:b.readUInt32LE(p+4)}); p+=8; }
const base = p;
console.log('sections', n, JSON.stringify(secs), 'base', base, 'end', x.nodeStart + x.nodeSize);
for (let i=0;i<n;i++){
  const s = base + secs[i].node, e = base + secs[i].pos, e2 = i+1<n ? base+secs[i+1].node : x.nodeStart+x.nodeSize;
  console.log(`--- section ${i} nodes [${s}..${e}) len ${e-s}; lineinfo len ${e2-e}`);
  const lim = parseInt(process.argv[3]||'99999');
  console.log(b.slice(s, Math.min(e, s+lim)).toString('hex').replace(/(..)/g,'$1 ').replace(/((?:.. ){32})/g,'$1\n'));
}
