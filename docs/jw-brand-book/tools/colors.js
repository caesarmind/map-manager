const parse = require('./xbfhdr.js');
const x = parse(process.argv[2] || 'xbf/Colors.xbf');
const b = x.b, S = x.strings;
let p = x.nodeStart; const n = b.readUInt32LE(p); p += 4;
const secs = []; for (let i=0;i<n;i++){ secs.push({node:b.readUInt32LE(p), pos:b.readUInt32LE(p+4)}); p+=8; }
const base = p;
const secStart = i => base + secs[i].node;
const varint = (pos) => { let v=0, sh=0, q=pos; for(;;){ const c=b[q++]; v |= (c&0x7f)<<sh; if(!(c&0x80)) break; sh+=7; } return [v,q]; };
const hex = (pos) => { const B=b[pos],G=b[pos+1],R=b[pos+2],A=b[pos+3]; const h=v=>v.toString(16).padStart(2,'0'); return (A===255? '#'+h(R)+h(G)+h(B) : '#'+h(R)+h(G)+h(B)+' @'+Math.round(A/255*100)+'% (A='+h(A)+')'); };
const readValue = (pos) => { const t=b[pos]; switch(t){ case 0x01: return [{t:'bool',v:false},pos+1]; case 0x02: return [{t:'bool',v:true},pos+1]; case 0x03: return [{t:'float',v:b.readFloatLE(pos+1)},pos+5]; case 0x04: return [{t:'int',v:b.readInt32LE(pos+1)},pos+5]; case 0x05: return [{t:'str',v:S[b.readUInt16LE(pos+1)]},pos+3]; case 0x08: return [{t:'color',v:hex(pos+1)},pos+5]; default: throw new Error('unknown value type 0x'+t.toString(16)+' at '+pos); } };
// section 0: key tables
const palette = {}; const themes = {};
let q = secStart(0) + 19; // skip header
const keyTables = [];
while (q < base + secs[0].pos) {
  const c = b[q];
  if (c === 0x0f) { const sec = b.readUInt16LE(q+1); q += 5; let cnt; [cnt,q] = varint(q); const ents=[]; for(let i=0;i<cnt;i++){ const key=b.readUInt16LE(q); q+=2; let off; [off,q]=varint(q); ents.push({key:S[key], off}); } keyTables.push({sec, ents}); }
  else if (c === 0x0a) { const key = S[b.readUInt16LE(q+2)]; keyTables[keyTables.length-1].name = key; q += 4; }
  else q++;
}
// section 1 values by offset
for (const e of keyTables[0].ents) {
  let pos = secStart(1) + e.off; const nt = b[pos]; const type = b.readUInt16LE(pos+1); let val; [val] = readValue(pos+3);
  palette[e.key] = val;
}
// sections 2/3 sequential
for (const kt of keyTables.slice(1)) {
  const out = {}; let pos = secStart(kt.sec) + 3; const end = base + secs[kt.sec].pos;
  while (pos < end) {
    if (b[pos] === 0x14) { const type = b.readUInt16LE(pos+1); pos += 3; const obj = {type}; while (b[pos] !== 0x21) { const nt=b[pos]; const prop=b.readUInt16LE(pos+1); let val; [val,pos]=readValue(pos+3); obj[(nt===0x1e?'static:':nt===0x1a?'set:':nt===0x24?'theme:':'n'+nt.toString(16)+':')+'p'+prop.toString(16)] = val; } pos++; if (b[pos]===0x0a){ const key=S[b.readUInt16LE(pos+2)]; pos+=4; out[key]=obj; } }
    else { console.error('unexpected', b[pos].toString(16), 'at', pos); break; }
  }
  themes[kt.name] = out;
}
const fmt = v => v.t==='str' ? '→ '+v.v : v.t==='color' ? v.v : v.t+':'+v.v;
console.log('=== PALETTE (top-level) ===');
for (const k of Object.keys(palette)) console.log(k.padEnd(40), fmt(palette[k]));
for (const th of Object.keys(themes)) { console.log('=== THEME', th, '==='); for (const k of Object.keys(themes[th])) { const o=themes[th][k]; console.log(k.padEnd(36), Object.entries(o).filter(([kk])=>kk!=='type').map(([kk,v])=>kk+' '+fmt(v)).join(' | ')); } }
require('fs').writeFileSync(process.argv[3] || 'colors.json', JSON.stringify({palette, themes}, null, 1));
