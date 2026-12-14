const parse = require('./xbfhdr.js');
const x = parse(process.argv[2]);
const b = x.b, S = x.strings;
let p = x.nodeStart; const n = b.readUInt32LE(p); p += 4;
const secs = []; for (let i=0;i<n;i++){ secs.push({node:b.readUInt32LE(p), pos:b.readUInt32LE(p+4)}); p+=8; }
const base = p; const secStart = i => base + secs[i].node;
const varint = (pos) => { let v=0, sh=0, q=pos; for(;;){ const c=b[q++]; v |= (c&0x7f)<<sh; if(!(c&0x80)) break; sh+=7; } return [v,q]; };
const hex = (pos) => { const B=b[pos],G=b[pos+1],R=b[pos+2],A=b[pos+3]; const h=v=>v.toString(16).padStart(2,'0'); return (A===255? '#'+h(R)+h(G)+h(B) : '#'+h(R)+h(G)+h(B)+' @'+Math.round(A/255*100)+'% (A='+h(A)+')'); };
const readValue = (pos) => { const t=b[pos]; switch(t){ case 0x01: return ['false',pos+1]; case 0x02: return ['true',pos+1]; case 0x03: return [b.readFloatLE(pos+1),pos+5]; case 0x04: return [b.readInt32LE(pos+1),pos+5]; case 0x05: return ['"'+S[b.readUInt16LE(pos+1)]+'"',pos+3]; case 0x08: return [hex(pos+1),pos+5]; default: return ['?type0x'+t.toString(16)+' '+b.slice(pos,pos+12).toString('hex'), pos+1]; } };
let q = secStart(0) + 19; const tables = [];
while (q < base + secs[0].pos) { const c=b[q]; if (c===0x0f){ const sec=b.readUInt16LE(q+1); q+=5; let cnt; [cnt,q]=varint(q); const ents=[]; for(let i=0;i<cnt;i++){ const key=b.readUInt16LE(q); q+=2; let off; [off,q]=varint(q); ents.push({key:S[key],off}); } tables.push({sec,ents}); } else if (c===0x0a){ tables[tables.length-1].name=S[b.readUInt16LE(q+2)]; q+=4; } else q++; }
for (const t of tables) { console.log('=== table sec', t.sec, t.name||'(root)', t.ents.length); for (const e of t.ents.sort((a,b)=>a.key.localeCompare(b.key))) { const pos=secStart(t.sec)+e.off; const nt=b[pos]; const type=b.readUInt16LE(pos+1); const [val]=readValue(pos+3); console.log(e.key.padEnd(32), 'type=0x'+type.toString(16), val); } }
