const fs = require('fs');
function parse(file) {
  const b = fs.readFileSync(file);
  const magic = b.toString('latin1', 0, 3);
  const metadataSize = b.readUInt32LE(4), nodeSize = b.readUInt32LE(8);
  const major = b.readUInt32LE(12), minor = b.readUInt32LE(16);
  const offs = {};
  ['string','assembly','typeNs','type','property','xmlns'].forEach((k,i)=>{ offs[k] = Number(b.readBigUInt64LE(20+i*8)); });
  const hash = b.toString('latin1', 68, 132);
  const base = 12;
  let p = base + offs.string;
  const cnt = b.readUInt32LE(p); p += 4;
  const strings = [];
  for (let i=0;i<cnt;i++){ const len=b.readUInt32LE(p); p+=4; strings.push(b.toString('utf16le', p, p+len*2)); p+=len*2+2; }
  const stringsEnd = p;
  const readTable = (off, fields) => { let q = base+off; const c=b.readUInt32LE(q); q+=4; const rows=[]; for(let i=0;i<c;i++){ const r={}; for(const f of fields){ r[f]=b.readUInt32LE(q); q+=4;} rows.push(r);} return {rows, end:q}; };
  const asm = readTable(offs.assembly, ['kind','str']);
  const tns = readTable(offs.typeNs, ['asm','str']);
  const types = readTable(offs.type, ['flags','ns','str']);
  const props = readTable(offs.property, ['flags','type','str']);
  const xmlns = readTable(offs.xmlns, ['str']);
  return { b, magic, metadataSize, nodeSize, major, minor, offs, hash, strings, stringsEnd, asm, tns, types, props, xmlns, nodeStart: base+metadataSize };
}
module.exports = parse;
if (require.main === module) {
  const x = parse(process.argv[2]);
  console.log({magic:x.magic, metadataSize:x.metadataSize, nodeSize:x.nodeSize, ver:x.major+'.'+x.minor, offs:x.offs, stringsEnd:x.stringsEnd, nodeStart:x.nodeStart, fileLen:x.b.length});
  console.log('STRINGS', x.strings.length); x.strings.forEach((s,i)=>console.log(i, JSON.stringify(s)));
  console.log('TYPES'); x.types.rows.forEach((t,i)=>console.log(i, t.flags, x.strings[x.tns.rows[t.ns]?.str], x.strings[t.str]));
  console.log('PROPS'); x.props.rows.forEach((t,i)=>console.log(i, t.flags, t.type, x.strings[t.str]));
  console.log('XMLNS'); x.xmlns.rows.forEach((t,i)=>console.log(i, x.strings[t.str]));
  if (process.argv[3]) { const s = x.nodeStart; console.log('NODE HEX from', s); console.log(x.b.slice(s, s+parseInt(process.argv[3])).toString('hex').replace(/(..)/g,'$1 ').replace(/((?:.. ){32})/g,'$1\n')); }
}
