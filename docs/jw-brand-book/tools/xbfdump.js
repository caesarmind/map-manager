const parse = require('./xbfhdr.js');
const KT = {0x8173:'ResourceDictionary',0x802a:'Color',0x8109:'SolidColorBrush',0x8034:'Double'};
const KP = {0x81dc:'Color',0x804e:'Opacity',0x82b0:'Source',0x82af:'MergedDictionaries',0x82b1:'ThemeDictionaries'};
const file = process.argv[2];
const x = parse(file); const b = x.b, S = x.strings;
const tname = id => (id & 0x8000) ? (KT[id]||('T'+(id&0x7fff).toString(16))) : ('t:'+(x.strings[x.types.rows[id]?.str]||('?'+id)));
const pname = id => (id & 0x8000) ? (KP[id]||('P'+(id&0x7fff).toString(16))) : ('p:'+(x.strings[x.props.rows[id]?.str]||('?'+id)));
let p = x.nodeStart; const n = b.readUInt32LE(p); p += 4;
const secs = []; for (let i=0;i<n;i++){ secs.push({node:b.readUInt32LE(p), pos:b.readUInt32LE(p+4)}); p+=8; }
const base = p; const keymap = {};
const varint = (pos) => { let v=0, sh=0, q=pos; for(;;){ const c=b[q++]; v |= (c&0x7f)<<sh; if(!(c&0x80)) break; sh+=7; } return [v,q]; };
const hex = (pos) => { const B=b[pos],G=b[pos+1],R=b[pos+2],A=b[pos+3]; const h=v=>v.toString(16).padStart(2,'0'); return (A===255? '#'+h(R)+h(G)+h(B) : '#'+h(R)+h(G)+h(B)+'@'+Math.round(A/255*100)+'%'); };
const f = pos => +b.readFloatLE(pos).toFixed(3);
function readValue(pos) { const t=b[pos]; switch(t){
  case 0x01: return ['false',pos+1]; case 0x02: return ['true',pos+1];
  case 0x03: return [f(pos+1),pos+5]; case 0x04: return [b.readInt32LE(pos+1),pos+5];
  case 0x05: return ['"'+S[b.readUInt16LE(pos+1)]+'"',pos+3];
  case 0x06: return ['thick('+[f(pos+1),f(pos+5),f(pos+9),f(pos+13)].join(',')+')',pos+17];
  case 0x07: return ['grid('+['auto','px','*'][b.readUInt32LE(pos+1)]+' '+f(pos+5)+')',pos+9];
  case 0x08: return [hex(pos+1),pos+5];
  case 0x09: { const len=b.readUInt32LE(pos+1); return ['"'+b.toString('utf16le',pos+5,pos+5+len*2)+'"', pos+5+len*2]; }
  case 0x0a: return ['v0a('+b.slice(pos+1,pos+5).toString('hex')+')',pos+5];
  case 0x0b: return ['enum('+b.readUInt16LE(pos+1).toString(16)+'='+b.readUInt32LE(pos+3)+')',pos+7];
  case 0x0c: return ['v0c('+b.slice(pos+1,pos+9).toString('hex')+')',pos+9];
  case 0x0d: return ['v0d('+b.slice(pos+1,pos+5).toString('hex')+')',pos+5];
  default: return ['?v'+t.toString(16)+'['+b.slice(pos,pos+10).toString('hex')+']', null]; } }
