const fs = require('fs');
const path = require('path');
const xml = fs.readFileSync(process.argv[2] || 'pri/dump.xml', 'utf8');
const outDir = process.argv[3] || 'xbf';
fs.mkdirSync(outDir, { recursive: true });
const chunks = xml.split('<NamedResource ').slice(1);
let n = 0;
for (const c of chunks) {
  const end = c.indexOf('</NamedResource>');
  const body = c.slice(0, end);
  const uri = /uri="ms-resource:\/\/[^/]+\/Files\/([^"]+)"/.exec(body);
  const b64 = /<Candidate type="EmbeddedData">[\s\S]*?<Base64Value>([^<]+)<\/Base64Value>/.exec(body);
  if (!uri || !b64) continue;
  fs.writeFileSync(path.join(outDir, uri[1].replace(/\//g, '__')), Buffer.from(b64[1].trim(), 'base64'));
  n++;
}
console.log('extracted', n);