function readDeferred(sec, off) { const pos = base + secs[sec].node + off; const c=b[pos]; const pr=b.readUInt16LE(pos+1); const [v] = readValue(pos+3); const kind={0x1a:'',0x1b:'~',0x1e:'{StaticResource}',0x24:'{ThemeResource}'}[c] ?? ('?'+c.toString(16)); return kind+' '+v; }
let curDeferred = null;
function dumpSection(i) {
  let pos = base + secs[i].node; const end = base + secs[i].pos; let depth = 0; const out = []; curDeferred = null;
  const ind = () => '  '.repeat(depth);
  while (pos < end) {
    const c = b[pos]; let v; const km = keymap[i]; if (km && km[pos-(base+secs[i].node)]) out.push(ind()+'## '+km[pos-(base+secs[i].node)]); const at = process.env.POS ? `@${pos} ` : '';
    try { switch (c) {
      case 0x12: case 0x18: case 0x11: if (c===0x12 && b.readUInt16LE(pos+1) < x.xmlns.rows.length) { const idx=b.readUInt16LE(pos+1); const len=b.readUInt32LE(pos+3); const pre=b.toString('utf16le',pos+7,pos+7+len*2); out.push(ind()+at+`xmlns:${pre||'(default)'} = ${S[x.xmlns.rows[idx]?.str]}`); pos+=7+len*2; break; }
        { const pr=b.readUInt16LE(pos+1); let off; [off,pos]=varint(pos+3); let extra=''; if (curDeferred!==null && pr!==0x8075) { extra = ' -> '+readDeferred(curDeferred, off); } else { extra = ' -> section '+off; keymap[off]=keymap[off]||{}; } out.push(ind()+at+(pr===0x8075?'':'Setter ')+pname(pr)+' = (deferred @'+off+')'+extra); break; }
      case 0x00: { let nr; [nr,pos]=varint(pos+1); const refs=[]; for(let k=0;k<nr;k++){ refs.push(S[b.readUInt16LE(pos)]); pos+=2; } if (refs.length) out.push(ind()+at+'refs: '+refs.join(', ')); break; }
      case 0x1f: { const pr=b.readUInt16LE(pos+1); const src=b.readUInt16LE(pos+3); out.push(ind()+at+pname(pr)+' = {TemplateBinding '+pname(src)+'}'); pos+=5; break; }
      case 0x07: { const pr=b.readUInt16LE(pos+1); out.push(ind()+at+'-> '+pname(pr)+' = (object above)'); pos+=3; break; }
      case 0x01: out.push(ind()+at+'{scope'); depth++; pos++; break;
      case 0x03: { const idx=b.readUInt16LE(pos+1); const len=b.readUInt32LE(pos+3); const pre=b.toString('utf16le',pos+7,pos+7+len*2); out.push(ind()+at+`xmlns:${pre||'(default)'} = ${S[x.xmlns.rows[idx]?.str]}`); pos+=7+len*2; break; }
      case 0x0b: { const len=b.readUInt32LE(pos+1); out.push(ind()+at+'x:Class '+b.toString('utf16le',pos+5,pos+5+len*2)); pos+=5+len*2; break; }
      case 0x17: case 0x14: { out.push(ind()+at+'<'+tname(b.readUInt16LE(pos+1))+'>'); depth++; pos+=3; break; }
      case 0x15: case 0x16: { const t=b.readUInt16LE(pos+1); [v,pos]=readValue(pos+3); if(pos===null) throw 1; out.push(ind()+at+'<'+tname(t)+' = '+v+'>'); depth++; break; }
      case 0x21: depth--; out.push(ind()+at+'</>'); pos++; break;
      case 0x13: out.push(ind()+at+'['+pname(b.readUInt16LE(pos+1))+']'); depth++; pos+=3; break;
      case 0x02: depth--; out.push(ind()+at+'}'); pos++; break;
      case 0x08: out.push(ind()+at+'+add'); pos++; break;
      case 0x30: case 0x31: case 0x32: case 0x33: case 0x34: case 0x35: { const pr=b.readUInt16LE(pos+1); [v,pos]=readValue(pos+3); if(pos===null) throw 1; const kind={0x30:'',0x31:'{StaticResource}',0x32:'{ThemeResource}',0x33:'?33',0x34:'?34',0x35:'?35'}[c]; out.push(ind()+at+'Setter '+pname(pr)+' = '+kind+' '+v); break; }
      case 0x1d: { const pr=b.readUInt16LE(pos+1); const t=b.readUInt16LE(pos+3); out.push(ind()+at+pname(pr)+' = typeref '+tname(t)); pos+=5; break; }
      case 0x10: case 0x19: case 0x1a: case 0x1b: case 0x1e: case 0x24: case 0x1c: case 0x20: case 0x25: { const pr=b.readUInt16LE(pos+1); [v,pos]=readValue(pos+3); if(pos===null) throw 1; const kind={0x10:'?10',0x11:'?11',0x18:'?18',0x19:'?19',0x1a:'',0x1b:'~',0x1e:'{StaticResource}',0x24:'{ThemeResource}',0x1c:'?1c',0x1d:'?1d',0x1f:'?1f',0x20:'?20',0x25:'?25'}[c]; out.push(ind()+at+pname(pr)+' = '+kind+' '+v); break; }
      case 0x22: { [v,pos]=readValue(pos+1); if(pos===null) throw 1; out.push(ind()+at+'<StaticResource '+v+'>'); break; }
      case 0x23: { [v,pos]=readValue(pos+1); if(pos===null) throw 1; out.push(ind()+at+'<ThemeResource? '+v+'>'); break; }
      case 0x0a: { [v,pos]=readValue(pos+1); if(pos===null) throw 1; out.push(ind()+at+'  x:Key='+v); break; }
      case 0x0c: { [v,pos]=readValue(pos+1); if(pos===null) throw 1; out.push(ind()+at+'  connId='+v); break; }
      case 0x0d: { [v,pos]=readValue(pos+1); if(pos===null) throw 1; out.push(ind()+at+'  x:Name='+v); break; }
      case 0x0f: { const sec=b.readUInt16LE(pos+1); const kind=b[pos+4]; if (kind!==0x0a) { pos+=5; let cnt; [cnt,pos]=varint(pos); out.push(ind()+at+`[setters: ${cnt}, deferred in sec ${sec}]`); curDeferred = sec; break; } pos+=5; let cnt; [cnt,pos]=varint(pos); const ents=[]; for(let k=0;k<cnt;k++){ const key=b.readUInt16LE(pos); pos+=2; let off; [off,pos]=varint(pos); ents.push(S[key]+'@'+off); keymap[sec]=keymap[sec]||{}; keymap[sec][off]=S[key]; }
        let nA; [nA,pos]=varint(pos); const eager=[]; for(let k=0;k<nA;k++){ eager.push(S[b.readUInt16LE(pos)]); pos+=2; } let nB; [nB,pos]=varint(pos); const impl=[]; for(let k=0;k<nB;k++){ const key=b.readUInt16LE(pos); pos+=2; let off; [off,pos]=varint(pos); impl.push(S[key]+'@'+off); keymap[sec]=keymap[sec]||{}; keymap[sec][off]='implicit:'+S[key]; } pos+=1;
        out.push(ind()+at+`[keytable sec=${sec} n=${cnt}] `+ents.join(' ')+(eager.length?'\n'+ind()+'  eager: '+eager.join(' '):'')+(impl.length?'\n'+ind()+'  implicit: '+impl.join(' '):'')); break; }
      case 0x0e: { const sec=b.readUInt16LE(pos+1); out.push(ind()+at+'?0e deferred sec='+sec+' '+b.slice(pos+3,pos+7).toString('hex')); pos+=7; break; }
      default: throw 1;
    } } catch (e) { out.push(ind()+at+`!! unknown node 0x${c.toString(16)} at ${pos}: ${b.slice(pos,pos+24).toString('hex')}`); break; }
  }
  return out.join('\n');
}
const which = process.argv[3] ? process.argv[3].split(',').map(Number) : [...Array(n).keys()];
dumpSection(0); for (const i of which) { console.log(`=== section ${i} (len ${secs[i].pos-secs[i].node}) ===`); console.log(dumpSection(i)); }
